import type { RoleId } from './demo-data';

/**
 * Copied from `role_permissions` in crates/core/src/access.rs.
 * scripts/check-role-permissions.mjs fails when the two lists differ.
 */
export const ROLE_PERMISSIONS: Record<RoleId, readonly string[]> = {
  preparer: ['draft.create', 'draft.discard_own', 'books.read', 'report.export'],
  reviewer: ['journal.post', 'books.read', 'report.export'],
  closer: ['period.lock', 'period.reopen', 'vat.settle', 'books.read', 'report.export'],
  auditor: ['books.read', 'report.export'],
  manager: [
    'draft.create',
    'draft.discard_own',
    'journal.post',
    'period.lock',
    'period.reopen',
    'vat.settle',
    'books.read',
    'report.export',
    'chart.manage',
    'company.settings',
    'membership.manage',
  ],
  owner: [
    'draft.create',
    'draft.discard_own',
    'journal.post',
    'period.lock',
    'period.reopen',
    'vat.settle',
    'books.read',
    'report.export',
    'chart.manage',
    'company.settings',
    'membership.manage',
    'login.request',
    'support.grant',
    'ownership.transfer',
    'export.full',
    'session.revoke_company',
  ],
};

export type BookAction = 'draft' | 'post' | 'lock' | 'settings' | 'tax';

const ACTION_PERMISSION: Record<BookAction, string> = {
  draft: 'draft.create',
  post: 'journal.post',
  lock: 'period.lock',
  settings: 'company.settings',
  tax: 'vat.settle',
};

export function whoCan(action: BookAction): RoleId[] {
  const permission = ACTION_PERMISSION[action];
  return (Object.keys(ROLE_PERMISSIONS) as RoleId[]).filter((role) => ROLE_PERMISSIONS[role].includes(permission));
}
