# Pika-Bot

**Developer:** Prince Malhotra ([@DEVLOPER-PRINCE](https://github.com/DEVLOPER-PRINCE))

A unified multi-platform, multi-instance chatbot framework and management system. Write once, deploy everywhere — run bots concurrently on Discord, Telegram, Facebook Messenger, and Facebook Page, all managed via a single web dashboard.

## Project Structure

This is an npm workspaces monorepo with three main packages:

- `packages/pika-bot` — Core bot engine + Express/Socket.IO management API (runs on port 3000)
- `packages/database` — Swappable database adapters (json, prisma-sqlite, mongodb, neondb)
- `packages/web` — React + Vite dashboard frontend (runs on port 5000)

## Running the App

The workflow `Start application` runs both the bot backend and the web frontend concurrently:

- Frontend (Vite): http://localhost:5000
- Backend API (Express): http://localhost:3000

## Key Environment Variables

Set in Replit Secrets/Env Vars:

| Variable | Description |
|---|---|
| `PORT` | Backend port (default: 3000) |
| `DATABASE_TYPE` | `json`, `mongodb`, `neondb`, or `prisma-sqlite` (default: `json`) |
| `BETTER_AUTH_SECRET` | Auth signing secret |
| `BETTER_AUTH_URL` | Backend base URL |
| `ENCRYPTION_KEY` | 64 hex char AES-256-GCM key for encrypting bot credentials |
| `VITE_URL` | Frontend URL (for CORS) |

Optional bot platform tokens are configured via the web dashboard after signing up.

## Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS, Socket.IO Client
- **Backend**: Express v5, Socket.IO, Better-Auth, Winston
- **Bot SDKs**: discord.js, telegraf, fca-cat-bot, Facebook Graph API
- **AI**: Groq SDK (optional, for `/ai` command)
- **Build**: TypeScript + tsc-alias, Vite

## User Preferences

- Use `json` database adapter by default (no external DB required)
- Keep the monorepo structure with npm workspaces
