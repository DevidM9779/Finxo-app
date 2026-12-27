# 0022. Editing the FinancialProfile: moving the Start month and removing Earners

- Status: Accepted
- Date: 2026-12-24

## Context

ADR 0020 stores one Start month for every balance, and Changes count Periods from it. It doesn't say how the Start month moves when time passes. A balance updated on its own would mix months, and shifting Period 0 would silently move saved Changes. ADR 0020 also promises that removing an item is never refused, but a 401(k) needs an Earner.

## Decision

- **All balances move together.** One form updates every Debt, Account and Asset, and sets the Start month to the current month. Editing a single item never moves it. It never moves backward.
- **`moveStartMonth(profile, to)`** is a pure engine function. The form then writes the balances the user confirmed.
- **Loans are estimated:** the balance after N regular payments, from the DebtSchedule. The remaining term drops by N, to at least 1. A Scenario's ExtraPayments don't count, because they weren't made. Cards, Accounts and Assets keep their last amount.
- **Changes keep their calendar date.** Their Periods drop by N. One that still applies starts at Period 0, and finished ones are removed. If two that started set the same amount, the later one stays.
- **Monthly amounts stay as entered.** They aren't raised by inflation.
- **Removing an Earner needs a choice** when Accounts depend on their paycheck: remove the Accounts too, which always works, or move them to the other Earner, which is refused if the PreTaxDeductions would be more than that Earner's gross pay. The last Earner can't be removed.
- **Adding a second Earner** sets the FilingStatus to `married-filing-jointly` in the same save, because no other status allows two.

## Alternatives considered

- **Moving the Start month on any balance edit:** fewer steps, but untouched balances would count as current.
- **A date per balance:** precise, but every engine would need to bring balances to one month first.
- **Keeping the old loan balance with fewer months left:** the derived payment would rise for no reason.
- **Dropping every Change that has started:** simpler, but loses changes the user still wants to explore.

## Consequences

- Every balance in a profile belongs to one month, so projections start from a consistent picture.
- A `term` loan that was paid down faster gets a lower derived payment after an update. Storing the payment instead avoids it.
- Between updates, users see balances from an older month, and the UI must say which.
- Revisit when Scenarios can be edited, or if users want to update balances one at a time.
