import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FIELD_IDS,
  MAX_WEBSOCKET_MESSAGE_BYTES,
  validateAdaptiveUiPlan,
} from "../src/contracts.js";
import { startApiServer, type ApiServerOptions } from "../server/api.js";
import { generateAdaptiveUiPlan } from "../server/generation.js";

let server: Server;
let baseUrl: string;

async function startServer(options: ApiServerOptions = {}): Promise<void> {
  server = await startApiServer({ port: 0, ...options });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("API test server has no TCP address");
  }
  baseUrl = `http://127.0.0.1:${address.port}`;
}

async function stopServer(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

beforeEach(async () => {
  await startServer();
});

afterEach(async () => {
  await stopServer();
});

describe("loopback HTTP API", () => {
  it("serves health and a validated deterministic plan preview", async () => {
    const health = await fetch(`${baseUrl}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    expect(health.headers.get("cache-control")).toBe("no-store");

    const response = await fetch(`${baseUrl}/api/plan-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(200);
    const plan: unknown = await response.json();
    expect(
      validateAdaptiveUiPlan(plan).steps.flatMap(({ fieldIds }) => fieldIds),
    ).toEqual(FIELD_IDS);
  });

  it("accepts no caller-supplied data, including form values", async () => {
    const response = await fetch(`${baseUrl}/api/plan-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ values: { loanAmount: "private" } }),
    });
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain("private");
  });

  it("rejects unsupported content types, malformed JSON, and oversized bodies", async () => {
    const wrongType = await fetch(`${baseUrl}/api/plan-preview`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "{}",
    });
    expect(wrongType.status).toBe(415);

    const malformed = await fetch(`${baseUrl}/api/plan-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    expect(malformed.status).toBe(400);

    const oversized = await fetch(`${baseUrl}/api/plan-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: `"${"x".repeat(MAX_WEBSOCKET_MESSAGE_BYTES)}"`,
    });
    expect(oversized.status).toBe(413);
  });

  it("enforces exact allowed origins and returns matching CORS headers", async () => {
    const blocked = await fetch(`${baseUrl}/health`, {
      headers: { origin: "https://untrusted.example" },
    });
    expect(blocked.status).toBe(403);

    const allowed = await fetch(`${baseUrl}/health`, {
      headers: { origin: "http://127.0.0.1:5173" },
    });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(
      "http://127.0.0.1:5173",
    );
  });

  it("requires a sufficiently long bearer token when configured", async () => {
    await stopServer();
    const token = "local-demo-token-".repeat(3);
    await startServer({ apiToken: token });

    const unauthorized = await fetch(`${baseUrl}/api/plan-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(unauthorized.status).toBe(401);

    const authorized = await fetch(`${baseUrl}/api/plan-preview`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: "{}",
    });
    expect(authorized.status).toBe(200);
  });

  it("keeps preview requests on deterministic mock generation", async () => {
    await stopServer();
    let mode: string | undefined;
    await startServer({
      generatePlan: async (input, options) => {
        mode = options?.mode;
        return generateAdaptiveUiPlan(input, { ...options, mode: "mock" });
      },
    });

    const response = await fetch(`${baseUrl}/api/plan-preview`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBe(200);
    expect(mode).toBe("mock");
  });

  it("rate-limits plan previews and rejects non-loopback binding", async () => {
    let lastResponse: Response | undefined;
    for (let request = 0; request <= 60; request += 1) {
      lastResponse = await fetch(`${baseUrl}/api/plan-preview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      await lastResponse.arrayBuffer();
    }
    expect(lastResponse?.status).toBe(429);

    await expect(
      startApiServer({ host: "0.0.0.0", port: 0 }),
    ).rejects.toThrow(/loopback/);
  });

  it("requires an API token for production mode", async () => {
    await expect(
      startApiServer({ port: 0, production: true }),
    ).rejects.toThrow(/AURAGEN_API_TOKEN/);
    await expect(
      startApiServer({ port: 0, apiToken: "too-short" }),
    ).rejects.toThrow(/32 bytes/);
  });
});
