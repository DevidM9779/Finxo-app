# 0006. Sankey: d3-sankey layout, rendered as React SVG. Recharts for time series

- Status: Accepted
- Date: 2026-12-13

## Context
The Sankey is Finxo's signature screen. Users tap Nodes, edit Flows, see Tips, and watch the diagram update live as they change amounts, comfortably on a 375px touch screen. Off-the-shelf Sankey components handle display well but limit custom interaction, gestures, accessibility and styling. Separately, Projections and Insights need standard time-series charts (lines, areas, Bands, stacked bars).

## Decision
- Use `d3-sankey` **only for layout**, meaning it computes node positions and link paths. Render the result ourselves as React SVG elements in `src/features/sankey/`, so we own events, animation, focus handling, labels and styling (Tailwind).
- Use **Recharts** for all time-series charts (Projections, Bands, principal-vs-interest Insights).
- No other chart libraries.

## Alternatives considered
- **Nivo / ECharts / Plotly / Google Charts Sankey:** fast to start, but interaction is limited to what the library exposes (hover/click). Custom touch editing, inline controls and keyboard access mean fighting the library. Canvas-based ones (ECharts) are also harder to make accessible.
- **Full D3 (d3-selection controls the DOM):** maximum control, but D3 and React both try to own the DOM, which causes conflicts and imperative code. Layout-only D3 keeps React as the single renderer.
- **Writing our own Sankey layout:** no dependency, but node ordering and link crossing reduction are hard problems that d3-sankey already solves.
- **D3 or visx for the time series too:** more control than we need for standard charts. Recharts is declarative and quick.

## Consequences
- Full control over Sankey interaction and accessibility, at the cost of writing and maintaining our own rendering code (labels, tooltips, transitions).
- Two charting approaches to learn, with a clear rule: Sankey = d3-sankey + SVG, everything else = Recharts.
- d3-sankey is lightly maintained. Its small, stable algorithm makes that acceptable.
- Revisit if SVG performance degrades with very large profiles (consider canvas), or if Recharts can't express a needed Insight cleanly.
