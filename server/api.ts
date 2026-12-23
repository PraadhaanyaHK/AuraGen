import { timingSafeEqual } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { performance } from "node:perf_hooks";
import { z } from "zod";
import {
  MAX_WEBSOCKET_MESSAGE_BYTES,
  validateAdaptiveUiPlan,
} from "../src/contracts.js";
import {
  generateAdaptiveUiPlan,
  type GenerationInput,
} from "./generation.js";

const MAX_REQUESTS_PER_MINUTE = 60;
const RATE_LIMIT_WINDOW_MS = 60_000;
const MAX_RATE_LIMIT_CLIENTS = 256;
const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

const PlanPreviewRequestSchema = z.object({}).strict();

type ApiErrorCode =
  | "INVALID_MESSAGE"
  | "MESSAGE_TOO_LARGE"
  | "RATE_LIMITED"
  | "UNAUTHORIZED"
  | "INTERNAL_ERROR";

type RateLimitBucket = {
  windowStartedAt: number;
  requestCount: number;
};

export type ApiServerOptions = {
  host?: string;
  port?: number;
  allowedOrigins?: readonly string[];
  apiToken?: string;
  production?: boolean;
  now?: () => number;
  generatePlan?: typeof generateAdaptiveUiPlan;
};

class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

function isLoopbackHost(host: string): boolean {
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}

function createAllowedOriginSet(origins: readonly string[]): Set<string> {
  const allowedOrigins = new Set<string>();
  for (const origin of origins) {
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      throw new RangeError("Allowed API origins must be valid URLs");
    }
    if (
      (parsedOrigin.protocol !== "http:" &&
        parsedOrigin.protocol !== "https:") ||
      parsedOrigin.origin !== origin
    ) {
      throw new RangeError(
        "Allowed API origins must be exact HTTP or HTTPS origins",
      );
    }
    allowedOrigins.add(origin);
  }
  if (allowedOrigins.size === 0) {
    throw new RangeError("At least one API origin must be allowed");
  }
  return allowedOrigins;
}

function setResponseHeaders(
  response: ServerResponse,
  origin?: string,
): void {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Security-Policy", "default-src 'none'");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Vary", "Origin");
  if (origin !== undefined) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader(
      "Access-Control-Allow-Headers",
      "authorization, content-type",
    );
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  }
}

function sendJson(
  response: ServerResponse,
  status: number,
  value: unknown,
): void {
  const body = JSON.stringify(value);
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Content-Length", Buffer.byteLength(body));
  response.end(body);
}

function sendError(
  response: ServerResponse,
  status: number,
  code: ApiErrorCode,
  message: string,
): void {
  sendJson(response, status, {
    error: { code, message, retryable: false },
  });
}

function createRateLimiter(now: () => number) {
  const clients = new Map<string, RateLimitBucket>();
  return (clientAddress: string): boolean => {
    const currentTime = now();
    const bucket = clients.get(clientAddress);
    if (bucket !== undefined) {
      if (currentTime - bucket.windowStartedAt < RATE_LIMIT_WINDOW_MS) {
        if (bucket.requestCount >= MAX_REQUESTS_PER_MINUTE) {
          return false;
        }
        bucket.requestCount += 1;
        return true;
      }
      bucket.windowStartedAt = currentTime;
      bucket.requestCount = 1;
      return true;
    }

    for (const [address, client] of clients) {
      if (currentTime - client.windowStartedAt >= RATE_LIMIT_WINDOW_MS) {
        clients.delete(address);
      }
    }
    if (clients.size >= MAX_RATE_LIMIT_CLIENTS) {
      return false;
    }
    clients.set(clientAddress, {
      windowStartedAt: currentTime,
      requestCount: 1,
    });
    return true;
  };
}

function isAuthorized(
  request: IncomingMessage,
  apiToken: string | undefined,
): boolean {
  if (apiToken === undefined) {
    return true;
  }
  const authorization = request.headers.authorization;
  if (authorization === undefined || !authorization.startsWith("Bearer ")) {
    return false;
  }
  const provided = Buffer.from(authorization.slice("Bearer ".length));
  const expected = Buffer.from(apiToken);
  return (
    provided.length === expected.length &&
    timingSafeEqual(provided, expected)
  );
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const contentType = request.headers["content-type"]
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    request.resume();
    throw new ApiRequestError(
      415,
      "INVALID_MESSAGE",
      "Content-Type must be application/json.",
    );
  }

  const declaredLength = Number(request.headers["content-length"]);
  if (
    Number.isFinite(declaredLength) &&
    declaredLength > MAX_WEBSOCKET_MESSAGE_BYTES
  ) {
    request.resume();
    throw new ApiRequestError(
      413,
      "MESSAGE_TOO_LARGE",
      "Request body exceeds the allowed size.",
    );
  }

  const chunks: Buffer[] = [];
  let receivedBytes = 0;
  let tooLarge = false;
  for await (const chunk of request) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    receivedBytes += bytes.byteLength;
    if (receivedBytes > MAX_WEBSOCKET_MESSAGE_BYTES) {
      tooLarge = true;
      chunks.length = 0;
    } else if (!tooLarge) {
      chunks.push(bytes);
    }
  }
  if (tooLarge) {
    throw new ApiRequestError(
      413,
      "MESSAGE_TOO_LARGE",
      "Request body exceeds the allowed size.",
    );
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    throw new ApiRequestError(
      400,
      "INVALID_MESSAGE",
      "Request body must contain valid JSON.",
    );
  }
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: {
    allowedOrigins: Set<string>;
    apiToken: string | undefined;
    allowPlanPreview: (address: string) => boolean;
    generatePlan: typeof generateAdaptiveUiPlan;
  },
): Promise<void> {
  const origin = request.headers.origin;
  if (origin !== undefined && !options.allowedOrigins.has(origin)) {
    request.resume();
    setResponseHeaders(response);
    sendError(response, 403, "INVALID_MESSAGE", "Origin is not allowed.");
    return;
  }
  setResponseHeaders(response, origin);

  if (request.method === "OPTIONS") {
    request.resume();
    response.statusCode = 204;
    response.end();
    return;
  }

  const pathname = new URL(
    request.url ?? "/",
    "http://127.0.0.1",
  ).pathname;
  if (request.method === "GET" && pathname === "/health") {
    sendJson(response, 200, { status: "ok" });
    return;
  }
  if (request.method !== "POST" || pathname !== "/api/plan-preview") {
    request.resume();
    sendError(response, 404, "INVALID_MESSAGE", "Route not found.");
    return;
  }

  const clientAddress = request.socket.remoteAddress ?? "unknown";
  if (!options.allowPlanPreview(clientAddress)) {
    request.resume();
    response.setHeader("Retry-After", "60");
    sendError(
      response,
      429,
      "RATE_LIMITED",
      "Plan preview request limit exceeded.",
    );
    return;
  }
  if (!isAuthorized(request, options.apiToken)) {
    request.resume();
    response.setHeader("WWW-Authenticate", "Bearer");
    sendError(response, 401, "UNAUTHORIZED", "Authentication is required.");
    return;
  }

  const body: unknown = await readJsonBody(request);
  if (!PlanPreviewRequestSchema.safeParse(body).success) {
    sendError(
      response,
      400,
      "INVALID_MESSAGE",
      "Plan preview accepts an empty JSON object only.",
    );
    return;
  }

  const startedAt = performance.now();
  try {
    const input: GenerationInput = { frictionReasons: [] };
    const result = await options.generatePlan(input, { mode: "mock" });
    if (result.error !== undefined) {
      console.warn("Plan preview generation failed", {
        code: result.error.code,
      });
      sendError(
        response,
        500,
        "INTERNAL_ERROR",
        "A preview plan could not be generated.",
      );
      return;
    }
    const plan = validateAdaptiveUiPlan(result.plan);
    console.info("Plan preview completed", {
      durationMs: performance.now() - startedAt,
    });
    sendJson(response, 200, plan);
  } catch {
    console.error("Plan preview generation failed", {
      code: "INTERNAL_ERROR",
    });
    sendError(
      response,
      500,
      "INTERNAL_ERROR",
      "A preview plan could not be generated.",
    );
  }
}

export async function startApiServer(
  options: ApiServerOptions = {},
): Promise<Server> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 3001;
  const production = options.production ?? process.env.NODE_ENV === "production";
  const apiToken = options.apiToken ?? process.env.AURAGEN_API_TOKEN;

  if (!isLoopbackHost(host)) {
    throw new RangeError("The HTTP API may only bind to a loopback host");
  }
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new RangeError("API port must be an integer between 0 and 65535");
  }
  if (production && apiToken === undefined) {
    throw new Error("AURAGEN_API_TOKEN must be configured in production");
  }
  if (apiToken !== undefined && Buffer.byteLength(apiToken) < 32) {
    throw new RangeError("AURAGEN_API_TOKEN must contain at least 32 bytes");
  }

  const allowedOrigins = createAllowedOriginSet(
    options.allowedOrigins ??
      process.env.AURAGEN_API_ALLOWED_ORIGINS
        ?.split(",")
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0) ??
      DEFAULT_ALLOWED_ORIGINS,
  );
  const now = options.now ?? (() => performance.now());
  const allowPlanPreview = createRateLimiter(now);
  const server = createServer(
    {
      headersTimeout: 5_000,
      keepAliveTimeout: 5_000,
      maxHeaderSize: 8 * 1024,
      requestTimeout: 10_000,
    },
    (request, response) => {
      void handleRequest(request, response, {
        allowedOrigins,
        apiToken,
        allowPlanPreview,
        generatePlan: options.generatePlan ?? generateAdaptiveUiPlan,
      }).catch((error: unknown) => {
        if (error instanceof ApiRequestError) {
          setResponseHeaders(response);
          sendError(response, error.status, error.code, error.message);
          return;
        }
        console.error("HTTP API request failed", { code: "INTERNAL_ERROR" });
        if (response.headersSent) {
          response.destroy();
        } else {
          setResponseHeaders(response);
          sendError(
            response,
            500,
            "INTERNAL_ERROR",
            "The request could not be processed.",
          );
        }
      });
    },
  );

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
  return server;
}
