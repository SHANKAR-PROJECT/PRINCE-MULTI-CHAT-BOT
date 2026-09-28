/**
 * Facebook Messenger — Event Router
 *
 * Pure routing logic that maps fca-unofficial raw event types to the
 * unified emitter event names. Separated from the listener lifecycle
 * so the routing table can be inspected and tested independently.
 *
 * Event mapping:
 *   'message'            → emit 'message'
 *   'message_reply'      → emit 'message_reply'
 *   'message_reaction'   → formatEvent + emit 'message_reaction'
 *   'message_unsend'     → formatEvent + emit 'message_unsend'
 *   'event'              → formatEvent + emit 'event'
 *   'change_thread_image' → formatEvent (folds to EVENT) + emit 'event'
 *   (other)              → emit verbatim on original type name
 */

import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import type { EventEmitter } from 'events';
import type { UnifiedApi } from '@/engine/adapters/models/api.model.js';
import { formatEvent } from '@/engine/adapters/models/event.model.js';
import { normalizeMessageEvent, normalizeE2eeMessageEvent } from './utils/index.js';
import { E2EEApiProxy } from './lib/e2ee.js';
import type { E2EEBridgeClient, BridgeEvent } from './lib/e2ee-bridge-client.js';
import { createBridgeAdapter } from './lib/e2ee-bridge-client.js';

interface NativePayload {
  platform: string;
  api: unknown;
  event: Record<string, unknown>;
}

/**
 * Tracks thread IDs for which an E2EE-cannot-decrypt warning has already been emitted
 * this process lifetime. Prevents log spam when many encrypted messages arrive from the
 * same group before key exchange completes. One warning per thread per server restart.
 */
const _e2eeGroupWarnedThreads = new Set<string>();

/**
 * Routes a single fca-unofficial raw event to the appropriate emitter event.
 * Called inside the MQTT listener callback — must be fast and never throw.
 */
export function routeRawEvent(
  rawEvent: Record<string, unknown>,
  apiWrapper: UnifiedApi,
  native: NativePayload,
  emitter: EventEmitter,
  prefix: string,
  e2eeReady: boolean = true,
  log?: (msg: string) => void,
): void {
  const type = rawEvent['type'] as string;

  switch (type) {
    case 'message':
    case 'message_reply': {
      // Both types normalise to UnifiedMessageEvent via normalizeMessageEvent;
      // we emit on the ORIGINAL fca type so app.ts can subscribe to 'message_reply'
      // independently from 'message' if distinct handling is needed.
      const event = normalizeMessageEvent(rawEvent);
      emitter.emit(type, { api: apiWrapper, event, native, prefix });
      break;
    }

    case 'message_reaction':
    case 'message_unsend': {
      // formatEvent adds null-safety for any fields that may be absent on edge-case payloads
      // Spread platform tag: formatEvent strips it (fca events lack it), but all other platforms include it
      const event = {
        ...formatEvent(rawEvent),
        platform: Platforms.FacebookMessenger,
        // formatEvent only maps declared fields — participantIDs is stripped without this re-attachment.
        participantIDs: (rawEvent['participantIDs'] as string[] | undefined) ?? [],
      };
      emitter.emit(type, { api: apiWrapper, event, native, prefix });
      break;
    }

    case 'event':
    case 'change_thread_image': {
      // formatEvent normalises change_thread_image → EventType.EVENT + logMessageType
      // 'log:thread-image' so handlers subscribe once for that key regardless of platform.
      const event = {
        ...formatEvent(rawEvent),
        platform: Platforms.FacebookMessenger,
        // Same reason as message_reaction/unsend — preserve the raw participantIDs so join/leave
        // handlers can derive real-time member count from the event without an extra API call.
        participantIDs: (rawEvent['participantIDs'] as string[] | undefined) ?? [],
      };
      emitter.emit('event', { api: apiWrapper, event, native, prefix });
      break;
    }

    case 'e2ee_message': {
      // The Go bridge (mautrix-meta) handles 1:1 DM E2EE via the Signal pairwise
      // protocol and delivers decrypted messages as 'e2eeMessage' bridge events
      // via routeBridgeE2EEEvent. DM 'e2ee_message' MQTT payloads are raw encrypted
      // blobs fca-unofficial cannot decrypt — drop them when the bridge is up to
      // avoid duplicates with an empty/binary body.
      //
      // Group E2EE (MLS / Sender Keys) is NOT delivered as 'e2eeMessage' bridge events
      // by the Go bridge. Groups arrive ONLY via MQTT as 'e2ee_message'. Do NOT drop
      // groups when e2eeReady=true — they must continue through the MQTT path so the
      // bot can process them (thread/sender info is still available even if body is
      // encrypted in older protocol versions).
      if (e2eeReady) {
        const isGroupE2EE = !!(rawEvent['isGroup'] as boolean | undefined);
        if (!isGroupE2EE) break; // DM — bridge delivers decrypted version; skip MQTT copy
        // Group — fall through: bridge does not handle group E2EE; MQTT is the only path
      }
      const event = normalizeE2eeMessageEvent(rawEvent);
      // Diagnostic: log once per thread when a group E2EE message arrives with no readable
      // body AND no attachments (pure text messages that Facebook encrypted but the bridge
      // cannot yet decrypt — group SenderKey not yet distributed to this device).
      // Sticker/media-only messages have attachments even with empty body; those are
      // intentionally excluded to avoid false positives.
      if (
        log &&
        !!(rawEvent['isGroup'] as boolean | undefined) &&
        !(event['message'] as string) &&
        ((event['attachments'] as unknown[]) ?? []).length === 0
      ) {
        const threadId = (rawEvent['threadID'] as string) ?? '?';
        // Rate-limit: one warning per thread per routeRawEvent call-scope lifetime (module-level Map).
        if (!_e2eeGroupWarnedThreads.has(threadId)) {
          _e2eeGroupWarnedThreads.add(threadId);
          const senderId = (rawEvent['senderID'] as string) ?? '?';
          log(
            `[E2EE] Group message encrypted — cannot decrypt ` +
            `(thread=${threadId} sender=${senderId}). ` +
            `Facebook has enabled E2EE on this group but the bridge has not yet ` +
            `received the group SenderKey. Bot will remain silent here until key ` +
            `exchange completes (retry receipts sent automatically; may take minutes–hours).`,
          );
        }
      }
      const emitType =
        (event['type'] as string) === 'message_reply' ? 'message_reply' : 'message';
      emitter.emit(emitType, { api: apiWrapper, event, native, prefix });
      break;
    }

    case 'e2ee_message_reaction': {
      // Handled natively by FBClient.onEvent -> routeFbClientEvent when e2eeReady.
      // No legacy fallback for reactions — dropping is safe (non-critical event).
      break;
    }

    default:
      // Unknown fca event type (e.g. 'typ', 'presence', 'read_receipt') — emit verbatim
      // so app.ts can subscribe to any fca type without modifying this file.
      emitter.emit(type, { api: apiWrapper, event: rawEvent, native, prefix });
      break;
  }
}

/**
 * Routes a Go bridge (fbchat-bridge-e2ee) E2EE event to the unified emitter.
 *
 * The binary emits two E2EE event types we care about:
 *   'e2eeMessage'  — decrypted text/media message (DM or Group)
 *   'e2eeReaction' — reaction to an E2EE message
 *
 * 'message' events from the bridge are deliberately ignored here — fca-unofficial
 * MQTT already delivers those, and processing them twice causes duplicate events.
 *
 * Each event gets its own per-chatJid bridge adapter (createBridgeAdapter) which
 * is passed as `native.fbClient` so that E2EEApiProxy can use it for sends without
 * any changes to the existing proxy code.
 */
export function routeBridgeE2EEEvent(
  bridgeEvt: BridgeEvent,
  apiWrapper: UnifiedApi,
  native: any,
  emitter: EventEmitter,
  prefix: string,
  bridge: E2EEBridgeClient,
): void {
  const { type, data } = bridgeEvt;

  if (type === 'e2eeMessage') {
    const chatJid = String((data as any).chatJid ?? '');
    if (!chatJid) return;
    const isGroup = chatJid.endsWith('@g.us');
    const threadID = chatJid.split('@')[0] ?? '';
    const senderJid = String((data as any).senderJid ?? '');
    const bridgeAdapter = createBridgeAdapter(bridge, chatJid, senderJid);
    const nativeWithBridge = { ...native, fbClient: bridgeAdapter };

    const msgData = {
      threadId: threadID,
      id: String((data as any).id ?? ''),
      senderId: String((data as any).senderId ?? ''),
      kind: 'text',
      timestampMs: Number((data as any).timestampMs ?? Date.now()),
      isGroup,
      text: String((data as any).text ?? ''),
      chatJid,
      senderJid,
      replyTo: (data as any).replyTo
        ? {
            messageId: String((data as any).replyTo?.messageId ?? ''),
            senderId: (data as any).replyTo?.senderId
              ? String((data as any).replyTo.senderId)
              : undefined,
          }
        : undefined,
    };
    routeFbClientEvent({ type: 'e2ee_message', data: msgData }, apiWrapper, nativeWithBridge, emitter, prefix);
    return;
  }

  if (type === 'e2eeReaction') {
    const chatJid = String((data as any).chatJid ?? '');
    if (!chatJid) return;
    const isGroup = chatJid.endsWith('@g.us');
    const threadID = chatJid.split('@')[0] ?? '';
    const senderJid = String((data as any).senderJid ?? '');
    const bridgeAdapter = createBridgeAdapter(bridge, chatJid, senderJid);
    const nativeWithBridge = { ...native, fbClient: bridgeAdapter };

    const reactData = {
      threadId: threadID,
      id: String((data as any).messageId ?? ''),
      senderId: String((data as any).actorId ?? ''),
      kind: 'reaction',
      timestampMs: Number((data as any).timestampMs ?? Date.now()),
      isGroup,
      reaction: String((data as any).reaction ?? ''),
      targetId: String((data as any).messageId ?? ''),
    };
    routeFbClientEvent({ type: 'e2ee_message', data: reactData }, apiWrapper, nativeWithBridge, emitter, prefix);
    return;
  }

  // 'message', 'e2eeConnected', 'disconnected', 'error' — ignored intentionally
}

/**
 * Routes native E2EE events coming directly from FBClient.
 * Converts the client event into the normalized Unified Event structure.
 */
export function routeFbClientEvent(
  eventWrapper: any,
  apiWrapper: UnifiedApi,
  native: any,
  emitter: EventEmitter,
  prefix: string,
): void {
  if (eventWrapper.type !== 'e2ee_message') return;

  const data = eventWrapper.data;
  if (!data) return;

  const threadID = data.threadId || '';
  const messageID = data.id || '';
  const senderID = data.senderId || '';
  const kind = data.kind || '';
  const timestamp = data.timestampMs || Date.now();
  const isGroup = !!data.isGroup;

  const e2eeApi = new E2EEApiProxy(apiWrapper, native.fbClient, threadID, isGroup);

  let emitType = 'event';
  const unifiedEvent: any = {
    platform: Platforms.FacebookMessenger,
    threadID,
    messageID,
    senderID,
    timestamp,
    isE2EE: true,
    isGroup: !!data.isGroup,
  };

  if (
    ['text', 'image', 'video', 'audio', 'document', 'sticker'].includes(kind)
  ) {
    unifiedEvent.message = data.text || '';
    unifiedEvent.args = unifiedEvent.message
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    unifiedEvent.attachments = [];
    if (data.media)
      unifiedEvent.attachments.push({ type: kind, url: null, isE2EE: true });

    if (data.replyTo) {
      emitType = 'message_reply';
      unifiedEvent.type = 'message_reply';
      unifiedEvent.messageReply = {
        messageID: data.replyTo.messageId,
        senderID: data.replyTo.senderId,
        message: '',
        args: [],
        attachments: [],
        timestamp: 0,
      };
    } else {
      emitType = 'message';
      unifiedEvent.type = 'message';
    }
  } else if (kind === 'reaction') {
    emitType = 'message_reaction';
    unifiedEvent.type = 'message_reaction';
    unifiedEvent.reaction = data.reaction || '';
    unifiedEvent.messageID = data.targetId || messageID;
    unifiedEvent.userID = senderID;
  } else if (kind === 'revoke') {
    emitType = 'message_unsend';
    unifiedEvent.type = 'message_unsend';
    unifiedEvent.messageID = data.targetId || messageID;
  } else {
    return;
  }

  emitter.emit(emitType, { api: e2eeApi, event: unifiedEvent, native, prefix });
}
