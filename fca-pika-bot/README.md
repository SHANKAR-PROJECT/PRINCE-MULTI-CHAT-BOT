# fca-pika-bot

<div align="center">

```
╔══════════════════════════════════════════════════════════════╗
║          ⚡  FCA-PIKA-BOT  ⚡                               ║
║     Facebook Chat API — Advanced Edition                     ║
║                                                              ║
║  DEVELOPER         Prince Malhotra                          ║
║  GitHub            github.com/DEVLOPER-PRINCE               ║
║                                                              ║
║  ✦ Multi-platform  ✦ E2EE  ✦ MQTT  ✦ Webhooks  ✦           ║
╚══════════════════════════════════════════════════════════════╝
```

**The most powerful & advanced Facebook Chat API for Node.js**

[![npm version](https://img.shields.io/npm/v/fca-pika-bot?color=ff69b4&style=for-the-badge)](https://www.npmjs.com/package/fca-pika-bot)
[![license](https://img.shields.io/npm/l/fca-pika-bot?color=blueviolet&style=for-the-badge)](LICENSE)
[![node](https://img.shields.io/node/v/fca-pika-bot?color=cyan&style=for-the-badge)](https://nodejs.org)

</div>

---

## ✨ Features

- 🔐 **Full E2EE Support** — End-to-End Encrypted messaging via Facebook's Noise + Signal Protocol
- 📡 **MQTT Real-time** — Live message streaming via MQTT WebSocket
- 🌐 **Multi-platform** — Works in any Node.js >= 18 environment
- 🔄 **Auto-reconnect** — Built-in resilient reconnection logic
- 🛡️ **Global Error Handling** — Non-crashing unhandledRejection/uncaughtException guards
- 📋 **Message Scheduler** — Schedule messages for future delivery
- 🔒 **AppState Auto-save** — Automatic session persistence
- 📎 **Rich Attachments** — Photos, videos, audio, files, stickers, locations, shares
- 🎭 **Reactions** — Set/unset message reactions via MQTT
- 🔔 **Typing Indicators** — Real-time typing status
- 🛠️ **Middleware System** — Extensible request/response middleware pipeline
- 🤖 **Remote Control** — Built-in remote bot control support
- 📊 **Advanced Logging** — Stylish coloured console output with event-emitter routing

---

## 📦 Installation

```bash
npm install fca-pika-bot
```

---

## 🚀 Quick Start

### ESM (recommended)
```javascript
import login from 'fca-pika-bot';

const api = await login({ appState: yourAppState });

api.listenMqtt((err, message) => {
  if (message.type === 'message') {
    api.sendMessage('Hello from FCA-PIKA-BOT! 🚀', message.threadID);
  }
});
```

### Named import
```javascript
import { login, FBClient } from 'fca-pika-bot';

// FCA login (plaintext / appState)
const api = await login({ appState });

// E2EE client
const client = new FBClient({ cookies, deviceId });
await client.connect();
```

### Custom logger
```javascript
import { fcaInstance, fmeInstance } from 'fca-pika-bot';

// Route FCA logs through EventEmitter
const { login, fcaLogger } = fcaInstance({ emitLogger: true });
fcaLogger.on('warn', ({ message }) => console.warn('[FCA]', message));
fcaLogger.on('error', ({ message }) => console.error('[FCA]', message));

// Route E2EE logs through EventEmitter  
const { fmeLogger } = fmeInstance({ emitLogger: true });
fmeLogger.on('info', ({ message }) => console.log('[E2EE]', message));

const api = await login({ appState });
```

---

## 📚 API Reference

### `login(credentials, options?)`
Authenticate with Facebook. Returns `Promise<api>`.

```javascript
const api = await login({
  appState,        // Array of cookie objects (preferred)
  // OR
  email,           // Facebook email/phone
  password,        // Facebook password
});
```

### `api` Methods

| Method | Description |
|--------|-------------|
| `sendMessage(msg, threadID)` | Send text/attachments |
| `listenMqtt(callback)` | Listen for real-time events |
| `setMessageReaction(emoji, msgID, threadID)` | React to a message |
| `sendTypingIndicator(threadID)` | Show typing indicator |
| `getThreadInfo(threadID)` | Get thread details |
| `getThreadList(limit, timestamp, tags)` | List conversations |
| `getThreadHistory(threadID, amount)` | Message history |
| `getUserInfo(userID)` | User profile data |
| `addUserToGroup(userID, threadID)` | Add user to group |
| `removeUserFromGroup(userID, threadID)` | Remove user from group |
| `changeAdminStatus(threadID, adminIDs, status)` | Set admin |
| `setTitle(title, threadID)` | Rename group |
| `createPoll(title, threadID, options)` | Create a poll |
| `unsendMessage(messageID)` | Delete a message |
| `markAsRead(threadID)` | Mark thread as read |
| `getAppState()` | Export current session |
| `scheduler.scheduleMessage(...)` | Schedule a message |
| `enableAutoSaveAppState(options)` | Auto-save session |
| `logout()` | Log out |

### `FBClient` (E2EE)
```javascript
import { FBClient } from 'fca-pika-bot';

const client = new FBClient({ cookies, deviceId });
await client.connect();

// Send E2EE message
await client.sendMessage({ threadId, text: 'Hello! 🔐' });

// Send E2EE media
await client.sendMedia({ threadId, filePath: './photo.jpg' });

// Listen for events
client.on('message', (event) => console.log(event));
```

---

## ⚙️ Configuration (`fca-config.json`)

Create `fca-config.json` in your project root for advanced settings:

```json
{
  "autoLogin": true,
  "mqtt": {
    "enabled": true,
    "reconnectInterval": 3600
  },
  "credentials": {
    "email": "your@email.com",
    "password": "yourpassword",
    "twofactor": "BASE32SECRET"
  },
  "antiGetInfo": {
    "AntiGetThreadInfo": false,
    "AntiGetUserInfo": false
  }
}
```

---

## 👨‍💻 Developer

**Prince Malhotra**  
GitHub: [@DEVLOPER-PRINCE](https://github.com/DEVLOPER-PRINCE)

---

## 📄 License

MIT © Prince Malhotra
