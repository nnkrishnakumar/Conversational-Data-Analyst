import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LlmProvider } from "../src/services/llmProvider.js";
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

  it("reports the health status", async () => {
    const response = await request(createApp(provider)).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });
});
