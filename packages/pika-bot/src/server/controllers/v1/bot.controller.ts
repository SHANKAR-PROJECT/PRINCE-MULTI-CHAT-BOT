import type { Request, Response } from 'express';
import { requireSession } from '@/server/validators/auth-session.validator.js';
import { botService, BusyError } from '@/server/services/bot.service.js';
import type {
  CreateBotRequestDto,
  UpdateBotRequestDto,
} from '@/server/dtos/bot.dto.js';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import { logRelay } from '@/engine/modules/logger/log-relay.lib.js';
import {
  ensureWhatsAppLoginAttempt,
  publicWhatsAppAttempt,
  requestWhatsAppPairingCode,
  WhatsAppPairingRequestTimeoutError,
} from '@/engine/adapters/platform/whatsapp/auth-state.lib.js';
import {
  getWhatsAppInbox,
  getWhatsAppRuntimeStatus,
  listWhatsAppGroups,
  sendWhatsAppText,
  startWhatsAppConvo,
  stopWhatsAppConvo,
  setWhatsAppMode,
  getWhatsAppOwnerControlStatus,
  getWhatsAppConvoConfig,
  saveWhatsAppConvoConfig,
} from '@/engine/adapters/platform/whatsapp/index.js';

export class BotController {
  // Session verification happens before any business logic so the service layer
  // never receives unauthenticated requests — keeps services auth-agnostic and testable.
  async create(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const dto = req.body as CreateBotRequestDto;

    // Validate the minimum required shape — full JSON Schema / Zod validation
    // belongs in a dedicated middleware if requirements grow.
    if (
      typeof dto.botNickname !== 'string' ||
      !dto.botNickname ||
      typeof dto.botPrefix !== 'string' ||
      !dto.botPrefix ||
      !Array.isArray(dto.botAdmins) ||
      // Facebook Page does not utilize botAdmins since roles are inherited from Page admin roles;
      // all other platforms require at least one bot admin ID to be securely provisioned.
      (dto.credentials?.platform !== Platforms.FacebookPage &&
        dto.botAdmins.length === 0) ||
      typeof dto.credentials?.platform !== 'string' ||
      !dto.credentials.platform
    ) {
      res.status(400).json({
        error:
          'Missing or invalid required fields: botNickname, botPrefix, botAdmins, credentials.platform',
      });
      return;
    }

    try {
      const result = await botService.createBot(userId, dto);
      res.status(201).json(result);
    } catch (error) {
      // Log the full error server-side; return a generic message so internal
      // schema details and stack traces never reach the client.
      console.error('[BotController.create]', error);
      res.status(500).json({ error: 'Failed to create bot' });
    }
  }

  // GET /api/v1/bots/:id — Retrieves a single bot's details including credentials for the editing flow.
  async get(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    try {
      const bot = await botService.getBot(userId, sessionId);
      if (!bot) {
        res.status(404).json({ error: 'Bot not found' });
        return;
      }
      res.status(200).json(bot);
    } catch (error) {
      console.error('[BotController.get]', error);
      res.status(500).json({ error: 'Failed to fetch bot details' });
    }
  }

  // PUT /api/v1/bots/:id — Replaces the identity and credentials for an existing bot.
  async update(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    const dto = req.body as UpdateBotRequestDto;

    if (
      typeof dto.botNickname !== 'string' ||
      !dto.botNickname ||
      typeof dto.botPrefix !== 'string' ||
      !dto.botPrefix ||
      !Array.isArray(dto.botAdmins) ||
      // Validation parity with creation: ensure admins are supplied for non-FB-Page platforms
      (dto.credentials?.platform !== Platforms.FacebookPage &&
        dto.botAdmins.length === 0) ||
      typeof dto.credentials?.platform !== 'string' ||
      !dto.credentials.platform
    ) {
      res.status(400).json({
        error:
          'Missing or invalid required fields: botNickname, botPrefix, botAdmins, credentials.platform',
      });
      return;
    }

    try {
      await botService.updateBot(userId, sessionId, dto);
      const bot = await botService.getBot(userId, sessionId);
      res.status(200).json(bot);
    } catch (error) {
      console.error('[BotController.update]', error);
      res.status(500).json({ error: 'Failed to update bot' });
    }
  }

  // GET /api/v1/bots — returns all bot sessions owned by the authenticated user.
  // Identical auth-guard pattern to create: controller owns auth enforcement so the
  // service layer stays pure and independently testable.
  async list(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    try {
      const result = await botService.listBots(userId);
      res.status(200).json(result);
    } catch (error) {
      console.error('[BotController.list]', error);
      res.status(500).json({ error: 'Failed to fetch bots' });
    }
  }

  // POST /api/v1/bots/:id/start — persists isRunning = true and boots the transport
  async start(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    try {
      await botService.startBot(userId, sessionId);
      res.status(200).json({ status: 'started' });
    } catch (error) {
      if (error instanceof BusyError) {
        res.status(423).json({ error: error.message });
        return;
      }
      console.error('[BotController.start]', error);
      res.status(500).json({ error: 'Failed to start bot' });
    }
  }

  // POST /api/v1/bots/:id/stop — persists isRunning = false and tears down the platform transport
  async stop(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    try {
      await botService.stopBot(userId, sessionId);
      res.status(200).json({ status: 'stopped' });
    } catch (error) {
      if (error instanceof BusyError) {
        res.status(423).json({ error: error.message });
        return;
      }
      console.error('[BotController.stop]', error);
      res.status(500).json({ error: 'Failed to stop bot' });
    }
  }

  // POST /api/v1/bots/:id/restart — restarts the live transport; isRunning unchanged
  async restart(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    try {
      await botService.restartBot(userId, sessionId);
      res.status(200).json({ status: 'restarted' });
    } catch (error) {
      if (error instanceof BusyError) {
        res.status(423).json({ error: error.message });
        return;
      }
      console.error('[BotController.restart]', error);
      res.status(500).json({ error: 'Failed to restart bot' });
    }
  }

  // DELETE /api/v1/bots/:id — permanently removes the bot session and all its data.
  async delete(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    try {
      await botService.deleteBot(userId, sessionId);
      res.status(200).json({ status: 'deleted' });
    } catch (error) {
      console.error('[BotController.delete]', error);
      res.status(500).json({ error: 'Failed to delete bot' });
    }
  }

  // GET /api/v1/bots/:id/persona — returns the bot persona settings (gender, nickname, female admins).
  async getPersona(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    try {
      const bot = await botService.getBot(userId, sessionId);
      if (!bot) {
        res.status(404).json({ error: 'Bot not found' });
        return;
      }
      const persona = await botService.getPersona(userId, sessionId);
      res.status(200).json(persona);
    } catch (error) {
      console.error('[BotController.getPersona]', error);
      res.status(500).json({ error: 'Failed to fetch bot persona' });
    }
  }

  // PUT /api/v1/bots/:id/persona — updates the bot persona settings.
  async updatePersona(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    const { botGender, botPersonaNickname, femaleAdminIds } = req.body as {
      botGender?: string;
      botPersonaNickname?: string;
      femaleAdminIds?: string[];
    };

    if (
      (botGender !== undefined && botGender !== 'MALE' && botGender !== 'FEMALE') ||
      (botPersonaNickname !== undefined && typeof botPersonaNickname !== 'string') ||
      (femaleAdminIds !== undefined && !Array.isArray(femaleAdminIds))
    ) {
      res.status(400).json({ error: 'Invalid persona fields' });
      return;
    }

    try {
      const bot = await botService.getBot(userId, sessionId);
      if (!bot) {
        res.status(404).json({ error: 'Bot not found' });
        return;
      }
      await botService.updatePersona(userId, sessionId, {
        ...(botGender !== undefined && { botGender: botGender as 'MALE' | 'FEMALE' }),
        ...(botPersonaNickname !== undefined && { botPersonaNickname }),
        ...(femaleAdminIds !== undefined && { femaleAdminIds }),
      });
      const updated = await botService.getPersona(userId, sessionId);
      res.status(200).json(updated);
    } catch (error) {
      console.error('[BotController.updatePersona]', error);
      res.status(500).json({ error: 'Failed to update bot persona' });
    }
  }

  // GET /api/v1/bots/:id/logs — returns the in-memory ANSI log history for this session.
  // The key `userId:platformId:sessionId` scopes the response to exactly one session's
  // sliding window buffer in logRelay — no cross-session data can leak through this endpoint.
  // History is in-memory only; it resets on process restart (not persisted to DB).
  async getLogs(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const sessionId = String(req.params['id']);
    if (!sessionId) {
      res.status(400).json({ error: 'Missing session ID' });
      return;
    }

    try {
      const bot = await botService.getBot(userId, sessionId);
      if (!bot) {
        res.status(404).json({ error: 'Bot not found' });
        return;
      }
      // platformId is the numeric integer stored in DB — matches the session-logger key format
      const key = `${userId}:${bot.platformId}:${sessionId}`;
      const entries = logRelay.getKeyedHistory(key);
      res.status(200).json({ entries });
    } catch (error) {
      console.error('[BotController.getLogs]', error);
      res.status(500).json({ error: 'Failed to fetch bot logs' });
    }
  }

  async whatsappAuth(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;
    const sessionId = String(req.params['id']);
    const bot = await botService.getBot(userId, sessionId);
    if (!bot || bot.platform !== Platforms.WhatsApp) {
      res.status(404).json({ error: 'WhatsApp bot not found' });
      return;
    }
    const attempt = ensureWhatsAppLoginAttempt(userId, sessionId);
    res.status(200).json(publicWhatsAppAttempt(attempt));
  }

  async whatsappPairing(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;
    const sessionId = String(req.params['id']);
    const attemptId = String(req.body?.attemptId ?? '');
    try {
      const code = await requestWhatsAppPairingCode(userId, sessionId, attemptId, String(req.body?.phoneNumber ?? ''));
      res.status(200).json({ pairingCode: code });
    } catch (error) {
      res
        .status(error instanceof WhatsAppPairingRequestTimeoutError ? 504 : 400)
        .json({ error: error instanceof Error ? error.message : 'Pairing code unavailable' });
    }
  }

  private async getWhatsAppBot(req: Request, res: Response) {
    const userId = await requireSession(req, res);
    if (!userId) return null;
    const sessionId = String(req.params['id']);
    const bot = await botService.getBot(userId, sessionId);
    if (!bot || bot.platform !== Platforms.WhatsApp) {
      res.status(404).json({ error: 'WhatsApp bot not found' });
      return null;
    }
    return { userId, sessionId };
  }

  async whatsappGroups(req: Request, res: Response): Promise<void> {
    const session = await this.getWhatsAppBot(req, res);
    if (!session) return;
    try {
      res.status(200).json({ groups: await listWhatsAppGroups(session.userId, session.sessionId) });
    } catch (error) {
      res.status(409).json({ error: error instanceof Error ? error.message : 'Could not load WhatsApp groups' });
    }
  }

  async whatsappInbox(req: Request, res: Response): Promise<void> {
    const session = await this.getWhatsAppBot(req, res);
    if (!session) return;
    const limit = Number(req.query['limit'] ?? 100);
    try {
      res.status(200).json({
        messages: await getWhatsAppInbox(session.userId, session.sessionId, limit),
      });
    } catch {
      res.status(500).json({ error: 'Failed to load WhatsApp inbox history' });
    }
  }

  async whatsappStatus(req: Request, res: Response): Promise<void> {
    const session = await this.getWhatsAppBot(req, res);
    if (!session) return;
    res.status(200).json({
      ...getWhatsAppRuntimeStatus(session.userId, session.sessionId),
      ownerControl: await getWhatsAppOwnerControlStatus(session.userId, session.sessionId),
      convoConfig: await getWhatsAppConvoConfig(session.userId, session.sessionId),
    });
  }

  async whatsappMode(req: Request, res: Response): Promise<void> {
    const session = await this.getWhatsAppBot(req, res);
    if (!session) return;
    const mode = req.body?.mode;
    if (mode !== 'bot' && mode !== 'convo' && mode !== 'both') {
      res.status(400).json({ error: 'Mode must be bot, convo, or both' });
      return;
    }
    try {
      await setWhatsAppMode(session.userId, session.sessionId, mode);
      res.status(200).json(getWhatsAppRuntimeStatus(session.userId, session.sessionId));
    } catch (error) {
      res.status(409).json({ error: error instanceof Error ? error.message : 'Could not update WhatsApp mode' });
    }
  }

  async whatsappSend(req: Request, res: Response): Promise<void> {
    const session = await this.getWhatsAppBot(req, res);
    if (!session) return;
    const target = String(req.body?.targetId ?? '');
    const message = String(req.body?.message ?? '');
    const replyToMessageId = req.body?.replyToMessageId
      ? String(req.body.replyToMessageId)
      : undefined;
    try {
      res.status(200).json({
        sent: await sendWhatsAppText(
          session.userId,
          session.sessionId,
          target,
          message,
          replyToMessageId,
        ),
      });
    } catch (error) {
      res.status(409).json({ error: error instanceof Error ? error.message : 'Could not send WhatsApp message' });
    }
  }

  async whatsappConvoStart(req: Request, res: Response): Promise<void> {
    const session = await this.getWhatsAppBot(req, res);
    if (!session) return;
    const target = String(req.body?.targetId ?? '');
    const messages = Array.isArray(req.body?.messages)
      ? req.body.messages.filter((message: unknown): message is string => typeof message === 'string')
      : [];
    try {
      await startWhatsAppConvo(session.userId, session.sessionId, target, messages, {
        delayMs: Number.isFinite(Number(req.body?.delaySeconds))
          ? Number(req.body.delaySeconds) * 1_000
          : Number(req.body?.delayMs ?? 3000),
        loop: req.body?.loop !== false,
        maxMessages: Number(req.body?.maxMessages ?? 0),
      });
      res.status(200).json({
        ...getWhatsAppRuntimeStatus(session.userId, session.sessionId),
      });
    } catch (error) {
      res.status(409).json({ error: error instanceof Error ? error.message : 'Could not start WhatsApp convo' });
    }
  }

  async whatsappConvoConfig(req: Request, res: Response): Promise<void> {
    const session = await this.getWhatsAppBot(req, res);
    if (!session) return;
    try {
      const config = await saveWhatsAppConvoConfig(session.userId, session.sessionId, req.body);
      res.status(200).json({ config });
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'Could not save WhatsApp Convo configuration',
      });
    }
  }

  async whatsappConvoStop(req: Request, res: Response): Promise<void> {
    const session = await this.getWhatsAppBot(req, res);
    if (!session) return;
    await stopWhatsAppConvo(session.userId, session.sessionId);
    res.status(200).json({
      ...getWhatsAppRuntimeStatus(session.userId, session.sessionId),
    });
  }
}

export const botController = new BotController();
