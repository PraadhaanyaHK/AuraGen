# AuraGen work log

This is the durable, concise progress history for new workspace conversations.
It is not a verbatim transcript.

## Week 1 - Day 1 - Task 1A: Foundation and shared contracts

- Kept a single root TypeScript package; did not introduce a monorepo.
- Added the canonical ten-field synthetic form catalogue and shared metadata,
  telemetry, friction, adaptation, adaptive-plan, WebSocket, and error
  contracts in `src/contracts.ts`.
- Added strict Zod validation, JSON Schema, exact-once field coverage checks,
  documentation, and contract tests.
- Verified with typecheck, lint, and 14 tests in the Day 1 session.
- Base commit present before Day 2 work: `80b1ab7` (`chore: establish AuraGen
  Week 1 contracts`).

## Week 1 - Day 2 - Task 1B: Original form and renderer foundation

- Added the responsive four-section original form, visible synthetic Research
  Demo disclaimer, accessible helpers and validation messages, and the
  temporary four-step wizard presentation.
- Added an application-owned component registry for all ten catalogue IDs.
  Input types and validation bounds are derived from the shared catalogue.
- Kept one React Hook Form instance above both layouts with
  `shouldUnregister: false`; no backend submission was added.
- Added renderer tests for field coverage and input types, validation,
  wizard-step validation, and value preservation when switching layouts.
- Updated the README with local run instructions.
- Latest verification: `npm test` (18 tests), `npm run typecheck`,
  `npm run lint`, and `npm run build` all passed.

## Week 1 - Task 1C: Browser telemetry tracker

- Added a reusable in-memory telemetry service and React hook scoped to the
  financial form; it publishes a rolling 30-second aggregate summary every
  five seconds and clears timers/state on disable or unmount.
- Tracks focus, blur, value-free input-change occurrences, validation failures,
  repeated clicks, field switches, focus-to-first-change/blur duration,
  wizard backtracking, and mouse-only movement-direction corrections.
- Added a local summary inspector; no network, WebSocket, or persistence
  integration was added.
- Telemetry contract summaries contain timestamps, counters, and aggregate
  hesitation-duration metrics only. Raw typed values and pointer coordinates
  are not read by or retained in the tracker.
- Known thresholds: repeated clicks are consecutive clicks on the same form
  field/action within 1 second; mouse corrections are direction reversals
  within 500 milliseconds. Hesitation is measured from focus to first change,
  or to blur if no change occurred. Wizard backtracks are counted only when
  navigating to a lower step index. Validation failures count once per failed
  field blur when its current value is invalid, and once per failed submit or
  wizard-step validation attempt (not once per invalid field in a submission).
- Added deterministic timestamped event helpers and focused tests.

## Week 2 - Day 2 - Task 2A: Interaction friction score and trigger

- Added a deterministic, provisional IFS formula with centralized weights,
  normalization counts, score bands, click/hesitation thresholds, pointer
  sample minimum, window continuity, and cooldown policy. The WebSocket
  contract version was raised to 1.1 for the new telemetry and score response
  fields.
- Preserved existing focus-to-change duration metrics and added an aggregate
  counter for focus held at least 12 seconds without change before blur.
  Repeated-click detection now uses the specified 1.2-second window.
- Added pointer-feature exclusion and weight renormalization for unavailable
  corrections or fewer than ten mouse samples. Pointer speed is not recorded
  or scored.
- Added typed score explanations and automatic/manual trigger eligibility,
  consecutive-window hysteresis, independent task-signal tracking, 90-second
  cooldown, automatic opt-out, manual “Simplify now,” and same-window restore
  suppression.
- Wired local automatic/manual simplification and restore controls into the
  renderer; no telemetry or form values are sent to a provider.
- Verification: `npm test` (39 tests), `npm run typecheck`, and `npm run lint`
  passed.

## Week 2 - Day 3 - Task 2B: Frontend telemetry WebSocket integration

- Added a standalone Node `ws` service on `/telemetry`, with a 16 KiB frame
  limit, shared Zod message validation, bounded summary counts, stale-window
  rejection, request-ID deduplication, and per-connection trigger state.
- The Vite client sends only one aggregate summary per five-second interval,
  correlates responses, prevents overlapping requests, surfaces connection
  status, and reconnects with bounded backoff. Form controls remain usable
  while the service is disconnected.
- The service returns the shared IFS response and trigger eligibility. It
  keeps state in memory only; plan generation and `adaptation.request` remain
  disabled. No form values, typed text, identifiers, or raw pointer
  coordinates are transmitted.
- Added real WebSocket integration coverage for low/high scores, high-friction
  trigger hysteresis, pointer-only exclusion, malformed/oversized/stale
  messages, request correlation/deduplication, and client reconnect behavior.
- Verification: `npm test` (47 tests), `npm run typecheck`, `npm run lint`,
  `npm run build`, and `git diff --check` all passed.

## Week 2 - Task 2C day 4: Structured AI generation pipeline

- Added a server-only, deterministic mock-first generation interface with an
  optional LangChain `ChatOpenAI` structured-output adapter using `gpt-4o` by
  default.
- Live prompts include only the fixed form ID, schema version, approved field
  metadata, and aggregate friction reasons. The system prompt forbids fields,
  controls, validation changes, executable code, financial decisions, and
  submission actions.
- Provider responses are parsed through Zod and the existing exact-once field
  coverage validator. Missing credentials, provider failures, timeouts, and
  malformed output return a safe approved-field mock fallback.
- Added provider-mocked tests for default mock mode, payload boundaries,
  malformed output, missing credentials, and provider failure. No paid model
  call is required by CI.
- Verification: `npm test`, `npm run typecheck`, `npm run lint`, and
  `npm run build`.

## Week 2 - Task 2D day 5: Validated plan to state-preserving wizard

- Connected eligible friction triggers to `adaptation.request` WebSocket
  messages and receive `adaptation.plan` responses from the mock/live generator.
- Added client-side Zod and exact field coverage validation plus registry
  resolution; unknown fields and unsupported components remain unusable.
- Replaced the hardcoded wizard with plan-driven 3–5 step navigation, progress,
  Back/Next controls, and a safe prebuilt fallback.
- Preserved one React Hook Form instance and `shouldUnregister: false`, including
  values and validation across original/wizard/original switching.
- Added Reset fields and documented mock-mode reproduction of the end-to-end
  telemetry, IFS, generation, validation, wizard, and restore flow.
- Verification: focused adapter/renderer integration tests, full test suite,
  typecheck, lint, build, and `git diff --check`.

## Mid-Project Review - 2026-11-21

- Audited the integrated Week 1-2 MVP through the original form, validation,
  local telemetry, IFS, WebSocket, mock/live generation boundaries, plan
  validation, wizard rendering, value restoration, and fallback paths.
- Fixed automatic adaptation so it uses the independent signal recorded in the
  friction response rather than requiring it in the current summary.
- Fixed manual simplification to use the prebuilt approved fallback directly
  instead of sending an adaptation request outside the eligible score contract.
- Isolated form tests from native WebSocket transport events.
- Final verification: 55 tests passed across 7 test files, typecheck passed,
  lint passed, and the production build passed.
- Added the evidence pack at `docs/MID_PROJECT_REVIEW.md`.
- Identified the Babel AST static-analysis demonstration and live provider
  credentials as incomplete/not configured rather than completed.

## Week 3 - Day 1 - Task 3A: Contextual generation and form-state continuity

- Expanded generation context with form ID, schema version, section relationships,
  approved field metadata, aggregate friction reasons and relevant score
  explanations, presentation mode, and previous approved plan metadata.
- Kept live context data-only and excluded values, typed text, identifiers, pointer
  coordinates, DOM contents, and executable instructions. Strengthened system
  restrictions against context-injected instructions and field-definition changes.
- Added presentation-mode and prior-plan metadata to adaptation requests.
- Preserved wizard step position and centralized React Hook Form state across
  layout transitions and subsequent plans. Added layout-transition heading focus
  and invalid-current-field focus after failed advancement.
- Added continuity coverage for multi-field entry, Back/Next navigation,
  original-layout restoration, and receiving a second plan.
- Verification: 56 tests passed across 7 test files; typecheck, lint, production
  build, and `git diff --check` passed.

## Week 3 - Task 3B: Resilience and failure recovery

- Kept provider timeouts abortable and added at most one retry by default (up to
  two when explicitly configured), only for timeouts and classified transient
  network/HTTP failures. Invalid schema output and non-retryable failures are
  not retried.
- Deduplicated request IDs for both telemetry and generation on each WebSocket
  connection. The client tracks the latest generation request, rejects stale
  responses, and cancels pending responses when restoring or resetting.
- Improved disconnect handling with stable-connection-aware bounded reconnect
  backoff. Backend, provider, timeout, invalid-plan, and request-validation
  failures leave the original form and current values intact.
- Added an adaptive renderer error boundary and synchronous focus fallback when
  animation-frame scheduling fails. Kept manual simplification and restore
  controls available regardless of service status.
- Limited diagnostics to fixed messages and safe error/event metadata; no
  request payloads, form values, or raw provider errors are logged.
- Added provider retry/timeout, request deduplication, stale response, backend
  disconnect/reconnect, validation rejection, invalid plan, renderer exception,
  and animation fallback tests.
- Verification: 66 tests passed across 7 test files; typecheck, lint, production
  build, and `git diff --check` passed.

## Week 3 - Task 3C day 3: Security hardening

- Reviewed browser telemetry, WebSocket handling, provider prompts/logging,
  generated-plan validation, and renderer boundaries. Found and fixed a
  medium-severity WebSocket issue: cross-origin connections were accepted and
  client-supplied eligibility could trigger generation without a qualifying
  server-scored window.
- Restricted the WebSocket server to loopback binds and exact allowed browser
  origins. Adaptation generation now requires a current, server-scored
  eligible window; that eligibility is one-use and the trusted server score
  supplies generation context.
- Capped provider completion at 512 tokens and serialized generated output at
  16 KiB, retaining schema text bounds, timeout, and safe fallback behavior.
- Added regression tests for disallowed origins, non-loopback binds, forged
  eligibility, one-use authorization, prompt-injection-shaped context, and
  oversized provider output.
- Added `SECURITY-REVIEW.md` documenting the finding, verification boundaries,
  prototype limitations, and dependency/configuration risks. The Babel AST
  static-analysis demonstration remains unimplemented and separate from the
  runtime renderer.
- The initial dependency audit reported seven moderate findings in the
  development lint dependency chain. Upgraded `typescript-eslint` to 8.74.0;
  the post-update audit reported zero vulnerabilities.
- Verification: 71 tests passed across 7 files; typecheck, lint, production
  build, `npm audit`, and `git diff --check` passed. The production bundle
  contained no `OPENAI_API_KEY` or `new Function` matches.

## Week 3 - Task 3D day 4: Accessibility, motion, and pilot calibration

- Added lightweight Framer Motion position and wizard-step transitions, using
  reduced-motion preferences and no exit-wait or input-blocking state. Kept the
  animation bundle within the existing build chunk limit with `LazyMotion`.
- Improved focus restoration, first-invalid-field focus, visible focus on
  programmatically focused headings, wizard progress announcements, and
  accessible step instructions/errors. Increased interactive touch targets.
- Added keyboard, focus, reduced-motion, accessible validation/progress, and
  reproducible pilot-scenario regression coverage.
- Added `docs/PILOT_CALIBRATION.md` with scripted completion times, errors,
  repeated clicks, backtracks, adaptation frequency, original provisional
  weights, false-positive controls, questionnaire suggestion, and limitations.
- Synthetic replay scores: normal 11 (0/2 adaptations), moderate friction 50
  (0/2), high friction 100 (1/2). Pointer-only activity scores 5 and does not
  trigger; one prolonged unchanged pause scores 11 and does not trigger.
  Existing filters and weights were not adjusted. IFS is documented as a
  heuristic UX estimate, not a psychological diagnosis.
- Browser verification covered 390px mobile and 1280px desktop widths,
  reduced-motion and normal-motion preferences, keyboard step navigation,
  focus restoration, overflow, and 44px targets. The browser context did not
  provide touch emulation; physical touch-device validation remains a
  limitation.
- Verification: 78 tests passed across 8 files; typecheck, lint, production
  build, and `git diff --check` passed.

## Week 3 - Readiness review - 2026-11-27

- Reviewed form-state continuity, wizard navigation/restoration, generation
  recovery, timeouts/retries, stale responses, security boundaries, telemetry
  privacy, accessibility, and pilot reproducibility.
- Found and fixed a stale-response race: restoring/resetting/manual
  simplification now invalidates an in-flight telemetry score as well as plan
  generation, so an old eligible score cannot start a new plan afterward.
- Added regression coverage for touched invalid field state across layouts,
  delayed eligible scores after restore, generation failure preserving values,
  and the maximum retry cap. Updated the second-plan continuity test to respond
  to the current telemetry request after cancellation.
- Added `docs/WEEK_3_READINESS_REPORT.md` with review results and limitations;
  corrected the current implementation summary in `docs/PROJECT_CONTEXT.md`.
- Verification: 82 tests passed across 8 files; lint, typecheck, production
  build, and `git diff --check` passed. A browser check with reduced motion
  enabled verified keyboard wizard navigation and focus restoration. The
  shared page's telemetry WebSocket was offline during that check; the form
  remained usable and WebSocket integration remains covered by tests.

## Internship presentation notes - 2026-11-27

- Added `docs/INTERNSHIP_WEEKS_2_AND_3_NOTES.md` with plain-language Week 2
  and Week 3 summaries, a short speaking script, verification results, and
  clear prototype limitations.

## Week 4 - Task 4A day 1: Performance and latency optimisation

- Added opt-in backend stage timings and development-only browser marks for
  request, response, plan render, and interactive completion. No form values
  are included in diagnostics.
- Added `npm run measure:latency -- 21`, a repeatable real loopback WebSocket
  benchmark. A 2026-12-23 rerun in mock mode measured cold-first request n=1
  and warm n=20. Final warm client/server round-trip median 1.301 ms, p95
  2.088 ms; generation median 0.014 ms, p95 0.029 ms; validation median
  0.096 ms, p95 0.205 ms.
- One complete warm browser trial measured 15 ms from backend acceptance to
  interactive plan. This single sample is not enough to claim a stable p95 or
  establish the two-second target. Live-provider mode was not configured.
- Fixed a client/server contract mismatch that sent zero consecutive windows
  despite server authorization, preventing browser plan generation. Added a
  regression assertion.
- No plan cache or renderer/WebSocket optimization was added: repeated mock
  measurements did not identify those stages as bottlenecks. Full details,
  conditions, reproducibility steps, and limitations are in
  `docs/PERFORMANCE_LATENCY_REPORT.md`.
- Verification: 83 tests passed across 8 files; typecheck, lint, production
  build, and `git diff --check` passed. The 21-trial mock WebSocket benchmark
  and one correlated browser end-to-end trial completed successfully.

## Project completion pass - 2026-12-23

- Added a separate Babel parser/traverse static-analysis demonstration for
  JavaScript/JSX, with `npm run audit:demo` and focused tests for benign input,
  selected suspicious AST constructs, source locations, and syntax errors.
  Source is parsed, never executed; the audit is educational and is not a
  renderer security boundary.
- Updated the current benchmark results and project overview. Live-provider
  credentials remain unconfigured; no paid provider request was made.
- Applied compatible dependency updates after the audit dependency install
  surfaced advisories; `npm audit` and `npm audit --omit=dev` reported zero
  vulnerabilities.
- Prototype verification: 86 tests across 9 files, typecheck, lint, production
  build, the audit demo, and the 21-trial latency benchmark passed.
- Remaining limitations are production hosting/TLS termination, WebSocket
  client authentication, external monitoring, durable storage (intentionally
  omitted for telemetry privacy), live-provider credentials, and
  participant/device studies. The local demo does not represent these as
  completed production capabilities, and its single browser trial does not
  establish a stable end-to-end latency percentile.

## Code-Gen API completion - 2026-12-23

- Added a separate loopback-only Node HTTP service with `GET /health` and
  `POST /api/plan-preview`. The preview accepts exactly `{}`, returns a
  server-validated deterministic plan, and cannot call the live provider.
- Added exact-origin CORS checks, 16 KiB request-body limits, bounded headers
  and request timeouts, a 60-per-minute per-client preview limit, safe response
  headers, and data-free request diagnostics.
- Added production-mode bearer-token requirements using a server environment
  secret (minimum 32 bytes and constant-time comparison). The service remains
  loopback-only; TLS must terminate at a trusted reverse proxy. The WebSocket
  service remains the only live-generation path and still must not be exposed
  to untrusted networks.
- Added an API build/start flow and tests for plan validation, input privacy,
  malformed/oversized requests, origin policy, rate limits, authentication,
  production startup requirements, and mock-only generation.
- Verified the compiled HTTP API with a live loopback smoke test: health
  returned `ok` and the plan preview returned four steps covering all ten
  approved fields exactly once.
- Final verification on the Code-Gen branch: 94 tests across 10 files,
  typecheck, lint, API and frontend production builds, AST demo, full and
  production-only npm audits (zero vulnerabilities), and `git diff --check`
  passed.
