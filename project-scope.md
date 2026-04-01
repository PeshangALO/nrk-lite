# Project Scope – NRK Lite

## Problem
NRK news articles are often long and time-consuming to read.
Users want a quick overview, but generating summaries for every article is unnecessary and increases API cost.

## Solution
NRK Lite is a simple web app that shows a feed of NRK headlines.
Users can click an article to generate a short, neutral summary (1–2 sentences) on demand.
This reduces cost and keeps the experience fast and focused.

## Features
- Fetch latest news from nrk.no/toppsaker RSS feed on page reload
- Display clean, mobile-responsive feed with title and timestamp (no summaries by default)
- Generate summary only when user clicks an article
- Summaries are in Norwegian, 1–2 sentences, neutral tone
- Show loading state while summary is generated
- Show error state if summary generation fails
- Cache summaries in-memory to avoid repeated API calls (cache is cleared on server restart)
- Simple login (single shared password) to protect API usage
- Link to original NRK article

## Decisions & Constraints
- **Users**: Single user only
- **Deployment**: Local only (for now)
- **AI model**: Anthropic `claude-haiku-4-5` for cost efficiency
- **Summary language**: Norwegian

## Out of Scope (for now)
- Persistent summary cache (across server restarts)
- Rate limiting
- Multi-user support
- Remote deployment / hosting
