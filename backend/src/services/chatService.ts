import type { ChatSuccessResponse, QueryPlan } from "@cda/shared";
import { executeQuery } from "./executor.js";
import { buildQuery } from "./queryBuilder.js";
import { UnsupportedQueryError, type LlmProvider } from "./llmProvider.js";
import { validateQueryPlan } from "./validator.js";

export class ChatService {
  constructor(private readonly provider: LlmProvider) {}

  async ask(question: string): Promise<ChatSuccessResponse["data"]> {
    if (isCasualGreeting(question)) {
      throw new UnsupportedQueryError(
        "I'm doing well, thanks for asking! I'm here to help analyze onboarding applications, customers, and transactions. What would you like to know?"
      );
    }

    const rawPlan = await this.provider.plan(question);
    const plan = validateQueryPlan(rawPlan);
    const query = buildQuery(plan);
    const result = executeQuery(query);

    return {
      answer: createAnswer(plan, result.rows.length),
      visualization: plan.visualization,
      columns: result.columns,
      rows: result.rows,
      plan,
      sql: query.sql
    };
  }
}

function isCasualGreeting(question: string): boolean {
  const normalized = question
    .toLowerCase()
    .trim()
    .replace(/[!.,?]+$/gu, "")
    .replace(/\s+/gu, " ");

  return /^(hi|hello|hey|how are you|how are you doing|how's it going|good morning|good afternoon|good evening)$/u.test(
    normalized
  );
}

function createAnswer(plan: QueryPlan, rowCount: number): string {
  if (rowCount === 0) {
    return "No results matched your question. Try broadening the filters.";
  }
  if (plan.derived === "rejection_rate") {
    return `Calculated rejection rates for ${rowCount} branches from onboarding applications.`;
  }
  const noun =
    plan.dataset === "applications"
      ? "application groups"
      : plan.dataset === "transactions"
        ? "transaction groups"
        : "customer groups";
  return `Found ${rowCount} ${noun} matching your question.`;
}
