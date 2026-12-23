export type AdaptationPerformancePhase =
  | "request-sent"
  | "response-received"
  | "plan-rendered"
  | "interactive";

const MARK_PREFIX = "auragen:adaptation";

export function isAdaptationPerformanceEnabled(): boolean {
  return (
    import.meta.env.DEV &&
    import.meta.env.VITE_AURAGEN_PERFORMANCE_DIAGNOSTICS === "true"
  );
}

export function markAdaptationPerformance(
  requestId: string,
  phase: AdaptationPerformancePhase,
): void {
  if (!isAdaptationPerformanceEnabled()) {
    return;
  }
  performance.mark(`${MARK_PREFIX}:${requestId}:${phase}`, {
    detail: { wallTimeMs: Date.now() },
  });
}
