# Data sources

Provenance of the static datasets in this folder (ADRs 0012 and 0019). `src/data/` is a protected path: every change needs review.

## `historicalReturns.json` (HistoricalReturns)

Yearly US returns for stocks, bonds and cash, plus consumer prices, 1928–2025.

| Field            | Series                                   | Source           | Units in this file              |
| ---------------- | ---------------------------------------- | ---------------- | ------------------------------- |
| `stocksBps`      | S&P 500 (includes dividends)             | Damodaran        | Nominal yearly return in bps    |
| `bondsBps`       | US T. Bond (10-year)                     | Damodaran        | Nominal yearly return in bps    |
| `cashBps`        | 3-month T.Bill (the year's average rate) | Damodaran        | Nominal yearly return in bps    |
| `cpiThousandths` | CPI-U, all items, December value         | BLS through FRED | Index (1982–1984 = 100) × 1,000 |
| `baseCpi`        | CPI-U, all items, December 1927          | BLS through FRED | Index (1982–1984 = 100) × 1,000 |

### Returns: stocks, bonds and cash

- **Source:** Aswath Damodaran, NYU Stern School of Business, "Historical Returns on Stocks, Bonds and Bills".
- **URL:** <https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/histretSP.html>
- **Version:** updated January 5, 2026. **Retrieved:** 2026-12-23.
- **Transformation:** the published percentages have two decimals. Percentage × 100 = bps, with no rounding.
- **Usage terms**, quoted from <https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datahistory.html>:
  - "I hope you find this data useful and there are no strings attached."
  - "If you do use my data and wish to acknowledge that you did get the data off my site, I thank you. If not, I will not lose any sleep and you should not either."
- **Limits of those terms:** they are a statement on the author's site, not a formal licence. The page names its own inputs only as "Multiple data services".

### Consumer prices: CPI-U

- **Source:** US Bureau of Labor Statistics (BLS), Consumer Price Index for All Urban Consumers: All Items in U.S. City Average, not seasonally adjusted. December values.
- **URL:** FRED series `CPIAUCNS`, <https://fred.stlouisfed.org/series/CPIAUCNS>
- **Retrieved:** 2026-12-23.
- **Transformation:** index × 1,000, with no rounding.
- **Usage terms**, quoted from the FRED series page: "Public Domain: Citation Requested". BLS publishes its own terms at <https://www.bls.gov/opub/copyright-information.htm>. The project owner checked that page on 2026-12-23, before approving this dataset. It is not quoted here, because bls.gov refuses automated requests.
- **Citation:** U.S. Bureau of Labor Statistics, Consumer Price Index for All Urban Consumers: All Items in U.S. City Average [CPIAUCNS], retrieved from FRED, Federal Reserve Bank of St. Louis; <https://fred.stlouisfed.org/series/CPIAUCNS>, December 23, 2026.

### Known discrepancy: bonds in 2025

The returns page shows a 2025 bond return of 7.80%, but its "Value of $100" column implies 8.29% ($7,159.45 → $7,752.88). This dataset uses 780 bps. Recomputing a 10-year bond's return from year-end Treasury yields (4.58% → 4.18%, FRED `DGS10`) gives 7.80%, and the same formula reproduces the source's 2024 value, −1.64%.

### Updating

Adding a year changes every Band. Update the data only through a reviewed change with its own spec, which also regenerates the golden values in `src/engine/__fixtures__/growth.ts`.
