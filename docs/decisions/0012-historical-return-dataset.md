# 0012. Historical return dataset: annual US series for three asset classes plus CPI

- Status: Accepted
- Date: 2026-12-13

## Context
Bands (ADR 0011) need historical returns. Finxo is local-first with no network calls carrying user data (ADR 0002) for now, so data must be bundled. Beginners rarely know their fund's ticker, but they can usually say "mostly stocks" or read an allocation from a statement.

## Decision
- Bundle a **static annual US dataset** in `src/data/` as JSON, with provenance in `src/data/SOURCES.md`. Candidate source: Aswath Damodaran's NYU historical returns (S&P 500 total return, 10-year Treasury bond, 3-month T-bill, 1928–present), plus CPI-U (BLS) for inflation.
- Three asset classes: **stocks**, **bonds**, **cash**. Each Account has an allocation across them (basis points summing to 10,000).
- Returns are converted to real terms with CPI and used by the engine as annual figures spread across monthly Periods.
- Updating the data is a deliberate, reviewed change. `src/data/` is a protected path.

## Alternatives considered
- **Market-data API (live prices or per-ticker history):** needs network calls, API keys, licensing costs and a server for secrets. It conflicts with local-first and doesn't improve the education goal.
- **Per-holding tracking (tickers and funds):** feels precise, but many funds have short histories, beginners don't know their tickers, and it implies advice-grade analysis (ADR 0009).
- **More asset classes (international, small cap, REITs, gold):** more realism, but needs more sources with compatible licenses, and some have shorter histories. Tagged Maybe.
- **Monthly data (e.g. Shiller):** finer detail, but monthly granularity adds little for decade-long, educational projections and costs more to compute.

## Consequences
- Small, offline, transparent dataset that users can understand ("based on US history since 1928").
- US large-cap history is one of the best on record. The UI must say that other markets and periods did worse.
- Licensing and attribution terms must be confirmed before bundling (open question in product.md).
- Revisit when adding asset classes, if a source's license is unsuitable, or if non-US users are supported.
