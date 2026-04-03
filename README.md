# NRK Lite

A personal NRK news reader that aggregates RSS feeds from NRK.no into a clean, image-first interface with AI-generated article summaries.

## Features

- Pulls from 27 NRK RSS feeds — national (nyheter, sport, kultur, urix, sápmi, mat, and more) and all 12 regional feeds
- Deduplicates and sorts articles by publish date
- Breaking news ticker across the top
- On-demand AI summaries powered by Claude (Anthropic)
- Password-protected via JWT session cookie
- Infinite scroll

## Requirements

- [Bun](https://bun.sh) v1.2+
- An Anthropic API key

## Setup

```bash
bun install
```

Set environment variables:

```bash
export APP_PASSWORD=your_password
export ANTHROPIC_API_KEY=your_api_key
```

## Running

```bash
# Development (auto-restart on file changes)
bun run dev

# Production
bun run start
```

The server starts on [http://localhost:3001](http://localhost:3001).

## Tech stack

- **Runtime:** Bun
- **Server:** Hono
- **Frontend:** Alpine.js + Tailwind CSS
- **AI:** Anthropic Claude via `@anthropic-ai/sdk`
- **Validation:** Zod
