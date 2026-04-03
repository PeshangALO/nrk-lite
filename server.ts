import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { jwt, sign } from "hono/jwt";
import { setCookie, deleteCookie } from "hono/cookie";
import { buildHomepage } from "./homepage";
import { summarise } from "./summary";
import { z } from "zod";

const SummaryRequestSchema = z.object({
  title: z.string(),
  url: z.string().url(),
});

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

api.get("/homepage", async (c) => {
  try {
    const viewModel = await buildHomepage();
    return c.json(viewModel);
  } catch {
    return c.json({ error: "Kunne ikke bygge forsiden" }, 500);
  }
});

api.post("/summary", async (c) => {
  const parsed = SummaryRequestSchema.safeParse(await c.req.json());
  if (!parsed.success) return c.json({ error: "Ugyldig forespørsel" }, 400);

  try {
    const summary = await summarise(parsed.data.title, parsed.data.url);
    return c.json({ summary });
  } catch {
    return c.json({ error: "Kunne ikke generere sammendrag" }, 500);
  }
});

app.route("/api", api);

export default {
  port: 3001,
  fetch: app.fetch,
};
