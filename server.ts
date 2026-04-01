import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { fetchFeed } from "./feed";

const app = new Hono();

// Serve static files from public/
app.use("/*", serveStatic({ root: "./public" }));

// Health check
app.get("/api/health", (c) => c.json({ status: "ok" }));

// RSS feed
app.get("/api/feed", async (c) => {
  try {
    const articles = await fetchFeed();
    return c.json({ articles });
  } catch (err) {
    return c.json({ error: "Kunne ikke hente nyheter" }, 500);
  }
});

export default {
  port: 3001,
  fetch: app.fetch,
};
