import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { jwt, sign } from "hono/jwt";
import { setCookie, deleteCookie } from "hono/cookie";
import { fetchFeed } from "./feed";

const JWT_SECRET = process.env.APP_PASSWORD ?? "changeme";
const COOKIE_NAME = "session";

const app = new Hono();

// Serve static files from public/
app.use("/*", serveStatic({ root: "./public" }));

// Health check
app.get("/api/health", (c) => c.json({ status: "ok" }));

// Login
app.post("/api/login", async (c) => {
  const { password } = await c.req.json<{ password: string }>();
  if (password !== process.env.APP_PASSWORD) {
    return c.json({ error: "Feil passord" }, 401);
  }
  const token = await sign({ sub: "user" }, JWT_SECRET, "HS256");
  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "Strict",
    path: "/",
  });
  return c.json({ ok: true });
});

// Logout
app.post("/api/logout", (c) => {
  deleteCookie(c, COOKIE_NAME, { path: "/" });
  return c.json({ ok: true });
});

// Protected routes
const api = new Hono();
api.use(
  "/*",
  jwt({ secret: JWT_SECRET, alg: "HS256", cookie: COOKIE_NAME })
);

api.get("/feed", async (c) => {
  try {
    const articles = await fetchFeed();
    return c.json({ articles });
  } catch {
    return c.json({ error: "Kunne ikke hente nyheter" }, 500);
  }
});

app.route("/api", api);

export default {
  port: 3001,
  fetch: app.fetch,
};
