# 0002. Local-first storage: all user data stays on the device

- Status: Accepted
- Date: 2026-12-13

## Context
Finxo asks for some of the most sensitive data people have: income, debts, balances. Trust matters most early on, and a beginner may hesitate to hand that data to an unknown app. v1 is about simulating and learning, not syncing live accounts. A backend would add auth, hosting, security and compliance work before we have proven the core loop.

## Decision
- All user data (FinancialProfile, Scenarios, settings) is stored in the browser's IndexedDB through Dexie. There is no backend, auth or user account in v1.
- No network request carries user data.
- Backup is a manual JSON export/import file, created and read entirely on the device.
- Bank linking (e.g. Plaid) and cross-device sync are deferred. Each will need its own ADR.

## Alternatives considered
- **Backend + database with accounts:** enables sync and recovery, but costs auth, hosting, security hardening and breach liability up front, and contradicts "private by default" for a product that doesn't need it yet.
- **Bank linking in v1 (Plaid, MX):** automatic data, but it needs a server to hold tokens, per-connection fees, provider security reviews, and a much bigger trust ask. Also, the core value (simulating changes) doesn't require transactions.
- **localStorage:** synchronous, roughly 5 MB, strings only. It can't hold structured data and versioned migrations well. IndexedDB plus Dexie gives indexes, transactions and schema versions.
- **SQLite in WASM (OPFS):** powerful, but heavier, with less mature browser support. More than our data model needs.

## Consequences
- Strong privacy story, no server costs, and fast reads.
- Data can be lost if the user clears site data or loses the device. Export/import is the only safety net, and the UI should encourage backups.
- Browsers may evict storage. Request persistent storage (`navigator.storage.persist()`) so eviction is less likely.
- Schema changes require Dexie migrations (`src/db/migrations/`, protected).
- Revisit when users need multi-device access, when bank linking is prioritized, or if freemium paid features require accounts.
