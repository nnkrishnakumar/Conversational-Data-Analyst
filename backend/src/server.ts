import { resolve } from "node:path";
import dotenv from "dotenv";
import { createApp } from "./app.js";

dotenv.config({ path: resolve(process.cwd(), "../.env") });

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

createApp().listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
