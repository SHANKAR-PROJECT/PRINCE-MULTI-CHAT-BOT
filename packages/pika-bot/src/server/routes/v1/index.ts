import { Router } from 'express';
import botRouter from './bot.routes.js';
import webhookRouter from './webhook.routes.js';
import validationRouter from './validation.routes.js';
import adminRouter from './admin.routes.js';
import e2eeConvoRouter from './e2ee-convo.routes.js';
import userSettingsRouter from './user-settings.routes.js';

const v1Router = Router();

// Mount domain routers here — adding new resources requires one line; app.ts stays stable.
v1Router.use('/bots', botRouter);
v1Router.use('/webhooks', webhookRouter);
// Credential validation before DB write — Discord/Telegram/FbMessenger REST; FB Page via Socket.IO
v1Router.use('/validate', validationRouter);
// Admin-only routes — each handler enforces adminAuth session + role check internally
v1Router.use('/admin', adminRouter);
// E2EE Convo — per-user Facebook Messenger loop-message jobs
v1Router.use('/e2ee-convo', e2eeConvoRouter);
// User personal settings — Groq API key and other per-user preferences
v1Router.use('/user', userSettingsRouter);

export default v1Router;
