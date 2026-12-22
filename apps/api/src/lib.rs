//! Cloudflare Worker HTTP entrypoint for Aequitas.

use worker::{Context, Env, Request, Response, Result, event};

pub mod access;
pub mod accounts;
pub mod audit;
mod books;
pub mod closing;
mod http;
pub mod journal;
mod journals;
pub mod ledger;
pub mod reporting;
pub mod tax;

#[event(fetch)]
async fn fetch(req: Request, env: Env, ctx: Context) -> Result<Response> {
    http::handle(req, env, ctx).await
}
