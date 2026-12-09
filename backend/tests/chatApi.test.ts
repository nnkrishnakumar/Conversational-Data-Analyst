import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  LlmProviderError,
  UnsupportedQueryError,
  type LlmProvider
} from "../src/services/llmProvider.js";
import { createApp } from "../src/app.js";

const previousDatabasePath = process.env.DATABASE_PATH;
const testDirectory = mkdtempSync(join(tmpdir(), "cda-api-test-"));
const databasePath = join(testDirectory, "test.sqlite");
const provider: LlmProvider = {
  async plan() {
    return {
      dataset: "applications",
      metrics: [{ fn: "count", alias: "count" }],
      dimensions: ["segment"],
      filters: [],
      visualization: "table"
    };
  }
};

describe("POST /api/chat", () => {
  beforeAll(() => {
    process.env.DATABASE_PATH = databasePath;
    const db = new Database(databasePath);
    db.exec(readFileSync(new URL("../src/db/schema.sql", import.meta.url), "utf8"));
    db.prepare("INSERT INTO branches (id, name, city, region) VALUES (?, ?, ?, ?)").run(
      "branch-test", "Test Branch", "Singapore", "Central"
    );
    db.prepare(
      "INSERT INTO customers (id, name, segment, branch_id, created_at) VALUES (?, ?, ?, ?, ?)"
    ).run("customer-test", "Test Customer", "Retail", "branch-test", "2025-01-01T00:00:00.000Z");
    db.prepare(
      "INSERT INTO onboarding_applications (id, customer_id, branch_id, segment, status, submitted_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(
      "application-test", "customer-test", "branch-test", "Retail", "approved", "2025-01-01T00:00:00.000Z"
    );
    db.close();
  });

  afterAll(() => {
    if (previousDatabasePath === undefined) {
      delete process.env.DATABASE_PATH;
    } else {
      process.env.DATABASE_PATH = previousDatabasePath;
    }
    rmSync(testDirectory, { recursive: true, force: true });
  });

  it("returns structured query results", async () => {
    const response = await request(createApp(provider))
      .post("/api/chat")
      .send({ question: "Count applications by segment" });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.columns).toEqual(["segment", "count"]);
    expect(response.body.data.rows).toEqual([{ segment: "Retail", count: 1 }]);
  });

  it("rejects blank questions", async () => {
    const response = await request(createApp(provider))
      .post("/api/chat")
      .send({ question: "  " });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: "INVALID_QUESTION",
        message: "Enter a question up to 500 characters."
      }
    });
  });

  it("explains unsupported questions without returning a server error", async () => {
    const unsupportedProvider: LlmProvider = {
      async plan() {
        throw new UnsupportedQueryError();
      }
    };
    const response = await request(createApp(unsupportedProvider))
      .post("/api/chat")
      .send({ question: "hi" });

    expect(response.status).toBe(422);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe("UNSUPPORTED_QUERY");
  });

  it("replies politely to a greeting without calling the planner", async () => {
    const plan = vi.fn(async () => {
      throw new Error("Planner should not be called for a greeting.");
    });
    const response = await request(createApp({ plan }))
      .post("/api/chat")
      .send({ question: "How are you?" });

    expect(response.status).toBe(422);
    expect(response.body.error).toEqual({
      code: "UNSUPPORTED_QUERY",
      message: "I'm doing well, thanks for asking! I'm here to help analyze onboarding applications, customers, and transactions. What would you like to know?"
    });
    expect(plan).not.toHaveBeenCalled();
  });

  it("returns a friendly retry message when the LLM provider fails", async () => {
    const failingProvider: LlmProvider = {
      async plan() {
        throw new LlmProviderError("Provider detail should not be exposed.");
      }
    };
    const response = await request(createApp(failingProvider))
      .post("/api/chat")
      .send({ question: "Show customer count" });

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "The AI planner could not complete that request. Please retry or rephrase your question."
      }
    });
  });

  it("reports the health status", async () => {
    const response = await request(createApp(provider)).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });
});
