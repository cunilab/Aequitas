//! `GET` and `POST statement-notes/YYYY-MM_YYYY-MM`: the notes a person writes for that exact range of
//! months. A read is one D1 call and needs no SAK EMKM record, so saved notes stay readable. A save is
//! two, and needs a record that covers the range. What is written in a note is never logged.

use crate::books::{Ctx, authorize, denied, prepare, version_text};
use crate::http::{error, field, new_id, now_iso};
use aequitas_core::access::{CompanyAction, Permission, role_names_with};
use aequitas_core::closing::parse_period;
use aequitas_core::journal::civil_date;
use aequitas_core::ledger::Invalid;
use aequitas_core::reporting::notes::{STORED_MAX, Section, sections};
use aequitas_core::reporting::statements::columns;
use aequitas_core::reporting::{Day, fiscal_year_start};
use aequitas_core::routes::Verb;
use aequitas_store::ledger as settings;
use aequitas_store::reporting::notes::{self as store, Months};
use serde::Deserialize;
use serde_json::{Value, json};
use worker::{D1Database, Request, Response, Result};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SectionBody {
    title: String,
    body: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SaveBody {
    /// Required: `null` is the first save of the period.
    #[serde(deserialize_with = "Option::deserialize")]
    expected_version: Option<String>,
    sections: Vec<SectionBody>,
}

/// The first and last day of the range and its months as stored.
struct Range {
    from: Day,
    to: Day,
    months: Months,
}

/// `2026-01_2026-12`, or the status and code it is refused with.
fn range(id: &str) -> std::result::Result<Range, (u16, &'static str)> {
    let bad = (400, "invalid_request");
    let (from, to) = id.split_once('_').ok_or(bad)?;
    let month = |raw| parse_period(raw).map_err(|_| bad);
    let (from, to) = (month(from)?, month(to)?);
    let [(first, last), _] = columns(from, to).map_err(|Invalid(code)| (422, code))?;
    let ym = |(year, month): (i32, u32)| i64::from(year) * 100 + i64::from(month);
    Ok(Range {
        from: first,
        to: last,
        months: (ym(from), ym(to)),
    })
}

/// The months of the notes in an address, for their history.
pub(crate) fn months(id: &str) -> std::result::Result<Months, (u16, &'static str)> {
    range(id).map(|range| range.months)
}

/// The notes of a range stay within one fiscal year, like its statements.
fn one_fiscal_year(range: &Range, settings_row: &Value) -> Option<()> {
    let start: u32 = settings_row
        .get("fiscal_year_start_month")?
        .as_u64()?
        .try_into()
        .ok()?;
    fiscal_year_start(range.from, range.to, start).ok()?;
    Some(())
}

pub(crate) async fn handle(
    req: &mut Request,
    db: &D1Database,
    company_id: &str,
    id: &str,
    verb: Verb,
) -> Result<Response> {
    let range = match range(id) {
        Ok(range) => range,
        Err((status, code)) => return error(status, code),
    };
    if verb == Verb::Get {
        return get(req, db, company_id, range).await;
    }
    save(req, db, company_id, id, range).await
}

async fn get(req: &Request, db: &D1Database, company_id: &str, range: Range) -> Result<Response> {
    let reads = vec![
        settings::get(company_id),
        store::get(company_id, range.months),
    ];
    let mut reads = match authorize(
        req,
        db,
        company_id,
        Permission::BooksRead,
        CompanyAction::BooksRead,
        reads,
    )
    .await?
    {
        Ok((_, reads)) => reads,
        Err(reason) => return denied(reason),
    };
    let row = reads.pop().and_then(|mut rows| rows.pop());
    let Some(settings_row) = reads.pop().and_then(|mut rows| rows.pop()) else {
        return error(404, "not_found");
    };
    if one_fiscal_year(&range, &settings_row).is_none() {
        return error(422, "invalid_range");
    }
    let Some(row) = row else {
        return Response::from_json(&json!({ "row_version": null, "sections": [] }));
    };
    let stored: Value = field(&row, "sections")
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .ok_or_else(|| worker::Error::RustError("stored notes cannot be read".into()))?;
    Response::from_json(&json!({ "row_version": row["row_version"], "sections": stored }))
}

async fn save(
    req: &mut Request,
    db: &D1Database,
    company_id: &str,
    id: &str,
    range: Range,
) -> Result<Response> {
    let input: SaveBody = match crate::journals::parse(req).await {
        Ok(input) => input,
        Err(refused) => return refused,
    };
    let expected = match input.expected_version.as_deref().map(version_text) {
        None => None,
        Some(Some(version)) => Some(version),
        Some(None) => return error(400, "invalid_request"),
    };
    let (session, mut reads) = match authorize(
        req,
        db,
        company_id,
        Permission::DraftCreate,
        CompanyAction::Write,
        vec![settings::get(company_id)],
    )
    .await?
    {
        Ok(allowed) => allowed,
        Err(reason) => return denied(reason),
    };
    let Some(settings_row) = reads.pop().and_then(|mut rows| rows.pop()) else {
        return error(404, "not_found");
    };
    if one_fiscal_year(&range, &settings_row).is_none() {
        return error(422, "invalid_range");
    }
    if let Some(code) = uncovered(&range, field(&settings_row, "emkm_from")) {
        return error(409, code);
    }
    let given = input
        .sections
        .into_iter()
        .map(|section| Section {
            title: section.title,
            body: section.body,
        })
        .collect();
    let kept = match sections(given) {
        Ok(kept) => kept,
        Err(Invalid(code)) => return error(400, code),
    };
    let kept = json!(
        kept.iter()
            .map(|section| json!({ "title": section.title, "body": section.body }))
            .collect::<Vec<_>>()
    );
    let stored = kept.to_string();
    if stored.chars().count() > STORED_MAX {
        return error(400, "invalid_notes");
    }
    let ctx = Ctx {
        db,
        company_id,
        role_names: role_names_with(Permission::DraftCreate),
        now: now_iso(),
        session,
    };
    let statements = store::save(
        &ctx.actor(),
        &new_id().await?,
        id,
        range.months,
        &stored,
        expected,
    );
    let prepared = statements
        .iter()
        .map(|statement| prepare(db, statement))
        .collect::<Result<Vec<_>>>()?;
    let results = match db.batch(prepared).await {
        Ok(results) => results,
        // Two first saves at once: the second meets the primary key.
        Err(failure) if failure.to_string().contains("statement_notes.company_id") => {
            return error(409, "conflict");
        }
        Err(failure) => return Err(failure),
    };
    let changed = results
        .first()
        .and_then(|result| result.meta().ok().flatten())
        .and_then(|meta| meta.changes)
        .unwrap_or(0);
    if changed == 1 {
        let version = expected.map_or(1, |version| version + 1).to_string();
        return Response::from_json(&json!({ "row_version": version, "sections": kept }));
    }
    let why = match results.last() {
        Some(last) => last.results::<Value>()?.into_iter().next(),
        None => None,
    };
    let Some(why) = why.filter(|why| why.get("allowed").and_then(Value::as_i64) == Some(1)) else {
        return error(403, "forbidden");
    };
    error(
        409,
        uncovered(&range, field(&why, "emkm_from")).unwrap_or("conflict"),
    )
}

/// Why the SAK EMKM record does not cover the range, if it does not.
fn uncovered(range: &Range, emkm_from: Option<String>) -> Option<&'static str> {
    let Some(since) = emkm_from.and_then(|raw| civil_date(&raw).ok()) else {
        return Some("framework_not_recorded");
    };
    (range.from < since).then_some("framework_not_effective")
}
