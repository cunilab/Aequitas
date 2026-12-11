//! Permission checks for access. No SQL and no HTTP.

use std::time::Duration;

const SUPPORT_MAX: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CustomerRole {
    Owner,
    Manager,
    Preparer,
    Reviewer,
    Closer,
    Auditor,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Permission {
    DraftCreate,
    DraftDiscardOwn,
    JournalPost,
    PeriodLock,
    PeriodReopen,
    VatSettle,
    BooksRead,
    ReportExport,
    ChartManage,
    CompanySettings,
    MembershipManage,
    LoginRequest,
    SupportGrant,
    OwnershipTransfer,
    ExportFull,
    SessionRevokeCompany,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OperatorRole {
    PlatformOwner,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OperatorPermission {
    CompanyProvision,
    LoginRequestDecide,
    SubscriptionManage,
    SeatLimitManage,
    SetupLink,
    PlatformAuditRead,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MembershipStatus {
    Pending,
    Active,
    Inactive,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SubscriptionState {
    Active,
    PastDue,
    Suspended,
    Ended,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CompanyAction {
    Write,
    OwnerExport,
    AuditRead,
    SessionRevoke,
    /// Reading the books: chart, contacts, periods. An ended subscription cannot.
    BooksRead,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MembershipChange {
    Assign(CustomerRole),
    Remove(CustomerRole),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PostDecision {
    pub allowed: bool,
    pub self_posted: bool,
}

const PREPARER: &[Permission] = &[
    Permission::DraftCreate,
    Permission::DraftDiscardOwn,
    Permission::BooksRead,
    Permission::ReportExport,
];

const REVIEWER: &[Permission] = &[
    Permission::JournalPost,
    Permission::BooksRead,
    Permission::ReportExport,
];

const CLOSER: &[Permission] = &[
    Permission::PeriodLock,
    Permission::PeriodReopen,
    Permission::VatSettle,
    Permission::BooksRead,
    Permission::ReportExport,
];

const AUDITOR: &[Permission] = &[Permission::BooksRead, Permission::ReportExport];

const MANAGER: &[Permission] = &[
    Permission::DraftCreate,
    Permission::DraftDiscardOwn,
    Permission::JournalPost,
    Permission::PeriodLock,
    Permission::PeriodReopen,
    Permission::VatSettle,
    Permission::BooksRead,
    Permission::ReportExport,
    Permission::ChartManage,
    Permission::CompanySettings,
    Permission::MembershipManage,
];

const OWNER: &[Permission] = &[
    Permission::DraftCreate,
    Permission::DraftDiscardOwn,
    Permission::JournalPost,
    Permission::PeriodLock,
    Permission::PeriodReopen,
    Permission::VatSettle,
    Permission::BooksRead,
    Permission::ReportExport,
    Permission::ChartManage,
    Permission::CompanySettings,
    Permission::MembershipManage,
    Permission::LoginRequest,
    Permission::SupportGrant,
    Permission::OwnershipTransfer,
    Permission::ExportFull,
    Permission::SessionRevokeCompany,
];

const OPERATOR: &[OperatorPermission] = &[
    OperatorPermission::CompanyProvision,
    OperatorPermission::LoginRequestDecide,
    OperatorPermission::SubscriptionManage,
    OperatorPermission::SeatLimitManage,
    OperatorPermission::SetupLink,
    OperatorPermission::PlatformAuditRead,
];

pub fn role_permissions(role: CustomerRole) -> &'static [Permission] {
    match role {
        CustomerRole::Preparer => PREPARER,
        CustomerRole::Reviewer => REVIEWER,
        CustomerRole::Closer => CLOSER,
        CustomerRole::Auditor => AUDITOR,
        CustomerRole::Manager => MANAGER,
        CustomerRole::Owner => OWNER,
    }
}

pub fn roles_compatible(roles: &[CustomerRole]) -> bool {
    let auditor = roles.contains(&CustomerRole::Auditor);
    let other = roles.iter().any(|role| *role != CustomerRole::Auditor);
    if auditor && other {
        return false;
    }
    let owner = roles.contains(&CustomerRole::Owner);
    let stacked = roles.iter().any(|role| {
        matches!(
            role,
            CustomerRole::Manager
                | CustomerRole::Preparer
                | CustomerRole::Reviewer
                | CustomerRole::Closer
        )
    });
    !(owner && stacked)
}

pub fn has_permission(roles: &[CustomerRole], permission: Permission) -> bool {
    if !roles_compatible(roles) {
        return false;
    }
    roles
        .iter()
        .any(|role| role_permissions(*role).contains(&permission))
}

pub fn check_post(roles: &[CustomerRole], is_creator: bool, solo_override: bool) -> PostDecision {
    if !has_permission(roles, Permission::JournalPost) {
        return PostDecision {
            allowed: false,
            self_posted: false,
        };
    }
    // Solo mode lets a person with both the draft and the post right post their own draft.
    if is_creator {
        let solo = solo_override && has_permission(roles, Permission::DraftCreate);
        return PostDecision {
            allowed: solo,
            self_posted: solo,
        };
    }
    PostDecision {
        allowed: true,
        self_posted: false,
    }
}

pub fn membership_change_allowed(
    actor_is_target: bool,
    target_is_owner: bool,
    change: MembershipChange,
) -> bool {
    if actor_is_target || target_is_owner {
        return false;
    }
    !matches!(
        change,
        MembershipChange::Assign(CustomerRole::Owner)
            | MembershipChange::Remove(CustomerRole::Owner)
    )
}

pub fn owner_role_allowed(status: MembershipStatus, company_has_active_owner: bool) -> bool {
    status == MembershipStatus::Active && !company_has_active_owner
}

pub fn parse_operator_role(name: &str) -> Option<OperatorRole> {
    match name {
        "platform_owner" => Some(OperatorRole::PlatformOwner),
        _ => None,
    }
}

pub fn has_operator_permission(role: OperatorRole, permission: OperatorPermission) -> bool {
    match role {
        OperatorRole::PlatformOwner => OPERATOR.contains(&permission),
    }
}

/// Day 1 is the moment `effective_ms` is reached. Each full 24 hours after that adds one.
/// A timestamp before the event is still day 1. Day 7 allows a write. Day 8 does not.
pub fn past_due_day(now_ms: i64, effective_ms: i64) -> u32 {
    if now_ms <= effective_ms {
        return 1;
    }
    let elapsed = (now_ms - effective_ms) / 86_400_000;
    u32::try_from(elapsed).unwrap_or(u32::MAX).saturating_add(1)
}

/// `day` is the past-due day, starting at 1. Day 7 still allows a write. Day 8 does not.
pub fn subscription_allows(state: SubscriptionState, day: u32, action: CompanyAction) -> bool {
    match state {
        SubscriptionState::Active => true,
        SubscriptionState::PastDue => match action {
            CompanyAction::Write => (1..=7).contains(&day),
            _ => true,
        },
        SubscriptionState::Suspended => matches!(
            action,
            CompanyAction::OwnerExport
                | CompanyAction::AuditRead
                | CompanyAction::SessionRevoke
                | CompanyAction::BooksRead
        ),
        SubscriptionState::Ended => {
            matches!(
                action,
                CompanyAction::OwnerExport | CompanyAction::AuditRead
            )
        }
    }
}

/// Active memberships take a seat. An Auditor is included. An inactive membership is not.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccessDecision {
    Allow,
    Forbidden,
}

pub fn company_decision(
    roles: &[CustomerRole],
    permission: Permission,
    state: SubscriptionState,
    day: u32,
    action: CompanyAction,
) -> AccessDecision {
    if subscription_allows(state, day, action) && has_permission(roles, permission) {
        AccessDecision::Allow
    } else {
        AccessDecision::Forbidden
    }
}

/// Names of the roles that hold a permission, for SQL that rechecks it inside a write batch.
pub fn role_names_with(permission: Permission) -> Vec<&'static str> {
    const ALL: [(&str, CustomerRole); 6] = [
        ("owner", CustomerRole::Owner),
        ("manager", CustomerRole::Manager),
        ("preparer", CustomerRole::Preparer),
        ("reviewer", CustomerRole::Reviewer),
        ("closer", CustomerRole::Closer),
        ("auditor", CustomerRole::Auditor),
    ];
    ALL.iter()
        .filter(|(_, role)| role_permissions(*role).contains(&permission))
        .map(|(name, _)| *name)
        .collect()
}

pub fn parse_customer_role(name: &str) -> Option<CustomerRole> {
    match name {
        "owner" => Some(CustomerRole::Owner),
        "manager" => Some(CustomerRole::Manager),
        "preparer" => Some(CustomerRole::Preparer),
        "reviewer" => Some(CustomerRole::Reviewer),
        "closer" => Some(CustomerRole::Closer),
        "auditor" => Some(CustomerRole::Auditor),
        _ => None,
    }
}

pub fn parse_subscription_state(name: &str) -> Option<SubscriptionState> {
    match name {
        "active" => Some(SubscriptionState::Active),
        "past_due" => Some(SubscriptionState::PastDue),
        "suspended" => Some(SubscriptionState::Suspended),
        "ended" => Some(SubscriptionState::Ended),
        _ => None,
    }
}

pub fn counts_toward_seat(status: MembershipStatus) -> bool {
    status == MembershipStatus::Active
}

pub fn support_grant_allowed(duration: Duration, areas: usize) -> bool {
    areas == 1 && !duration.is_zero() && duration <= SUPPORT_MAX
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn role_combinations() {
        let cases = [
            (&[CustomerRole::Auditor, CustomerRole::Preparer][..], false),
            (&[CustomerRole::Auditor, CustomerRole::Owner][..], false),
            (&[CustomerRole::Preparer, CustomerRole::Reviewer][..], true),
            (&[CustomerRole::Owner, CustomerRole::Manager][..], false),
            (&[CustomerRole::Owner, CustomerRole::Preparer][..], false),
            (&[CustomerRole::Owner, CustomerRole::Reviewer][..], false),
            (&[CustomerRole::Owner, CustomerRole::Closer][..], false),
            (&[CustomerRole::Owner, CustomerRole::Auditor][..], false),
            (&[CustomerRole::Owner][..], true),
            (&[CustomerRole::Manager, CustomerRole::Preparer][..], true),
        ];
        for (roles, expect) in cases {
            assert_eq!(roles_compatible(roles), expect, "{roles:?}");
        }
    }

    #[test]
    fn books_reads_stop_only_when_the_subscription_ended() {
        for (state, expect) in [
            (SubscriptionState::Active, true),
            (SubscriptionState::PastDue, true),
            (SubscriptionState::Suspended, true),
            (SubscriptionState::Ended, false),
        ] {
            assert_eq!(
                subscription_allows(state, 1, CompanyAction::BooksRead),
                expect,
                "{state:?}"
            );
        }
        assert!(!subscription_allows(
            SubscriptionState::Suspended,
            1,
            CompanyAction::Write
        ));
    }

    #[test]
    fn role_names_follow_the_permission_table() {
        assert_eq!(
            role_names_with(Permission::ChartManage),
            ["owner", "manager"]
        );
        assert_eq!(
            role_names_with(Permission::DraftCreate),
            ["owner", "manager", "preparer"]
        );
        assert_eq!(
            role_names_with(Permission::PeriodLock),
            ["owner", "manager", "closer"]
        );
    }

    #[test]
    fn posting_marks_self_approval() {
        let cases = [
            (CustomerRole::Reviewer, true, false, false, false),
            (CustomerRole::Reviewer, true, true, false, false),
            (CustomerRole::Owner, true, true, true, true),
            (CustomerRole::Reviewer, false, false, true, false),
            (CustomerRole::Manager, true, false, false, false),
            (CustomerRole::Owner, true, false, false, false),
            (CustomerRole::Manager, true, true, true, true),
            (CustomerRole::Preparer, false, true, false, false),
        ];
        for (role, is_creator, solo_override, allowed, self_posted) in cases {
            assert_eq!(
                check_post(&[role], is_creator, solo_override),
                PostDecision {
                    allowed,
                    self_posted,
                },
                "{role:?} creator={is_creator} override={solo_override}"
            );
        }
    }

    #[test]
    fn call_site_uses_permission_names() {
        let cases = [
            (CustomerRole::Reviewer, Permission::DraftCreate, false),
            (CustomerRole::Manager, Permission::DraftCreate, true),
            (CustomerRole::Manager, Permission::JournalPost, true),
            (CustomerRole::Manager, Permission::PeriodLock, true),
            (CustomerRole::Manager, Permission::ChartManage, true),
            (CustomerRole::Manager, Permission::MembershipManage, true),
            (CustomerRole::Manager, Permission::LoginRequest, false),
            (CustomerRole::Owner, Permission::DraftCreate, true),
            (CustomerRole::Owner, Permission::JournalPost, true),
            (CustomerRole::Owner, Permission::PeriodLock, true),
            (CustomerRole::Owner, Permission::ChartManage, true),
            (CustomerRole::Owner, Permission::MembershipManage, true),
            (CustomerRole::Owner, Permission::LoginRequest, true),
        ];
        for (role, permission, expect) in cases {
            assert_eq!(
                has_permission(&[role], permission),
                expect,
                "{role:?} {permission:?}"
            );
        }
    }

    #[test]
    fn manager_cannot_touch_owner_or_self() {
        assert!(!membership_change_allowed(
            false,
            false,
            MembershipChange::Assign(CustomerRole::Owner)
        ));
        assert!(!membership_change_allowed(
            false,
            true,
            MembershipChange::Remove(CustomerRole::Owner)
        ));
        assert!(!membership_change_allowed(
            false,
            true,
            MembershipChange::Assign(CustomerRole::Reviewer)
        ));
        assert!(!membership_change_allowed(
            true,
            false,
            MembershipChange::Assign(CustomerRole::Preparer)
        ));
        assert!(membership_change_allowed(
            false,
            false,
            MembershipChange::Assign(CustomerRole::Reviewer)
        ));
    }

    #[test]
    fn one_active_owner() {
        assert!(!owner_role_allowed(MembershipStatus::Active, true));
        assert!(!owner_role_allowed(MembershipStatus::Inactive, false));
        assert!(!owner_role_allowed(MembershipStatus::Pending, false));
        assert!(owner_role_allowed(MembershipStatus::Active, false));
    }

    #[test]
    fn only_platform_owner_exists() {
        assert_eq!(
            parse_operator_role("platform_owner"),
            Some(OperatorRole::PlatformOwner)
        );
        assert_eq!(parse_operator_role("support"), None);
        assert_eq!(parse_operator_role("admin"), None);
        for permission in OPERATOR {
            assert!(has_operator_permission(
                OperatorRole::PlatformOwner,
                *permission
            ));
        }
    }

    #[test]
    fn subscription_gates() {
        assert!(!subscription_allows(
            SubscriptionState::Suspended,
            1,
            CompanyAction::Write
        ));
        assert!(subscription_allows(
            SubscriptionState::Suspended,
            1,
            CompanyAction::OwnerExport
        ));
        assert!(!subscription_allows(
            SubscriptionState::Ended,
            1,
            CompanyAction::Write
        ));
        assert!(subscription_allows(
            SubscriptionState::Ended,
            1,
            CompanyAction::OwnerExport
        ));
        assert!(subscription_allows(
            SubscriptionState::Ended,
            1,
            CompanyAction::AuditRead
        ));
        assert!(!subscription_allows(
            SubscriptionState::Ended,
            1,
            CompanyAction::SessionRevoke
        ));
        assert!(subscription_allows(
            SubscriptionState::PastDue,
            7,
            CompanyAction::Write
        ));
        assert!(!subscription_allows(
            SubscriptionState::PastDue,
            8,
            CompanyAction::Write
        ));
    }

    #[test]
    fn past_due_day_counts_from_the_event() {
        let day = 86_400_000;
        assert_eq!(past_due_day(1_000, 1_000), 1);
        assert_eq!(past_due_day(1_000, 5_000), 1);
        assert_eq!(past_due_day(day * 6, 0), 7);
        assert_eq!(past_due_day(day * 7, 0), 8);
        assert_eq!(past_due_day(day * 7 + 1, 0), 8);
    }

    #[test]
    fn company_gate_blocks_the_wrong_role_and_a_suspended_write() {
        assert_eq!(
            company_decision(
                &[CustomerRole::Reviewer],
                Permission::DraftCreate,
                SubscriptionState::Active,
                1,
                CompanyAction::Write,
            ),
            AccessDecision::Forbidden,
        );
        assert_eq!(
            check_post(&[CustomerRole::Manager], true, false).allowed,
            false,
        );
        assert_eq!(
            company_decision(
                &[CustomerRole::Owner],
                Permission::JournalPost,
                SubscriptionState::Suspended,
                1,
                CompanyAction::Write,
            ),
            AccessDecision::Forbidden,
        );
        assert!(!has_permission(
            &[CustomerRole::Manager],
            Permission::OwnershipTransfer
        ));
        assert!(has_permission(
            &[CustomerRole::Owner],
            Permission::OwnershipTransfer
        ));
        assert_eq!(
            company_decision(
                &[CustomerRole::Owner],
                Permission::ExportFull,
                SubscriptionState::Suspended,
                1,
                CompanyAction::OwnerExport,
            ),
            AccessDecision::Allow,
        );
    }

    #[test]
    fn seats_count_active_memberships() {
        assert!(counts_toward_seat(MembershipStatus::Active));
        assert!(!counts_toward_seat(MembershipStatus::Inactive));
        assert!(!counts_toward_seat(MembershipStatus::Pending));
    }

    #[test]
    fn support_grant_limits() {
        let day = Duration::from_secs(24 * 60 * 60);
        assert!(support_grant_allowed(day, 1));
        assert!(!support_grant_allowed(day + Duration::from_secs(1), 1));
        assert!(!support_grant_allowed(day, 2));
    }
}
