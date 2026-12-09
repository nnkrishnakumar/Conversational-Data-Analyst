import { chatResponseSchema, type ChatErrorResponse, type ChatResponse } from "@cda/shared";

export async function sendQuestion(question: string): Promise<ChatResponse> {
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question })
    });
    const payload: unknown = await response.json();
    const parsed = chatResponseSchema.safeParse(payload);

    if (!parsed.success) {
      return {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "The server returned an unexpected response. Please try again."
        }
      };
    }
    return parsed.data;
  } catch {
    const error: ChatErrorResponse = {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Could not reach the analyst service. Check your connection and try again."
      }
    };
    return error;
  }
}
