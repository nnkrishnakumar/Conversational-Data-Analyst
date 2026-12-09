import type { ErrorRequestHandler } from "express";
import type { ApiErrorCode, ChatErrorResponse } from "@cda/shared";
import { ApiRequestError } from "../controllers/chatController.js";
import { LlmProviderError, UnsupportedQueryError } from "../services/llmProvider.js";
import { PlanValidationError } from "../services/validator.js";

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  let code: ApiErrorCode = "INTERNAL_ERROR";
  let message = "Something went wrong while processing your question.";
  let status = 500;

  if (error instanceof ApiRequestError) {
    code = error.code;
    message = error.message;
    status = 400;
  } else if (error instanceof PlanValidationError) {
    code = "VALIDATION_ERROR";
    message = "The request could not be validated. Please try rephrasing your question.";
    status = 400;
  } else if (error instanceof UnsupportedQueryError) {
    code = "UNSUPPORTED_QUERY";
    message = error.message;
    status = 422;
  } else if (error instanceof LlmProviderError) {
    code = "INTERNAL_ERROR";
    message = "The AI planner could not complete that request. Please retry or rephrase your question.";
    status = 503;
  } else if (isJsonSyntaxError(error)) {
    code = "VALIDATION_ERROR";
    message = "The request body must be valid JSON.";
    status = 400;
  } else if (isNotFoundError(error)) {
    code = "INTERNAL_ERROR";
    message = "The requested endpoint was not found.";
    status = 404;
  }

  if (error instanceof Error) {
    console.error(`[api] ${error.name}: ${error.message}`);
  } else {
    console.error("[api] An unknown error occurred.");
  }

  const body: ChatErrorResponse = {
    success: false,
    error: { code, message }
  };
  response.status(status).json(body);
};

function isJsonSyntaxError(error: unknown): error is SyntaxError {
  return error instanceof SyntaxError && "body" in error;
}

function isNotFoundError(error: unknown): boolean {
  return error instanceof Error && "status" in error && error.status === 404;
}
