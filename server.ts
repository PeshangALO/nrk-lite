import { Hono } from "hono";
import { serveStatic } from "hono/bun";

const app = new Hono();

// Serve static files from public/
app.use("/*", serveStatic({ root: "./public" }));

// Health check
app.get("/api/health", (c) => c.json({ status: "ok" }));

export default {
  port: 3001,
  fetch: app.fetch,
};
