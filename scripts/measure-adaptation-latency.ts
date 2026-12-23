import { once } from "node:events";
import { performance } from "node:perf_hooks";
import { WebSocket, type RawData, type WebSocketServer } from "ws";
import {
  ADAPTIVE_UI_SCHEMA_VERSION,
  CONTRACT_VERSION,
  FINANCIAL_FORM_METADATA,
  parseServerMessage,
  type FrictionScoreResponse,
  type TelemetrySummary,
} from "../src/contracts.js";
import { generateAdaptiveUiPlan } from "../server/generation.js";
import {
  type AdaptationPerformanceRecord,
} from "../server/telemetryWebSocket.js";
import { startTelemetryWebSocketServer } from "../server/startTelemetryWebSocket.js";

const EMPTY_COUNTS: TelemetrySummary["counts"] = {
  focusEvents: 0,
  blurEvents: 0,
  inputChanges: 0,
  validationErrors: 0,
  repeatedClicks: 0,
  hesitations: 0,
  prolongedUnchangedHesitations: 0,
  backtracks: 0,
  fieldSwitches: 0,
  pointerCorrections: 0,
  mouseSamples: 0,
};

function createSummary(end: number): TelemetrySummary {
  return {
    windowStart: new Date(end - 30_000).toISOString(),
    windowEnd: new Date(end).toISOString(),
    windowDurationMs: 30_000,
    counts: {
      ...EMPTY_COUNTS,
      validationErrors: 2,
      repeatedClicks: 2,
      backtracks: 2,
      fieldSwitches: 8,
    },
    metrics: {
      totalHesitationDurationMs: 0,
      averageHesitationDurationMs: 0,
    },
  };
}

function sendAndRead(
  socket: WebSocket,
  message: unknown,
): Promise<ReturnType<typeof parseServerMessage>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off("message", onMessage);
      reject(new Error("Timed out waiting for a WebSocket response"));
    }, 5_000);
    const onMessage = (data: RawData) => {
      clearTimeout(timer);
      try {
        resolve(parseServerMessage(data as Uint8Array));
      } catch (error) {
        reject(error);
      }
    };
    socket.once("message", onMessage);
    socket.send(JSON.stringify(message));
  });
}

function percentile(samples: number[], rank: number): number {
  const sorted = [...samples].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(rank * sorted.length) - 1)] ?? 0;
}

function summarize(
  records: Array<Record<string, number>>,
  key: string,
): { medianMs: number; p95Ms: number } {
  const samples = records
    .map((record) => record[key])
    .filter((value) => Number.isFinite(value));
  if (samples.length === 0) {
    return { medianMs: 0, p95Ms: 0 };
  }
  const sorted = [...samples].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
      : (sorted[middle] ?? 0);
  return {
    medianMs: median,
    p95Ms: percentile(sorted, 0.95),
  };
}

async function runTrial(
  server: WebSocketServer,
  trial: number,
  stageRecords: AdaptationPerformanceRecord[],
): Promise<Record<string, number>> {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Measurement server has no TCP address");
  }
  const socket = new WebSocket(
    `ws://127.0.0.1:${address.port}/telemetry`,
    { origin: "http://127.0.0.1:5173" },
  );
  await once(socket, "open");

  try {
    let windowEnd = Date.now();
    const firstSummary = createSummary(windowEnd);
    const firstScore = await sendAndRead(socket, {
      protocolVersion: CONTRACT_VERSION,
      requestId: crypto.randomUUID(),
      event: "telemetry.summary",
      payload: firstSummary,
    });
    if (firstScore.event !== "friction.score") {
      throw new Error("Expected the first friction score response");
    }

    windowEnd += 30_000;
    const telemetry = createSummary(windowEnd);
    const secondScore = await sendAndRead(socket, {
      protocolVersion: CONTRACT_VERSION,
      requestId: crypto.randomUUID(),
      event: "telemetry.summary",
      payload: telemetry,
    });
    if (
      secondScore.event !== "friction.score" ||
      !secondScore.payload.eligibleForAdaptation
    ) {
      throw new Error("Synthetic telemetry did not reach server eligibility");
    }
    const friction: FrictionScoreResponse = secondScore.payload;
    const requestId = crypto.randomUUID();
    const request = {
      protocolVersion: CONTRACT_VERSION,
      requestId,
      event: "adaptation.request",
      payload: {
        schemaVersion: ADAPTIVE_UI_SCHEMA_VERSION,
        form: FINANCIAL_FORM_METADATA,
        telemetry,
        friction,
        consecutiveHighWindows: 2,
        independentSignal: "validation-errors",
        presentationMode: "original",
        previousPlan: null,
      },
    };
    const sentAt = performance.now();
    const response = await sendAndRead(socket, request);
    const clientRoundTripMs = performance.now() - sentAt;
    if (response.event !== "adaptation.plan" || response.requestId !== requestId) {
      throw new Error("Expected a correlated validated adaptation plan");
    }
    const record = stageRecords.find((item) => item.requestId === requestId);
    if (record === undefined || !record.delivered) {
      throw new Error("Backend did not record successful response delivery");
    }

    return {
      trial,
      acceptedAtEpochMs: record.acceptedAtEpochMs,
      requestProcessingMs: record.requestProcessingMs,
      modelGenerationMs: record.modelGenerationMs,
      validationMs: record.validationMs,
      responseDeliveryMs: record.responseDeliveryMs,
      clientRoundTripMs,
    };
  } finally {
    socket.close();
    await once(socket, "close");
  }
}

const sampleCount = Number(process.argv[2] ?? 21);
if (!Number.isInteger(sampleCount) || sampleCount < 2 || sampleCount > 100) {
  throw new RangeError("Pass a sample count between 2 and 100");
}
if (process.env.AURAGEN_GENERATION_MODE === "live") {
  throw new Error("This benchmark requires explicit mock mode");
}

const stageRecords: AdaptationPerformanceRecord[] = [];
const server = await startTelemetryWebSocketServer({
  host: "127.0.0.1",
  port: 0,
  onAdaptationPerformance: (record) => stageRecords.push(record),
  generatePlan: (input, options) =>
    generateAdaptiveUiPlan(input, { ...options, mode: "mock" }),
});

try {
  const trials: Array<Record<string, number>> = [];
  for (let trial = 1; trial <= sampleCount; trial += 1) {
    trials.push(await runTrial(server, trial, stageRecords));
  }

  const cold = trials.slice(0, 1);
  const warm = trials.slice(1);
  const stageKeys = [
    "requestProcessingMs",
    "modelGenerationMs",
    "validationMs",
    "responseDeliveryMs",
    "clientRoundTripMs",
  ];
  console.log(
    JSON.stringify(
      {
        environment: {
          node: process.version,
          platform: process.platform,
          arch: process.arch,
          mode: "mock",
          model: "deterministic-mock",
          transport: "WebSocket over loopback",
          sampleCount,
          coldSamples: cold.length,
          warmSamples: warm.length,
          cache: "none",
        },
        cold: Object.fromEntries(
          stageKeys.map((key) => [key, summarize(cold, key)]),
        ),
        warm: Object.fromEntries(
          stageKeys.map((key) => [key, summarize(warm, key)]),
        ),
        trials,
      },
      null,
      2,
    ),
  );
} finally {
  server.close();
  await once(server, "close");
}
