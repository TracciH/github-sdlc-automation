# Architecture

A React market dashboard comparing IBM with up to four competitors over three time windows
(current day, last 7 days, last quarter). Read this before changing the code; it is the
contract that keeps GitHub-driven changes small and safe.

## Run it

```bash
cd finance-app
npm ci
npm run dev:api     # terminal 1: Yahoo proxy on 127.0.0.1:8787
npm run dev         # terminal 2: UI on http://127.0.0.1:5173 (proxies /api to the server)
npm run dev:mock    # alternative: UI only, offline demo data (shows a "Demo data" badge)
```

## Data flow

```
React UI ──► hooks ──► MarketDataProvider (interface)
                          ├─ HttpMarketDataProvider ──► /api/* ──► server/ ──► yahoo-finance2
                          └─ MockMarketDataProvider (offline demo / tests)
```

Yahoo Finance is an unofficial API that blocks browser CORS, so the browser never calls it.
A small loopback-only Node server (`server/`) wraps `yahoo-finance2`, validates input,
caches responses and hides upstream error detail.

## Folder map

| Path | Purpose | May import |
|---|---|---|
| `src/domain/` | Pure TypeScript: types, errors, metrics, time windows | nothing app-specific, **no React** |
| `src/config/` | Tracked companies (`companies.ts`) | `domain` |
| `src/services/` | `MarketDataProvider` interface, Mock and HTTP providers, React context | `domain` |
| `src/hooks/` | `useAsync`, `useQuote`, `useHistory`, `useHistories` | `domain`, `services` |
| `src/components/` | Presentational components (`charts/`, `dashboard/`, `layout/`) | `domain`, `hooks`, `config` |
| `src/pages/` | Page composition (`DashboardPage`) | everything under `src` |
| `server/` | Node-only API proxy, Yahoo provider, cache, rate limiter | `src/domain`, `src/services/MarketDataProvider` (types) |
| `scripts/` | Manual tooling (`smoke-live.ts`), not run in CI | anything |

Rules:
- `src/domain` never imports React or anything from `components`, `hooks`, `services` or `server`.
- Browser code (`src`) never imports from `server/`; `server/` never imports React.
- Only `components/charts/ComparisonChart.tsx` imports the chart library (Recharts). Panels use it
  through `LazyComparisonChart`, which keeps Recharts out of the main bundle.
- Components do not fetch directly. They use hooks, which use the injected provider.

## Key design decisions

- **Provider abstraction.** The UI depends only on `MarketDataProvider`. Swapping the data
  source changes one line in `src/main.tsx`.
- **Comparable charts.** Each series is rebased to 100 at the start of the window
  (`buildComparisonData`) so stocks with very different prices share one axis.
- **Windows.** `1D` = most recent regular trading session (falls back automatically on
  weekends and holidays), `7D` = 7 calendar days, `1Q` = about 92 days of daily data. The
  mapping lives in `server/yahooProvider.ts` (`WINDOW_QUERY`); labels in `src/domain/timeWindows.ts`.
- **State.** No global store. Server data is loaded by `useAsync` (abortable, with retry);
  UI state (selected window) is local `useState`. Add a store only when a feature needs shared
  state that props and context cannot reasonably carry.
- **Partial failure.** `useHistories` uses `Promise.allSettled`. If some companies fail, the
  rest are charted and the failed symbols are listed with a Retry button.

## Error handling

| Layer | Behaviour |
|---|---|
| Input | `validateSymbol` allowlist (`^[A-Z0-9.\-^=]{1,12}$`) and `validateSearchQuery` (autocomplete) run on the server (authoritative) and in providers |
| Server | Upstream timeout (10 s), per-IP rate limit, stale-cache fallback, generic error bodies, structured JSON logs |
| Client provider | Response shape is validated; network, timeout and API errors become typed `FinanceError` codes |
| UI | `ChartCard` renders loading, error with Retry, and empty states. `ErrorBoundary` isolates each section. `toUserMessage` maps errors to safe text |

Never return raw upstream messages, stack traces or file paths to the client. Details go to
the server log only.

## Testing

```bash
npm run lint && npm run typecheck && npm test && npm run build && npm audit --audit-level=high
npm run smoke:live   # manual, hits the real Yahoo service; never run in CI
```

- Unit: `domain` (metrics, validation), providers, cache, rate limiter.
- Server: `server/app.test.ts` starts the real HTTP server on an ephemeral loopback port with a fake provider.
- Component/page: `DashboardPage.test.tsx` with `MockMarketDataProvider` (the chart is mocked because jsdom has no layout).
- CI must never call the live Yahoo service.

## Extending the app

### Add or change a tracked company
Edit `src/config/companies.ts`. Keep at most 5 entries (IBM plus four competitors). Add a
base price to `BASE_PRICE` in `MockMarketDataProvider.ts` only if you want realistic demo data.

### Add a new chart or panel
1. Compose `ChartCard` (handles loading, error and empty states) around your content.
2. Load data with an existing hook, or add one in `src/hooks/` using `useAsync`.
3. Put the panel in `src/components/dashboard/` and mount it in `DashboardPage`.
4. Add a test with `MockMarketDataProvider`.

### Add a new data source
Implement `MarketDataProvider`, add tests, and select it in `src/main.tsx`. Set
`readonly isDemo = true` if the data is synthetic.

### Feature: chart for a user-selected company
Implemented from `docs/pr-feature-request-example.md` without changing the existing dashboards:
- `SymbolSelector` validates input with `validateSymbol` before anything is requested.
- `CustomCompanyPanel` charts the raw price of one company in the dashboard's current window,
  built on `ChartCard` and `useHistory(symbol, window)`, so loading, error and Retry states come for free.
- `DashboardPage` holds one new piece of local state (the selected symbol).
- `LazyComparisonChart` is the shared, code-split wrapper both panels use to draw charts.
- No server change: `/api/history` already accepts any valid symbol. Unknown symbols return
  `INVALID_SYMBOL`, which the panel shows as "That ticker symbol is not valid."

### Feature: performance ranking table
Implemented from issue #4 without any server or provider change:
- `rankByPercentChange` (in `domain/metrics.ts`) is pure: highest change first, ties keep the
  configured company order, and companies with no usable data go last with `rank: null`
  (never treated as 0%). `formatPercentChange` renders signed text and never `-0.00%`.
- `DashboardPage` makes one `useHistories(COMPANY_SYMBOLS, window)` call and passes the result as a
  `histories` prop to both `ComparisonPanel` and `RankingTable`. The chart and the table therefore
  always agree, and data is requested once per window. Neither panel loads data itself.
- `RankingTable` is built on `ChartCard`, so loading, error and Retry states are shared. A company
  that failed to load stays in the table as "Unavailable". IBM is highlighted via `PRIMARY_SYMBOL`.
- Direction is shown with ▲/▼ and +/- signs as well as colour.

### Feature: ticker autocomplete
Implemented from issue #6. It adds one server route and one provider method:
- **Contract.** `MarketDataProvider.searchSymbols(query, signal)` returns up to 8
  `SymbolSuggestion`s (`symbol`, `name`, optional `exchange`). The method is required, so the type
  checker flags any provider that does not implement it. `MockMarketDataProvider` searches a small
  fixed catalogue, so `dev:mock` autocomplete works offline (marked by the "Demo data" badge).
- **Validation.** `normalizeSearchQuery` / `validateSearchQuery` (in `domain/metrics.ts`) are an
  allowlist: 2 to 40 characters of letters, digits, spaces and `. , & ' - ^ =`. The server applies
  it before calling upstream; the UI applies the same function so it never sends an unusable query.
- **Server.** `GET /api/search?q=...` goes through the same loopback binding, method check, rate
  limiter and generic error bodies as the other routes. `YahooMarketDataProvider.searchSymbols`
  keeps only `EQUITY` and `ETF` results with a chartable ticker, and prefers `longname` over
  `shortname`. `CachingMarketDataProvider` caches searches for 10 minutes (case and spacing
  insensitive) and serves a stale list if Yahoo fails. The route needs CODEOWNERS review.
- **Client.** `HttpMarketDataProvider` validates the response shape like every other call.
  `useSymbolSearch(text)` waits 250 ms after the last keystroke, aborts the previous request, and
  ignores any response that does not belong to the current query, so a slow old answer can never
  replace a newer one. Like `useAsync`, it sets state only in async callbacks.
- **UI.** `SymbolSelector` is an ARIA combobox: arrow keys move, Enter selects, Escape closes,
  `aria-activedescendant` tracks the highlighted option, and a polite status message gives the
  count. With no option highlighted, Enter still submits the typed text. If suggestions fail or are
  empty, the field shows a short message and keeps working as a plain ticker input; the dashboard
  is unaffected. Choosing a suggestion calls the same `onSelect` as "Show chart", so
  `CustomCompanyPanel` is unchanged.

## Security notes

- The API server binds to `127.0.0.1` only. Do not change this to `0.0.0.0`.
- No secrets are needed. If one is ever added, read it from an environment variable and never
  commit it; `.env*` files are git-ignored (`.env.example` is the template).
- Pin dependencies through `package-lock.json`, run `npm audit` in CI, and keep packages current
  (Dependabot is enabled).
- TypeScript is held at `~6.0.x` because `typescript-eslint` does not yet support TypeScript 7.
  Revisit when it does.
