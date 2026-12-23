//! Persistence layer for Aequitas.

pub mod access;
pub mod accounts;
pub mod audit;
pub mod batch;
pub mod closing;
pub mod contacts;
pub mod journal;
pub mod ledger;
pub mod reporting;
pub mod tax;

#[cfg(test)]
mod journal_tests;
#[cfg(test)]
mod notes_tests;
#[cfg(test)]
mod opening_tests;
#[cfg(test)]
mod reference_tests;
#[cfg(test)]
mod reporting_tests;
#[cfg(test)]
mod statement_tests;
#[cfg(test)]
mod testkit;
