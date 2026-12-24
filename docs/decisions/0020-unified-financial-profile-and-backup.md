# 0020. One FinancialProfile document, versioned with Dexie, with capped JSON Backups

- Status: Accepted
- Date: 2026-12-24

## Context
The tax, debt and growth engines each define their own inputs, and the stored profile has two fields. Gross pay has two names, and a 401(k) contribution would exist both as a PreTaxDeduction and on an Account. Saved Changes count Periods from a start month that nothing stores. ADR 0002 asks for JSON backups, and ADR 0007 treats them as untrusted.

## Decision
- **One document.** Earners, OtherIncomes, Expenses, Debts, Accounts, Assets, Assumptions and Scenarios are stored together under `'current'` (ADR 0015). Items have UUIDs. One Zod schema checks every link between them.
- **Each fact once.** Gross pay is `grossMonthlyIncome` everywhere. 401(k) and payroll HSA contributions live on the Account, and PreTaxDeductions are derived. Nodes and Flows are derived, never stored.
- **Pre-tax rule in the schemas.** Which contributions are pre-tax is decided in `src/schemas/` and imported by the engine at runtime, because the profile validation needs it too and schemas may import only `engine/money` (ADR 0015).
- **Removing an item** also removes the Changes that point to it. Removing a Debt also clears the `debtId` of the Asset it financed. The removal is never refused, and the profile stays valid.
- **Start month.** The profile stores the month its balances are from. Period 0 is that month.
- **One version number.** The Dexie version is also the Backup's `schemaVersion`. Each migration exports a pure upgrade function, used for stored rows and for older Backups. Migration files import no app code, so later schema changes can't alter them.
- **Backups** hold `app`, `schemaVersion`, `exportedAt` and `profile`. Reading only validates. Restoring is a separate save that replaces the profile.
- **Limits.** Files are at most 1 MB and every list has a cap. Imported simulation runs are lowered to 1,000, and the result reports it.

## Alternatives considered
- **One Dexie table per entity:** smaller writes, but links can't be checked in one place, and a restore spans many tables.
- **Storing PreTaxDeductions next to contributions:** closer to the engine inputs, but two copies can disagree.
- **Calendar dates in Changes:** no Start month needed, but ExtraPayment already uses Periods.
- **A separate Backup version:** independent of Dexie, but two numbers to keep in step.
- **Rejecting files with too many runs:** stricter, but a good backup would need hand editing.

## Consequences
- Every save rewrites the whole profile. It is at most a few hundred KB.
- A new Dexie version also raises the Backup version, even if the profile didn't change. Its upgrade function then returns the profile as is.
- Backups are not encrypted. The UI must say so.
- Revisit if profiles outgrow one document, or when sync or several profiles are planned.
