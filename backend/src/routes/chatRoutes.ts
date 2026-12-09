import { Router } from "express";
import { createChatController } from "../controllers/chatController.js";
import { ChatService } from "../services/chatService.js";
import type { LlmProvider } from "../services/llmProvider.js";

export function createChatRouter(provider: LlmProvider): Router {
  const router = Router();
  router.post("/chat", createChatController(new ChatService(provider)));
  return router;
}
