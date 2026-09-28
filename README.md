<div align="center">

  <h1>🤖 Pika-Bot</h1>

  <p><strong>Write once. Deploy everywhere.</strong></p>
  <p>
    A unified multi-platform, multi-instance chatbot framework for Discord, Telegram,
    Facebook Page, and Facebook Messenger — managed from a single web dashboard.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="Discord" />
    <img src="https://img.shields.io/badge/Telegram-26A5E4?style=for-the-badge&logo=telegram&logoColor=white" alt="Telegram" />
    <img src="https://img.shields.io/badge/Facebook_Page-0866FF?style=for-the-badge&logo=facebook&logoColor=white" alt="Facebook Page" />
    <img src="https://img.shields.io/badge/Facebook_Messenger-0084FF?style=for-the-badge&logo=messenger&logoColor=white" alt="Facebook Messenger" />
  </p>

  <p>
    <img src="https://img.shields.io/badge/TypeScript-5.9-blue?logo=typescript" alt="TypeScript 5.9" />
    <img src="https://img.shields.io/badge/Node.js-ESM-green?logo=node.js" alt="Node.js ESM" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react" alt="React 19" />
    <img src="https://img.shields.io/badge/License-ISC-lightgrey" alt="License ISC" />
  </p>

  <p>
    <strong>Developer:</strong> <a href="https://github.com/DEVLOPER-PRINCE">Prince Malhotra</a>
  </p>

  <p>
    <a href="https://github.com/DEVLOPER-PRINCE/DEV-PRINCE-E2EE">GitHub Repository</a>
  </p>

</div>

---

## 📋 Table of Contents

1. [About Pika-Bot](#about-pika-bot)
2. [Features](#features)
3. [Quick Start — 5 Minutes](#quick-start--5-minutes)
4. [Project Structure](#project-structure)
5. [Environment Variables](#environment-variables)
6. [Commands Reference](#commands-reference)
7. [Writing Your Own Commands](#writing-your-own-commands)
8. [Writing Event Handlers](#writing-event-handlers)
9. [Platform Support](#platform-support)
10. [Database Adapters](#database-adapters)
11. [Dashboard Guide](#dashboard-guide)
12. [Production Setup](#production-setup)
13. [Cloud Deployment](#cloud-deployment)
14. [Facebook Messenger — E2EE Notes](#facebook-messenger--e2ee-notes)
15. [npm Scripts](#npm-scripts)
16. [Developer](#developer)

---

## About Pika-Bot

**Pika-Bot** ek unified multi-platform chatbot framework hai jo aapko ek hi codebase se Discord, Telegram, Facebook Page, aur Facebook Messenger pe bots run karne deta hai.

### The Problem

Zyaadatar bot projects ek hi platform pe lock ho jaate hain. Discord *aur* Telegram pe deploy karne ke liye do alag codebases likhne padte hain. Pika-Bot dono problems ek saath solve karta hai:

- **Multi-platform** — ek command module Discord, Telegram, Facebook Page, aur Facebook Messenger pe natively run karta hai. Aapke handler code mein koi `if platform === 'discord'` branches nahi.
- **Multi-instance** — koi bhi number ke independent bot sessions ek saath run kar sakte hain, har ek ke apne credentials, prefix, command roster, aur admin list ke saath — sab kuch ek single web dashboard se control hota hai.

---

## ✨ Features

| Feature | Description |
|---|---|
| **Multi-platform** | Ek command module Discord, Telegram, Facebook Page, aur Facebook Messenger pe run karta hai |
| **Multi-instance** | Any number of independent bot sessions concurrently, har ek ke apne credentials |
| **Web Dashboard** | React 19 SPA — live logs monitor karo, commands toggle karo, bots start/stop/restart karo |
| **Conversation State** | Scoped `onReply` aur `onReact` flows — concurrent users kabhi ek dusre ke flow ko interfere nahi karte |
| **Interactive Buttons** | Discord pe `ActionRowBuilder`, Telegram pe inline keyboards, Messenger pe numbered text menu |
| **Admin Portal** | Independent admin dashboard — users ban karo, sessions halt karo, system admins manage karo |
| **Pluggable Database** | JSON (zero dependencies), SQLite via Prisma, MongoDB, aur Neon PostgreSQL — runtime pe switch karo |
| **Role-Based Access** | 5 role levels: `ANYONE`, `THREAD_ADMIN`, `BOT_ADMIN`, `PREMIUM`, `SYSTEM_ADMIN` |
| **Cooldown & Ban System** | Per-user cooldown aur per-user/per-thread bans middleware pipeline se enforce hote hain |
| **AutoConvo** | Automatic conversation mode — war mode, sorry pe messages unsend, aur bahut kuch |
| **Prefix Override** | Bot Admin apne sessions ke liye custom prefix command overrides set kar sakte hain |
| **Economy API** | Built-in currencies context (`getMoney`, `increaseMoney`, `decreaseMoney`) |
| **AI Agent** | Groq-powered ReAct agent — `/ai` command se chat se directly use karo |
| **Live Log Streaming** | Socket.IO se dashboard pe real-time bot console output |
| **LRU Cache** | 2,000-entry LRU cache — permission checks, cooldown lookups memory se serve hote hain |
| **Command Toggle** | Dashboard se individual commands enable/disable karo per bot session |

---

## ⚡ Quick Start — 5 Minutes

### Prerequisites

- Node.js 20+
- npm 10+

### 1. Clone and Install

```bash
git clone https://github.com/DEVLOPER-PRINCE/DEV-PRINCE-E2EE.git
cd DEV-PRINCE-E2EE
npm install
npm run build:db
```

### 2. Environment Variables Set Karo

```bash
cd packages/pika-bot
cp .env.example .env
```

`.env` file mein ye minimum fields required hain:

```env
PORT=3000
DATABASE_TYPE=json

# Generate karo: openssl rand -base64 32
BETTER_AUTH_SECRET=your_secret_here
BETTER_AUTH_URL=http://localhost:3000
VITE_URL=http://localhost:5000

# Generate karo: openssl rand -hex 32
ENCRYPTION_KEY=your_64_hex_char_key_here
```

> **Secure keys generate karne ke liye:**
> - Windows: [hexhero.com/tools/random-key-generator](https://www.hexhero.com/tools/random-key-generator)
> - macOS/Linux: `openssl rand -base64 32` aur `openssl rand -hex 32`

### 3. Admin Account Create Karo

```bash
npm run seed:admin
```

Ye account user portal (`/login`) aur admin portal (`/admin`) dono ke liye kaam karta hai.

### 4. Bot Engine aur Dashboard Start Karo

```bash
npm run dev:all
```

- **Dashboard:** http://localhost:5000
- **API:** http://localhost:3000

### 5. Pehla Bot Add Karo

1. http://localhost:5000 pe jaao aur sign in karo.
2. **Create New Bot** click karo.
3. Platform select karo aur apne credentials paste karo.
4. **Verify** click karo — Pika-Bot credentials ko live platform API se validate karta hai.
5. **Create** click karo. Bot automatically start ho jaata hai.

---

## 📁 Project Structure

```
DEV-PRINCE-E2EE/
├── packages/
│   ├── pika-bot/              — Bot engine + Express REST API + Socket.IO
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── commands/  — Command modules (ek file = ek command)
│   │   │   │   └── events/    — Event handler modules
│   │   │   ├── engine/        — Platform adapters, middleware pipeline
│   │   │   └── server/        — Dashboard API, better-auth, FB Page webhook
│   │   └── scripts/           — Admin seed, password reset, etc.
│   ├── database/              — Database adapters (DATABASE_TYPE se select hota hai)
│   │   └── adapters/
│   │       ├── json/          — Flat JSON file; zero dependencies (default)
│   │       ├── prisma-sqlite/ — Prisma v7 + better-sqlite3
│   │       ├── mongodb/       — MongoDB driver adapter
│   │       └── neondb/        — Neon PostgreSQL
│   └── web/                   — Vite + React 19 management dashboard
├── docs/                      — Deep-dive architecture docs
└── package.json               — npm workspace root
```

### Message Flow

```
Platform Transport  →  Middleware Chain         →  Controller Dispatch
  (Discord /            enforceNotBanned            onCommand / onReply /
   Telegram /           enforcePermission            onReact / onEvent /
   Messenger /          enforceCooldown              button.onClick
   Facebook Page)       chatPassthrough
```

---

## 🔧 Environment Variables

### Required

| Variable | Description | Example |
|---|---|---|
| `PORT` | Backend server port | `3000` |
| `DATABASE_TYPE` | Database adapter | `json` / `mongodb` / `neondb` / `prisma-sqlite` |
| `BETTER_AUTH_SECRET` | Auth signing secret (base64 32 bytes) | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | Backend base URL | `http://localhost:3000` |
| `ENCRYPTION_KEY` | AES-256-GCM key (64 hex chars) | `openssl rand -hex 32` |

### Optional — Bot Platforms

| Variable | Description |
|---|---|
| `VITE_URL` | Frontend URL (CORS ke liye) — **production mein remove karo** |
| `TELEGRAM_WEBHOOK_DOMAIN` | Telegram webhook mode (production recommended) |
| `GROQ_API_KEY` | Groq API key — `/ai` command ke liye required |

### Optional — Email Verification

| Variable | Description |
|---|---|
| `GMAIL_USER` | Gmail address for sending verification emails |
| `GOOGLE_APP_PASSWORD` | Gmail app password (16 characters) |
| `VITE_EMAIL_SERVICES_ENABLE` | `true` se sign-up verification enable hoti hai |

### Optional — Database-Specific

| Variable | Adapter |
|---|---|
| `NEON_DATABASE_URL` | `neondb` |
| `MONGODB_URI` | `mongodb` |
| `MONGO_PASSWORD` | `mongodb` |
| `MONGO_DATABASE_NAME` | `mongodb` |

---

## 📜 Commands Reference

Ye sab commands `packages/pika-bot/src/app/commands/` folder mein hain.

### General Commands

| Command | Usage | Description | Role Required |
|---|---|---|---|
| `ping` | `ping` | Bot latency check karo — refresh button ke saath | ANYONE |
| `help` | `help [command]` | Sab commands list karo ya ek ka detail dekho | ANYONE |
| `ai` | `ai [message]` | Groq-powered AI se baat karo (ReAct agent) | ANYONE |
| `gem` | `gem [text]` | Google Gemini AI se response lo | ANYONE |
| `iqc` | `iqc [@user]` | Khud ka ya kisi aur ka IQ score dekho | ANYONE |

### Media & Download Commands

| Command | Usage | Description | Role Required |
|---|---|---|---|
| `smeme` | `smeme [text]` | Meme image generate karo | ANYONE |
| `img2prompt` | `img2prompt` (image reply) | Image se AI prompt generate karo | ANYONE |
| `cosplay` | `cosplay [character]` | AI se character cosplay karo | ANYONE |
| `deepgen` | `deepgen [prompt]` | Deep AI image generation | ANYONE |
| `labsgen` | `labsgen [prompt]` | Labs-style AI image generate karo | ANYONE |
| `magicstudio` | `magicstudio [prompt]` | Magic Studio se image banao | ANYONE |
| `emojimix` | `emojimix [emoji1] [emoji2]` | Do emojis mix karke ek naya banao | ANYONE |
| `whatanime` | `whatanime` (image reply) | Image se anime identify karo | ANYONE |
| `quotly` | `quotly` (message reply) | Message se quote image banao | ANYONE |

### Group Management Commands

| Command | Usage | Description | Role Required |
|---|---|---|---|
| `warn` | `warn [@user] [reason]` | User ko warn karo (3 warns = kick) | THREAD_ADMIN |
| `rules` | `rules [set/show] [text]` | Group rules set ya show karo | THREAD_ADMIN |
| `badwords` | `badwords [add/remove/list] [word]` | Banned words manage karo | THREAD_ADMIN |
| `antichangeinfo` | `antichangeinfo [on/off]` | Group info change hone pe revert karo | THREAD_ADMIN |
| `onlyadminbox` | `onlyadminbox [on/off]` | Sirf admins message kar sake | THREAD_ADMIN |
| `ignoreonlyad` | `ignoreonlyad [on/off]` | Kuch users ko onlyadminbox se exempt karo | THREAD_ADMIN |
| `ignoreonlyadminbox` | `ignoreonlyadminbox [on/off]` | Thread ke liye onlyadminbox ignore karo | THREAD_ADMIN |

### Bot Admin Commands

| Command | Usage | Description | Role Required |
|---|---|---|---|
| `eval` | `eval [code]` | JavaScript code execute karo (dangerous!) | BOT_ADMIN |
| `prefixcommand` | `prefixcommand [command] [on/off]` | Commands ke liye prefix requirement override karo | BOT_ADMIN |

### AutoConvo System

AutoConvo ek automatic conversation system hai jo bot ko automatically respond karne deta hai.

| Event | Behavior |
|---|---|
| **War mode** | Jab koi bot ko target kare, bot war start kar deta hai |
| **Sorry** | Koi "sorry" bole to bot apne sab messages unsend karta hai aur war band karta hai |
| **Targeted mention** | Bot sirf tab respond karta hai jab use directly mention kiya jaaye |

---

## ✍️ Writing Your Own Commands

Ek naya command banana bahut simple hai. `packages/pika-bot/src/app/commands/` mein naya file banao:

```typescript
// packages/pika-bot/src/app/commands/hello.ts
import type { AppCtx } from '@/engine/models/ctx.model.js';
import { MessageStyle } from '@/engine/adapters/models/enums/message-style.enum.js';
import { CommandPermission } from '@/engine/adapters/models/enums/permission.enum.js';

// Command metadata
export const config = {
  name: 'hello',
  description: 'Sab ko greet karo!',
  usage: 'hello [name]',
  permission: CommandPermission.ANYONE,
  hasPrefix: true,       // true = prefix required (e.g. /hello)
  cooldown: 5,           // seconds mein cooldown
};

// Main command handler
export const onCommand = async ({ chat, event, args }: AppCtx) => {
  const name = args[0] ?? 'World';
  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: `**Hello, ${name}!** 👋\nPika-Bot ki taraf se greetings!`,
  });
};
```

### Command Options

| Option | Type | Description |
|---|---|---|
| `name` | string | Command ka naam (trigger word) |
| `description` | string | `/help` mein dikhne wala description |
| `usage` | string | Usage example |
| `permission` | `CommandPermission` | Minimum role required |
| `hasPrefix` | boolean | `true` = prefix required, `false` = koi bhi word trigger kar sakta hai |
| `cooldown` | number | Seconds mein cooldown duration |
| `isHidden` | boolean | `true` = `/help` list mein nahi dikhega |

### Conversation State (onReply)

```typescript
export const onReply = {
  awaiting_answer: async ({ chat, event, state, session }: AppCtx) => {
    const answer = event.body?.trim();
    await state.remove({ id: session.id });
    await chat.replyMessage({ message: `Aapne jawab diya: ${answer}` });
  },
};

export const onCommand = async ({ chat, state, event }: AppCtx) => {
  const id = state.generateID({ id: event.messageID ?? '' });
  await state.create({ id, state: 'awaiting_answer', context: {} });
  await chat.replyMessage({ message: 'Koi bhi number type karo:' });
};
```

### Interactive Buttons

```typescript
import { ButtonStyle } from '@/engine/adapters/models/enums/button-style.enum.js';

const BUTTON_ID = { yes: 'yes', no: 'no' } as const;

export const button = {
  [BUTTON_ID.yes]: {
    label: '✅ Haan',
    style: ButtonStyle.SUCCESS,
    onClick: async ({ chat, event }: AppCtx) => {
      await chat.editMessage({
        message_id_to_edit: event['messageID'] as string,
        message: '✅ Confirm ho gaya!',
        button: [],
      });
    },
  },
  [BUTTON_ID.no]: {
    label: '❌ Nahi',
    style: ButtonStyle.DANGER,
    onClick: async ({ chat, event }: AppCtx) => {
      await chat.editMessage({
        message_id_to_edit: event['messageID'] as string,
        message: '❌ Cancel ho gaya.',
        button: [],
      });
    },
  },
};

export const onCommand = async ({ chat, button: btn }: AppCtx) => {
  const yesId = btn.generateID({ id: BUTTON_ID.yes });
  const noId  = btn.generateID({ id: BUTTON_ID.no });
  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '**Confirm karna chahte hain?**',
    button: [yesId, noId],
  });
};
```

### Role Levels

| Role | Description |
|---|---|
| `ANYONE` | Koi bhi user command use kar sakta hai |
| `THREAD_ADMIN` | Sirf group/thread admins |
| `BOT_ADMIN` | Sirf bot ke registered admins |
| `PREMIUM` | Premium users |
| `SYSTEM_ADMIN` | Sirf system-level admins |

---

## 📅 Writing Event Handlers

Events `packages/pika-bot/src/app/events/` mein hote hain:

```typescript
// packages/pika-bot/src/app/events/greet.ts
import type { AppCtx } from '@/engine/models/ctx.model.js';

export const config = {
  name: 'greet',
  description: 'Naye members ko greet karta hai',
};

// New member join hone pe trigger
export const onEvent = async ({ chat, event }: AppCtx) => {
  if (event.type !== 'member_join') return;
  await chat.replyMessage({
    message: `🎉 Welcome! Pika-Bot group mein aapka swagat karta hai!`,
  });
};

// Har message pe trigger (optional)
export const onChat = async ({ chat, event }: AppCtx) => {
  // Har incoming message yahan aata hai
};
```

---

## 🌐 Platform Support

### Ek API Surface — Char Platforms

| Native SDK | Unified Pika-Bot |
|---|---|
| `await interaction.editReply("Hello!")` (Discord) | |
| `await ctx.reply("Hello!")` (Telegram) | `await chat.replyMessage({ message: "Hello!" })` |
| `api.sendMessage({ body: "Hello!" }, threadID, cb)` (Messenger) | |
| `await axios.post(graphUrl, { ... })` (Facebook Page) | |

### Platform Configuration

| Platform | Credentials Needed |
|---|---|
| **Discord** | Bot Token (discord.com/developers) |
| **Telegram** | Bot Token (@BotFather se) |
| **Facebook Messenger** | Facebook account cookies (E2EE session) |
| **Facebook Page** | Page Access Token + Verify Token + App Secret |

---

## 🗄️ Database Adapters

`DATABASE_TYPE` environment variable se adapter select hota hai:

| Adapter | `DATABASE_TYPE` | Description |
|---|---|---|
| **JSON** | `json` | Single flat file — koi external DB nahi (default, development ke liye best) |
| **SQLite** | `prisma-sqlite` | Prisma v7 + better-sqlite3 — local production ke liye |
| **MongoDB** | `mongodb` | MongoDB Atlas M0 free tier se kaam karta hai |
| **NeonDB** | `neondb` | Serverless PostgreSQL — production ke liye recommended |

### Adapter Switch Kaise Karein

Bas `.env` mein `DATABASE_TYPE` change karo aur restart karo:

```env
# Development
DATABASE_TYPE=json

# Production (recommended)
DATABASE_TYPE=neondb
NEON_DATABASE_URL=postgres://...
```

**12 bidirectional migration scripts** hain jo har adapter pair ke beech data move karte hain.

---

## 🖥️ Dashboard Guide

### User Portal (`/login`)

Dashboard pe sign in karke aap apne bots manage kar sakte hain:

**Bot Cards:**
- ▶ Start / ⏹ Stop / 🔄 Restart buttons
- Platform badge (Discord, Telegram, etc.)
- Live status indicator

**Bot Detail Tabs:**

| Tab | Feature |
|---|---|
| **Console** | Real-time bot logs (Socket.IO se stream hote hain) |
| **Commands** | Per-command toggle switches — enable/disable without restart |
| **Events** | Event handlers on/off toggle |
| **Settings** | Bot name, prefix, credentials update karo |

**Create New Bot — 3 Steps:**
1. **Identity** — Bot ka naam aur description
2. **Platform & Credentials** — Platform choose karo, credentials paste karo, Verify click karo
3. **Review** — Confirm karke Create karo

### Admin Portal (`/admin`)

Separate admin dashboard:
- Sab users dekhna aur manage karna
- Kisi bhi user ke bot sessions dekhna
- Users ban/unban karna
- System admins manage karna

---

## 🚀 Production Setup

> **⚠️ IMPORTANT:** Production mein `VITE_URL` bilkul remove karo! Isse better-auth mein "trusted origin" errors aate hain.

### Option A — NeonDB (Recommended)

```env
DATABASE_TYPE=neondb
NEON_DATABASE_URL=postgres://username:password@ep-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
BETTER_AUTH_SECRET=your_production_secret
BETTER_AUTH_URL=https://your-domain.com
ENCRYPTION_KEY=your_64_hex_char_key_here
LOG_LEVEL=warn
```

### Option B — MongoDB

```env
DATABASE_TYPE=mongodb
MONGODB_URI=<set in Render Environment>
MONGO_PASSWORD=<set in Render Environment>
MONGO_DATABASE_NAME=pikabot
```

### Email Verification (Gmail SMTP)

```env
GMAIL_USER=your-gmail@gmail.com
GOOGLE_APP_PASSWORD=xxxx xxxx xxxx xxxx
VITE_EMAIL_SERVICES_ENABLE=true
```

**Google App Password kaise banayein:**
1. 2-Step Verification enable karo: [myaccount.google.com/security](https://myaccount.google.com/security)
2. [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords) pe jaao
3. "Pika-Bot" naam se create karo
4. 16-character password copy karo

### AI Agent (Groq)

```env
GROQ_API_KEY=gsk_xxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

[console.groq.com](https://console.groq.com) pe free tier available hai — koi credit card nahi chahiye.

### Build & Start

```bash
# Admin account create karo
npm run seed:admin

# Build karo
npm install && npm run build:all

# Start karo
npm start
```

---

## ☁️ Cloud Deployment

| | Command |
|---|---|
| **Build** | `npm install && npm run build:all` |
| **Start** | `npm start` |

### Render

1. [render.com](https://render.com) pe **New → Web Service** click karo
2. GitHub se apna repo connect karo
3. Fill in:
   - **Build Command:** `npm install && npm run build:all`
   - **Start Command:** `npm start`
4. Environment variables add karo (upar table dekho)
5. `BETTER_AUTH_URL` = `TELEGRAM_WEBHOOK_DOMAIN` = apna assigned `onrender.com` URL

### Railway

1. [railway.app](https://railway.app) → **New Project → Deploy from GitHub repo**
2. Environment variables add karo
3. Settings mein:
   - **Build Command:** `npm install && npm run build:all`
   - **Start Command:** `npm start`

### Replit

1. Replit pe import ya clone karo
2. Secrets mein sab env vars set karo
3. Workflow: `npm install && npm run build:db && npm run dev:all`

---

## 📱 Facebook Messenger — E2EE Notes

Facebook Messenger E2EE (end-to-end encryption) use karta hai jis wajah se:

- Standard fca-cat-bot session **sirf pehla message receive karta hai** — ye ek known limitation hai
- Hum `freshSessionPerMessage` mode use karte hain jisme har message ke liye naya session create hota hai
- Credentials ke roop mein Facebook account cookies chahiye (bot tokens nahi)

> ⚠️ Facebook Messenger automation against Facebook's Terms of Service hai. Personal/educational use ke liye hi use karo.

---

## 📦 npm Scripts

Root se run karo:

| Script | Description |
|---|---|
| `npm run dev:all` | Bot backend + Web frontend dono start karo (development) |
| `npm run build:all` | Sab packages build karo (production ke liye) |
| `npm run build:db` | Sirf database package build karo |
| `npm run seed:admin` | Admin account create karo |
| `npm start` | Production server start karo |
| `npm test` | Tests run karo |

`packages/pika-bot` ke andar se run karo:

| Script | Description |
|---|---|
| `npm run dev` | Bot engine sirf (tsx watch mode) |
| `npm run build` | Bot engine build karo |
| `npm run seed:admin` | Admin seed karo |
| `npm run reset:password` | Admin password reset karo |

`packages/web` ke andar se run karo:

| Script | Description |
|---|---|
| `npm run dev` | Web dashboard dev server (port 5000) |
| `npm run build` | Dashboard production build |

---

## 👨‍💻 Developer

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/DEVLOPER-PRINCE">
        <img src="https://github.com/DEVLOPER-PRINCE.png" width="100" height="100" style="border-radius:50%" alt="Prince Malhotra" /><br />
        <strong>Prince Malhotra</strong>
      </a>
      <br />
      <em>Developer & Maintainer</em>
      <br />
      <a href="https://github.com/DEVLOPER-PRINCE">@DEVLOPER-PRINCE</a>
    </td>
  </tr>
</table>

---

<div align="center">

**[https://github.com/DEVLOPER-PRINCE/DEV-PRINCE-E2EE](https://github.com/DEVLOPER-PRINCE/DEV-PRINCE-E2EE)**

ISC License · Made with ❤️ by Prince Malhotra

</div>
