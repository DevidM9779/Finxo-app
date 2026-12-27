# 0023. Baseline Projection: spare cash, Shortfalls and flat Assets

- Status: Accepted
- Date: 2026-12-27

## Context

The tax, debt and growth engines each project one part of a FinancialProfile. A Baseline needs them combined into Net worth until the target age. Open points: what happens to money that isn't assigned, to the payment of a Debt that is paid off, and to a Shortfall; how pay, taxes, Expenses and Assets develop; and whether Social Security counts (product.md §7).

## Decision

- **SpareCash** is Take-home pay minus Expenses, Debt payments and contributions, per Period. Period 0 equals the FlowGraph. A paid-off Debt raises it without a special rule.
- **It goes to one Account**: a `savings` or `brokerage` Account the user picks, else the first `savings` Account, else a simulated cash pot. Other types have yearly limits that spare cash would break.
- **A Shortfall drains that Account.** After that it adds up as an UncoveredShortfall, without interest, which lowers Net worth and is paid back first. It is tracked per MarketPath.
- **Growth over time:** Take-home pay and contributions rise with ContributionGrowth, so taxes stay the same share of pay. Expenses and OtherIncomes rise with inflation. Debt payments are fixed in Nominal.
- **Assets stay flat in Today's dollars.** Social Security is left out. Both are listed in the Assumptions.
- **The Horizon** ends in December of the target year, because only the birth year is known.
- **Net worth** is a Band over each run's own total. Equity and Debts are single numbers, because no market return is involved.
- **One worker per run**, with a fixed seed. Cancelling terminates it.
- **Optional fields need no migration.** A new optional field whose absence means the default changes neither the Dexie version nor the Backup version. This refines ADR 0020.

## Alternatives considered

- **Leaving Unallocated money out:** cautious, but a paid-off mortgage would then change nothing.
- **Ignoring a Shortfall, or only warning:** simpler, but Net worth would rise for someone who overspends.
- **Turning a Shortfall into card debt:** realistic, but invents an APR the user never entered.
- **Recalculating taxes every year:** more accurate when pay outgrows inflation, but TaxOverrides would need their own rule.
- **Depreciation and appreciation rates:** more realistic per Asset, but more inputs and more false precision.
- **A Dexie version 3:** the strict reading of ADR 0020, but a migration that changes nothing.

## Consequences

- Net worth is optimistic for users who spend their Unallocated money, so the screen names the amount.
- An UncoveredShortfall is too low, because real borrowing costs interest. The UI says so.
- A tab that still runs an older version of the app drops the new field when it saves.
- Scenarios can reuse the same function with changed inputs and the same seed.
- Revisit for withdrawals after the target age, Social Security, or Asset growth rates.
