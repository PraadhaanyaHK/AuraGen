# AuraGen adaptation latency report

## Result

**Status: partially achieved; the under-two-second target is not yet
established.** One complete warm browser adaptation measured 15 ms from backend
acceptance to the rendered plan's interactive mark. That is below two seconds
for this mock-mode run, but one end-to-end sample cannot establish a median or
p95. The separate repeated WebSocket benchmark also completed below two
seconds, but it does not include React rendering.

Live-provider latency was not measured: live mode and `OPENAI_API_KEY` were not
configured. These local mock results do not predict provider or production
network latency.

## Measurement definitions

- **Start:** backend has parsed and accepted an eligible, valid
  `adaptation.request`.
- **End:** React has committed the complete validated plan and the passive
  effect has marked it interactive. The plan is still data-only JSON; no
  partial code is streamed or executed.
- **Backend stages:** request processing, deterministic generation, plan
  validation, and WebSocket response delivery are timed independently by
  `performance.now()`.
- **Browser stages:** request sent, response received, plan rendered, and
  interactive completion are marked with the same request ID. Match that ID to
  the backend's `AuraGen adaptation latency` diagnostic to calculate
  acceptance-to-interactive using the shared machine wall clock.
- **p95:** nearest-rank percentile (`ceil(0.95 * n)`). Cold-first-request
  results have one sample, so p95 equals that single observation and is not a
  reliability claim.

Diagnostic detail is opt-in. Start the server with
`AURAGEN_PERFORMANCE_DIAGNOSTICS=true` and the Vite app with
`VITE_AURAGEN_PERFORMANCE_DIAGNOSTICS=true`. Browser marks are development-only.
The benchmark outputs stage timings and request IDs only; it does not send,
cache, or log form values.

## Environment and conditions

- Windows 11 Home Single Language, build 26300, 64-bit
- Node.js 26.13.1; npm 11.20.0
- Intel Core i7-12650H
- Browser: VS Code 1.148.0 / Electron 43.8.10 / Chromium 150.0.7871.250
- Browser viewport: 1024 x 768; reduced motion enabled
- Provider/model: deterministic mock; no live provider configured
- Network: client and server on loopback WebSocket; no proxy configured and no
  external network in the measured request path
- Cache: no plan cache; warm samples benefit only from an already-running
  process/JIT and OS runtime caches

## Repeated mock WebSocket trials

Reproduce the server-side portion with:

```powershell
npm run measure:latency -- 21
```

The script opens a real loopback WebSocket for each trial, obtains a valid
server-scored eligibility, submits a valid adaptation request, validates the
returned plan, and records the browser-client round trip. It classifies the
first accepted request as cold-first-request and the remaining twenty as warm.
Server startup and module import occur before the measured acceptance point.

| Stage | Cold n=1 median / p95 (ms) | Warm n=20 median (ms) | Warm p95 (ms) |
|---|---:|---:|---:|
| Request processing | 0.081 / 0.081 | 0.014 | 0.031 |
| Deterministic generation | 0.165 / 0.165 | 0.014 | 0.029 |
| Plan validation | 2.095 / 2.095 | 0.096 | 0.205 |
| WebSocket response delivery | 0.539 / 0.539 | 0.178 | 0.462 |
| Client/server WebSocket round trip | 9.325 / 9.325 | 1.301 | 2.088 |

Revalidation on 2026-12-23 used Node.js 26.13.1 on Windows x64 and the same
21-trial mock loopback command. These are synthetic high-friction requests,
not human interaction latencies. The first request had the largest validation
duration (2.095 ms); warm validation was 0.205 ms at p95. Generation and
request handling remained small in mock mode. The observed values vary between
runs and are not a production or live-provider latency guarantee.

## Complete browser trial

One successful warm end-to-end trial was observed in the integrated browser.
Its correlated stages were:

| Stage | Elapsed from accepted request (ms) |
|---|---:|
| Browser received response | 7 |
| Plan committed to renderer | 15 |
| Interactive mark | 15 |
| Total: accepted to interactive | **15** |

Sample count is **1**; no browser median or p95 is reported. The previous
two-animation-frame completion probe added 1.8 seconds while the browser was
backgrounded, so it was replaced with a React post-commit passive-effect mark;
that artificial wait is not included in this trial.

For a browser reproduction, start `npm run dev:ws` and `npm run dev` with the
diagnostic flags above. Use synthetic values only, create a high-friction
aggregate that meets the existing server eligibility policy across two
continuous windows, and inspect:

```js
performance.getEntriesByType("mark")
  .filter((entry) => entry.name.startsWith("auragen:adaptation:"))
```

The server log contains the matching request ID and acceptance timestamp.
Automatic eligibility is intentionally not bypassed for measurement.

## Optimization decisions

- No layout-plan cache was added. The measured mock generation and warm
  validation stages are negligible; no measured bottleneck justifies cache
  invalidation and schema/form-version risk. Generated text also depends on
  approved metadata and contextual friction/presentation/prior-plan inputs.
  Any future cache must key all of those inputs plus schema and form versions,
  and must never include form values.
- Existing in-flight request suppression and request-ID deduplication remain
  in place; no duplicate-generation regression was observed.
- No WebSocket or renderer optimization was justified by the repeated mock
  measurements. The renderer is marked after the complete validated plan is
  committed; the original-layout fallback remains available on errors.
- Fixed the client request's consecutive-window count: the UI now sends at
  least two when the server has already authorized an eligible high-friction
  score. The previous local counter remained zero and caused otherwise
  authorized browser requests to fail contract validation before generation.

## Limitations

- Only one complete browser adaptation was captured, so the two-second
  end-to-end target is **not established** despite the one observed 15 ms run.
- No live-provider trials, remote network measurements, production build
  browser trials, or true process-startup measurements were performed.
- The loopback benchmark separates server and transport work from browser
  rendering; it must not be presented as end-to-end UI latency.
