/**
 * Stream utilities shared across unified commands and platform wrappers.
 * Centralised here so qr.js, say.js, and every platform wrapper avoid reimplementing
 * the same buffer/stream conversion logic.
 */

import type { Readable } from 'stream';
import { PassThrough } from 'stream';
// axios used by urlToStream to download attachment_url[] entries — avoids duplicating network logic in every wrapper
import axios from 'axios';

/**
 * PassThrough stream with the `.path` property that fca-unofficial and
 * Telegram's Input.fromBuffer() require for MIME-type detection.
 * The extension in `path` determines the content-type sent to the platform API.
 */
export interface StreamWithPath extends PassThrough {
  path: string;
}

/**
 * Media category derived from a file extension.
 * Platform wrappers use this to select the correct send method for each entry
 * in attachment_url[] (e.g. sendPhoto vs sendVoice vs sendAnimation vs sendDocument).
 */
export type MediaType = 'photo' | 'gif' | 'video' | 'audio' | 'file';

/**
 * Collects all chunks from a Readable and resolves with a single Buffer.
 * Used by qr.js to convert qr-image's Readable into a Buffer for api.sendPhoto.
 */
export function streamToBuffer(stream: Readable): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

/**
 * Converts a Buffer into a PassThrough stream that fca-unofficial can consume.
 * fca-unofficial detects file type via the stream's .path property, so we
 * attach the filename before returning.
 *
 * @param filename - e.g. "tts_123.mp3" or "qr_456.png"
 */
export function bufferToStream(
  buffer: Buffer,
  filename: string,
): StreamWithPath {
  const stream = new PassThrough() as StreamWithPath;
  // fca-unofficial reads .path to determine MIME type for the Graph API upload
  stream.path = filename;
  stream.end(buffer);
  return stream;
}

/**
 * Derives a media category from a file path or URL by inspecting its extension.
 * Platform wrappers use this to select the correct send method for each entry in
 * attachment_url[] (e.g. sendPhoto vs sendVoice vs sendAnimation vs sendDocument).
 * The query-string segment is stripped so "image.png?v=1" still resolves to "photo".
 */
export function getMediaTypeFromPath(pathOrUrl = ''): MediaType {
  const ext = pathOrUrl.split('.').pop()?.split('?')[0]?.toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'png', 'webp', 'bmp'].includes(ext)) return 'photo';
  if (ext === 'gif') return 'gif';
  if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(ext)) return 'video';
  if (['mp3', 'ogg', 'wav', 'aac', 'opus', 'm4a'].includes(ext)) return 'audio';
  return 'file';
}

/**
 * Downloads a public static URL fully into memory, then returns a PassThrough
 * stream whose .path matches the filename so MIME-detection works correctly.
 *
 * WHY buffering instead of streaming directly:
 *   fca-unofficial uploads attachments via a multipart Graph API HTTP request.
 *   When the source is a live axios response stream, the upload and the download
 *   share the same TCP window — if the remote server stalls or the connection
 *   is slow, fca's upload can silently "succeed" (callback fires with null error)
 *   while Facebook's server never received the full file, causing the attachment
 *   to be dropped without any visible error on the bot side. Buffering the entire
 *   response first ensures fca always gets a complete, stable in-memory source,
 *   and any download failure is surfaced as a real thrown error before the upload
 *   even starts.
 *
 * @param url      - Direct media URL (not an HTML embed page)
 * @param filename - Explicit filename override; when omitted the URL tail is used
 */
export async function urlToStream(
  url: string,
  filename?: string,
): Promise<StreamWithPath> {
  // Prefer caller-supplied filename so {name, url} attachment objects control the download filename
  const tail =
    filename ?? url.split('/').pop()?.split('?')[0] ?? `file_${Date.now()}.bin`;

  // Use arraybuffer (not stream) so we get the full response in one shot.
  // Imgur and several other CDNs return 429 / 403 on bare streaming requests that
  // omit a User-Agent — a browser-style header fixes this without side-effects.
  const response = await axios.get<ArrayBuffer>(url, {
    responseType: 'arraybuffer',
    timeout: 30_000,
    // Follow redirects (Reddit CDN, Imgur, etc. often redirect to the actual file)
    maxRedirects: 10,
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Accept: 'image/gif,image/webp,image/*,*/*;q=0.8',
    },
  });

  const buffer = Buffer.from(response.data);
  return bufferToStream(buffer, tail);
}
