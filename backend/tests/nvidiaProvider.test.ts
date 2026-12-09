import { afterEach, describe, expect, it, vi } from "vitest";
import { LlmProviderError, NvidiaLlmProvider } from "../src/services/llmProvider.js";
import { validateQueryPlan } from "../src/services/validator.js";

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
      temperature: number;
      chat_template_kwargs: { enable_thinking: boolean };
      messages: Array<{ role: string; content: string }>;
    };
    expect(body.model).toBe("nvidia/nemotron-3.5-super-vl-120b-a12b");
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.temperature).toBe(0);
    expect(body.chat_template_kwargs.enable_thinking).toBe(false);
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

  it("normalizes count fields and date dimensions to a requested month grain", async () => {
    const imperfectPlan = {
      dataset: "applications",
      metrics: [{ fn: "count", field: "applications", alias: "count_applications" }],
      dimensions: ["submitted_at", "customer_segment"],
      filters: [],
      visualization: "line"
    };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      id: "completion-test",
      object: "chat.completion",
      created: 1,
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      choices: [{
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: JSON.stringify(imperfectPlan) }
      }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));

    const provider = new NvidiaLlmProvider("test-key");
    const plan = validateQueryPlan(
      await provider.plan("Show monthly onboarding applications by customer segment")
    );
    expect(plan.metrics).toEqual([{ fn: "count", alias: "count" }]);
    expect(plan.dimensions).toEqual(["month", "segment"]);
    expect(plan.timeGrain).toBe("month");
  });

  it("normalizes a boolean derived flag for rejection-rate questions", async () => {
    const imperfectPlan = {
      dataset: "applications",
      metrics: [{ fn: "count", alias: "count" }],
      dimensions: ["branch"],
      filters: [],
      derived: true,
      orderBy: { field: "rejection_rate", direction: "desc" },
      limit: 10,
      visualization: "bar"
    };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      id: "completion-test",
      object: "chat.completion",
      created: 1,
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      choices: [{
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: JSON.stringify(imperfectPlan) }
      }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));

    const plan = validateQueryPlan(
      await new NvidiaLlmProvider("test-key").plan("Which branches have the highest rejection rate?")
    );
    expect(plan.derived).toBe("rejection_rate");
    expect(plan.orderBy?.field).toBe("rejection_rate");
  });

  it.each([
    {
      question: "Show monthly onboarding applications by customer segment",
      modelPlan: {
        dataset: "applications",
        metrics: [{ fn: "count", field: "applications", alias: "count_applications" }],
        dimensions: ["submitted_at", "customer_segment"],
        filters: [],
        visualization: "table"
      },
      expectedDataset: "applications",
      expectedVisualization: "line",
      expectedRows: ["month", "segment"]
    },
    {
      question: "Which branches have the highest rejection rate?",
      modelPlan: {
        dataset: "applications",
        metrics: [
          { fn: "count", alias: "count" },
          { fn: "rejection_rate", field: null, alias: "rejection_rate_amount" }
        ],
        dimensions: ["branch"],
        filters: [],
        derived: "rejection_rate",
        visualization: "table"
      },
      expectedDataset: "applications",
      expectedVisualization: "bar",
      expectedRows: ["branch"]
    },
    {
      question: "Compare retail and SME onboarding volumes",
      modelPlan: {
        dataset: "customers",
        metrics: [{ fn: "count", alias: "count" }],
        dimensions: [],
        filters: [],
        visualization: "text"
      },
      expectedDataset: "applications",
      expectedVisualization: "bar",
      expectedRows: ["segment"]
    },
    {
      question: "Show the top five customers by transaction value",
      modelPlan: {
        dataset: "transactions",
        metrics: [{ fn: "avg", field: "amount", alias: "avg_amount" }],
        dimensions: ["customer"],
        filters: [],
        visualization: "bar"
      },
      expectedDataset: "transactions",
      expectedVisualization: "table",
      expectedRows: ["customer"]
    }
  ])("aligns a known question with its supported query intent: $question", async ({
    question,
    modelPlan,
    expectedDataset,
    expectedVisualization,
    expectedRows
  }) => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({
      id: "completion-test",
      object: "chat.completion",
      created: 1,
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
      choices: [{
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: JSON.stringify(modelPlan) }
      }]
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    }));

    const plan = validateQueryPlan(await new NvidiaLlmProvider("test-key").plan(question));
    expect(plan.dataset).toBe(expectedDataset);
    expect(plan.visualization).toBe(expectedVisualization);
    expect(plan.dimensions).toEqual(expectedRows);
  });
});
