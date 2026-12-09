import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { Request, Response, NextFunction } from "express";
import type { LlmProvider } from "./services/llmProvider.js";
import { createLlmProvider } from "./services/llmProvider.js";
import { createChatRouter } from "./routes/chatRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";
import type { ChatErrorResponse } from "@cda/shared";

export function createApp(provider: LlmProvider = createLlmProvider()) {
  const app = express();
  const frontendOrigin = process.env.FRONTEND_ORIGIN ?? "http://localhost:5173";

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: frontendOrigin }));
  app.use(express.json({ limit: "10kb" }));
  app.use(requestLogger);
  app.use(rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => {
      const body: ChatErrorResponse = {
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "Too many requests. Please wait before trying again."
        }
      };
      response.status(429).json(body);
    }
  }));

  app.get("/api/health", (_request, response) => {
    response.json({ success: true, status: "ok" });
  });
  app.use("/api", createChatRouter(provider));
  app.use((_request, _response, next) => {
    next(Object.assign(new Error("Not found"), { status: 404 }));
  });
  app.use(errorHandler);

  return app;
}

function requestLogger(request: Request, response: Response, next: NextFunction): void {
  const startedAt = Date.now();
  response.on("finish", () => {
    console.log(
      `${request.method} ${request.path} ${response.statusCode} ${Date.now() - startedAt}ms`
    );
  });
  next();
}
