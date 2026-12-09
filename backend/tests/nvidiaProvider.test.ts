import { afterEach, describe, expect, it, vi } from "vitest";
import { LlmProviderError, NvidiaLlmProvider } from "../src/services/llmProvider.js";

const queryPlan = {
  dataset: "applications",
  metrics: [{ fn: "count", alias: "count" }],
  dimensions: ["segment"],
  filters: [],
  visualization: "bar"
};

describe("NvidiaLlmProvider", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requests a structured plan from the configured NVIDIA model", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({
      id: "completion-test",
      object: "chat.completion",
      created: 1,
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      choices: [{
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: JSON.stringify(queryPlan) }
      }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new NvidiaLlmProvider("test-key");

    await expect(provider.plan("Compare onboarding applications by segment")).resolves.toEqual(queryPlan);

    const request = fetchMock.mock.calls[0]?.[1];
    expect(request).toBeDefined();
    const body = JSON.parse(String(request?.body)) as {
      model: string;
      response_format: { type: string };
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe("nvidia/nemotron-3.5-super-vl-120b-a12b");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages.at(-1)).toEqual({
      role: "user",
      content: "Compare onboarding applications by segment"
    });
  });

  it("rejects invalid model JSON", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      id: "completion-test",
      object: "chat.completion",
      created: 1,
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      choices: [{
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: "not a JSON plan" }
      }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));

    const provider = new NvidiaLlmProvider("test-key");
    await expect(provider.plan("Make a query plan")).rejects.toBeInstanceOf(LlmProviderError);
  });

  it("recognizes an unsupported question response", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      id: "completion-test",
      object: "chat.completion",
      created: 1,
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      choices: [{
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: "{\"unsupported\":true}" }
      }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));

    const provider = new NvidiaLlmProvider("test-key");
    await expect(provider.plan("hi")).rejects.toThrow(
      "I can answer questions about onboarding applications, customers, and transactions."
    );
  });

  it("parses JSON surrounded by model commentary", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      id: "completion-test",
      object: "chat.completion",
      created: 1,
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      choices: [{
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: `Plan:\n${JSON.stringify(queryPlan)}\nDone.` }
      }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));

    const provider = new NvidiaLlmProvider("test-key");
    await expect(provider.plan("Compare onboarding applications by segment")).resolves.toEqual(queryPlan);
  });
});
