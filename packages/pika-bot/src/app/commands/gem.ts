/**
 * /gem — AI Dress/Style Editor
 *
 * 100% FREE — No paid API needed:
 *   Step 1: Deline API (free, no key) — image ko describe karta hai
 *   Step 2: Gemini 2.0 Flash text (free) — description + user change se
 *           optimized generation prompt banata hai
 *   Step 3: Pollinations AI (free, no key) — final edited image generate karta hai
 *
 *   Fallback: Agar Gemini quota hit ho toh Step 2 skip — deline description
 *   + user change directly Pollinations ko bhejta hai.
 *
 * Usage:
 *   (reply to a photo) /gem This saree should be yellow in color, very hot.
 *   (send image with caption) /gem Make the dress red and shiny
 */

import { GoogleGenAI } from '@google/genai';
import axios from 'axios';
import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import { AttachmentType } from '@/engine/adapters/models/enums/attachment-type.enum.js';
import { createUrl } from '@/engine/utils/api.util.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

// ── Config ────────────────────────────────────────────────────────────────────

export const config: CommandConfig = {
  name: 'gem',
  aliases: ['gemini', 'geminiedit', 'dressedit'] as string[],
  version: '3.0.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description: 'AI se photo ki dress/style edit karo. Photo reply karke describe karo kya change chahiye.',
  category: 'AI Generate',
  usage: '(reply to photo) <describe what to change>  e.g: /gem make the saree yellow and shiny',
  cooldown: 15,
  hasPrefix: true,
};

// ── Types ─────────────────────────────────────────────────────────────────────

interface NormalizedAttachment {
  type: string;
  url?: string | null;
  [key: string]: unknown;
}

interface TopPromptResponse {
  result: { original: string };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Replied message ya current message se image URL nikaalte hain. */
function resolveImageUrl(event: Record<string, unknown>): string | null {
  const own = (event['attachments'] as NormalizedAttachment[] | undefined) ?? [];
  const fromOwn = own.find(
    (a) => a.type === AttachmentType.PHOTO && typeof a.url === 'string' && a.url,
  );
  if (fromOwn?.url) return fromOwn.url as string;

  const reply = event['messageReply'] as Record<string, unknown> | undefined;
  const fromReply = (
    (reply?.['attachments'] as NormalizedAttachment[] | undefined) ?? []
  ).find((a) => a.type === AttachmentType.PHOTO && typeof a.url === 'string' && a.url);
  if (fromReply?.url) return fromReply.url as string;

  return null;
}

/**
 * Step 1 — Deline API (FREE, no key):
 * Image URL se detailed description nikaalte hain.
 * Yahi img2prompt.ts mein bhi use hota hai.
 */
async function describeImage(imageUrl: string): Promise<string> {
  const apiUrl = createUrl('deline', '/ai/toprompt', { url: imageUrl });
  if (!apiUrl) throw new Error('Deline API URL build nahi hui.');
  const { data } = await axios.get<TopPromptResponse>(apiUrl, { timeout: 30000 });
  const desc = data?.result?.original?.trim();
  if (!desc) throw new Error('Image description nahi mili.');
  return desc;
}

/**
 * Step 2 — Gemini 2.0 Flash TEXT ONLY (free, no image = minimal tokens):
 * Deline description + user ke requested changes ko combine karke
 * ek optimized Pollinations prompt banata hai.
 * Returns null agar quota hit ho — caller fallback use karega.
 */
async function buildPromptWithGemini(
  description: string,
  userChange: string,
  apiKey: string,
): Promise<string | null> {
  try {
    const ai = new GoogleGenAI({ apiKey });
    const result = await ai.models.generateContent({
      model: 'gemini-2.0-flash',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: [
                `Original image description: "${description}"`,
                `User wants this change: "${userChange}"`,
                '',
                'Create a single detailed image generation prompt that keeps everything from the original description EXACTLY the same (same person, face, pose, background, lighting, skin tone) but applies ONLY the user\'s requested change to the clothing/style.',
                'Output ONLY the prompt — no explanation, no extra text.',
                'End with: photorealistic, high quality, 4k, professional photography',
              ].join('\n'),
            },
          ],
        },
      ],
      config: { temperature: 0.4 },
    });
    const text = result.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || null;
  } catch {
    // Quota/network error — return null for fallback
    return null;
  }
}

/**
 * Simple fallback: description + user change directly combine karo.
 * Gemini ke bina bhi decent results deta hai.
 */
function buildFallbackPrompt(description: string, userChange: string): string {
  return `${description}, ${userChange}, photorealistic, high quality, 4k, professional photography, detailed`;
}

/**
 * Step 3 — Pollinations AI (FREE, no key):
 * Final prompt se image generate karo.
 */
async function generateWithPollinations(prompt: string): Promise<Buffer> {
  const seed = Math.floor(Math.random() * 999999);
  const url =
    `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}` +
    `?width=768&height=768&nologo=true&seed=${seed}&model=flux`;
  const { data } = await axios.get<ArrayBuffer>(url, {
    responseType: 'arraybuffer',
    timeout: 60000,
    maxRedirects: 5,
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PikaBot/1.0)' },
  });
  return Buffer.from(data);
}

// ── Command Handler ───────────────────────────────────────────────────────────

export const onCommand = async ({
  args,
  event,
  chat,
  usage,
}: AppCtx): Promise<void> => {
  const userChange = args.join(' ').trim();

  if (!userChange) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: [
        '🎨 **AI Dress Editor**',
        '',
        'Kisi photo pe **reply karo** aur describe karo kya change karna hai.',
        '',
        '**Examples:**',
        '`/gem make the saree yellow and very shiny`',
        '`/gem change dress to red lehenga with golden border`',
        '`/gem This saree should be yellow in color, very hot`',
      ].join('\n'),
    });
    return usage();
  }

  const imageUrl = resolveImageUrl(event);
  if (!imageUrl) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: [
        '❌ **Koi photo nahi mili!**',
        '',
        'Pehle kisi **photo pe reply karo**, phir command do:',
        '`/gem This saree should be yellow in color, very hot`',
      ].join('\n'),
    });
    return;
  }

  const loadingMsg = await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '🔍 **Step 1/3:** Image analyze ho rahi hai...',
  }) as string | undefined;

  try {
    // ── Step 1: Deline API → image description (FREE) ─────────────────────────
    let description: string;
    try {
      description = await describeImage(imageUrl);
    } catch {
      // Deline fail hone par simple fallback description
      description = 'a person in the photo';
    }

    // ── Step 2: Gemini text-only → optimized prompt (FREE, optional) ──────────
    if (loadingMsg) await chat.unsendMessage(loadingMsg).catch(() => {});
    const loadingMsg2 = await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '✨ **Step 2/3:** Prompt optimize ho raha hai...',
    }) as string | undefined;

    const apiKey = process.env['GEMINI_API_KEY'];
    let finalPrompt: string;

    if (apiKey) {
      const geminiPrompt = await buildPromptWithGemini(description, userChange, apiKey);
      finalPrompt = geminiPrompt ?? buildFallbackPrompt(description, userChange);
    } else {
      finalPrompt = buildFallbackPrompt(description, userChange);
    }

    // ── Step 3: Pollinations → final edited image (FREE) ──────────────────────
    if (loadingMsg2) await chat.unsendMessage(loadingMsg2).catch(() => {});
    const loadingMsg3 = await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '🎨 **Step 3/3:** Edited image generate ho rahi hai... ⏳',
    }) as string | undefined;

    const imageBuffer = await generateWithPollinations(finalPrompt);

    if (loadingMsg3) await chat.unsendMessage(loadingMsg3).catch(() => {});

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `✅ **Done!** 🎨\n📝 _"${userChange}"_`,
      attachment: [{ name: 'gem-edit.jpg', stream: imageBuffer }],
    });

  } catch (err) {
    if (loadingMsg) await chat.unsendMessage(loadingMsg).catch(() => {});

    const error = err as { message?: string };
    let errMsg = error.message ?? 'Unknown error';

    if (errMsg.includes('timeout') || errMsg.includes('ETIMEDOUT')) {
      errMsg = 'Timeout ho gaya. Dobara try karo.';
    } else if (errMsg.includes('Image description')) {
      errMsg = 'Image analyze nahi ho saki. Dusri photo try karo.';
    }

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `❌ **Error:** ${errMsg}`,
    });
  }
};
