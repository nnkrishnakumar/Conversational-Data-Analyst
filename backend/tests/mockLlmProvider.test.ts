import { describe, expect, it } from "vitest";
import { MockLlmProvider } from "../src/services/llmProvider.js";
import { validateQueryPlan } from "../src/services/validator.js";

const questions = [
  "Show monthly onboarding applications by customer segment",
  "Which branches have the highest rejection rate?",
  "Compare retail and SME onboarding volumes",
  "Show the top five customers by transaction value"
];

describe("MockLlmProvider", () => {
  it.each(questions)("returns a valid plan for %s", async (question) => {
    const provider = new MockLlmProvider();
    const plan = validateQueryPlan(await provider.plan(question));
    expect(plan.dataset).toBeDefined();
    expect(plan.metrics.length).toBeGreaterThan(0);
  });

  it("rejects unsupported questions", async () => {
    const provider = new MockLlmProvider();
    await expect(provider.plan("What is the weather today?")).rejects.toThrow();
  });
});
