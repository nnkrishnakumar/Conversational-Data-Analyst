import { z } from "zod";
import type { Request, Response } from "express";
import type { ChatResponse } from "@cda/shared";
import { ChatService } from "../services/chatService.js";

const chatRequestSchema = z.object({
  question: z.string().trim().min(1).max(500)
}).strict();

export class ApiRequestError extends Error {
  readonly code = "INVALID_QUESTION" as const;

  constructor(message: string) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export function createChatController(service: ChatService) {
  return async (request: Request, response: Response<ChatResponse>): Promise<void> => {
    const parsed = chatRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      const questionIssue = parsed.error.issues.some((issue) => issue.path[0] === "question");
      const message = questionIssue
        ? "Enter a question up to 500 characters."
        : "The request must contain only a question.";
      throw new ApiRequestError(message);
    }

    const data = await service.ask(parsed.data.question);
    response.json({ success: true, data });
  };
}
