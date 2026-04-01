# Implementation Plan – NRK Lite

## Phase 1 – Project Setup ✅
- [x] 1.1 Init Bun project (`bun init`)
- [x] 1.2 Install dependencies: `hono`, `@anthropic-ai/sdk`, `zod`
- [x] 1.3 Create `.env` file with `ANTHROPIC_API_KEY` and `APP_PASSWORD`
- [x] 1.4 Add `.env` to `.gitignore`
- [x] 1.5 Create basic `server.ts` entry point with a health-check route (`GET /api/health`)

## Phase 2 – RSS Feed ✅
- [x] 2.1 Write a `fetchFeed()` function that fetches `https://www.nrk.no/toppsaker.rss`
- [x] 2.2 Parse the XML response and extract: title, link, pubDate per item
- [x] 2.3 Validate the parsed shape with Zod
- [x] 2.4 Add `GET /api/feed` route that returns articles as JSON
- [x] 2.5 Add server-side RSS cache (max 1 fetch per minute)

## Phase 3 – Authentication ✅
- [x] 3.1 Add `POST /api/login` route that checks password against `APP_PASSWORD` env var
- [x] 3.2 Set a signed JWT session cookie on success
- [x] 3.3 Add auth middleware that protects `/api/feed` and `/api/summary`
- [x] 3.4 Add `POST /api/logout` route that clears the session cookie

## Phase 4 – Summary Generation ✅
- [x] 4.1 Write a `summarise(title, url)` function that calls Anthropic `claude-haiku-4-5`
- [x] 4.2 Prompt: ask for a 1–2 sentence neutral Norwegian summary of the article
- [x] 4.3 Add `POST /api/summary` route that accepts `{ url, title }`, returns `{ summary }`
- [x] 4.4 Add in-memory cache: skip Anthropic call if summary for URL already exists
- [x] 4.5 Return a clear error message if the Anthropic call fails

## Phase 5 – Frontend ✅
- [x] 5.1 Create `public/index.html` served by Hono's static file middleware
- [x] 5.2 Build login screen (password field + submit button) using Alpine.js
- [x] 5.3 On login success, show the news feed (fetch `/api/feed`)
- [x] 5.4 Render each article as a card: title + timestamp + "Les mer" link
- [x] 5.5 On article click, call `/api/summary` and display result below the title
- [x] 5.6 Show spinner while summary is loading
- [x] 5.7 Show inline error message if summary fails
- [x] 5.8 Style with Tailwind CSS (CDN) — mobile-first, clean and minimal

## Phase 6 – Polish & Verification
- [ ] 6.1 Test full flow locally: login → feed → summary → error state
- [ ] 6.2 Verify RSS cache works (no duplicate fetches within 1 minute)
- [ ] 6.3 Verify summary cache works (no duplicate Anthropic calls for same article)
- [ ] 6.4 Check mobile layout on a narrow viewport
- [ ] 6.5 Review `.env` handling — make sure no secrets are logged or exposed
