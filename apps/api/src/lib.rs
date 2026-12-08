//! Cloudflare Worker HTTP entrypoint for Aequitas.

use worker::{Context, Env, Request, Response, Result, event};

pub mod access;
pub mod accounts;
pub mod audit;
pub mod closing;
pub mod journal;
pub mod ledger;
pub mod reporting;
pub mod tax;

#[event(fetch)]
async fn fetch(req: Request, _env: Env, _ctx: Context) -> Result<Response> {
    match req.path().as_str() {
        "/health" | "/api/health" => Response::ok("ok"),
        _ => Response::error("Not Found", 404),
    }
}
