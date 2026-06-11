import crypto from 'node:crypto';
import config from '../config.mjs';
import { success, error } from '../lib/response.mjs';
import { createVideoRecord } from '../lib/dynamo.mjs';
import { generatePresignedPutUrl } from '../lib/s3.mjs';

const ALLOWED_EXTENSIONS = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'flv']);

const MIME_MAP = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv',
};

export async function handler(event) {
  try {
    const body =
      typeof event.body === 'string' ? JSON.parse(event.body) : event.body ?? {};

    const { title, fileExtension } = body;

    if (!title || typeof title !== 'string' || title.trim().length === 0) {
      return error('Missing or empty "title" field.', 400);
    }

    const ext = (fileExtension ?? '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return error(
        `Invalid file extension "${fileExtension}". Allowed: ${[...ALLOWED_EXTENSIONS].join(', ')}`,
        400,
      );
    }

    const videoId = crypto.randomUUID();
    const s3Key = `uploads/${videoId}.${ext}`;

    await createVideoRecord(videoId, title.trim(), ext);

    const presignedUrl = await generatePresignedPutUrl(s3Key, MIME_MAP[ext]);

    return success({ videoId, presignedUrl }, 201);
  } catch (err) {
    console.error('[upload] Unhandled error:', err);
    return error('Internal server error. Please try again later.', 500);
  }
}
