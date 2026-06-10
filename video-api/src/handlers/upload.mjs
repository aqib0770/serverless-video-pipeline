/**
 * POST /api/upload — request a pre-signed S3 URL for video upload.
 *
 * Flow:
 *   1. Validate title + fileExtension from the request body.
 *   2. Rate-limit: max 2 uploads per IP per day.
 *   3. Create a DynamoDB record with status PROCESSING.
 *   4. Generate a pre-signed PUT URL so the client uploads directly to S3.
 *   5. Return the videoId and presignedUrl to the caller.
 *
 * @example
 * // Lambda test event (API Gateway REST API format)
 * {
 *   "httpMethod": "POST",
 *   "path": "/api/upload",
 *   "headers": { "Content-Type": "application/json" },
 *   "requestContext": {
 *     "identity": { "sourceIp": "203.0.113.42" }
 *   },
 *   "body": "{\"title\":\"My Awesome Video\",\"fileExtension\":\"mp4\"}"
 * }
 */

import crypto from 'node:crypto';
import config from '../config.mjs';
import { success, error } from '../lib/response.mjs';
import { createVideoRecord, countTodayUploads } from '../lib/dynamo.mjs';
import { generatePresignedPutUrl } from '../lib/s3.mjs';

/** Allowed raw-upload file extensions. */
const ALLOWED_EXTENSIONS = new Set(['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'flv']);

/** Basic extension → MIME mapping for the pre-signed URL Content-Type. */
const MIME_MAP = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  avi: 'video/x-msvideo',
  mkv: 'video/x-matroska',
  webm: 'video/webm',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv',
};

/**
 * Lambda handler.
 *
 * @param {import('aws-lambda').APIGatewayProxyEvent} event
 * @returns {Promise<import('aws-lambda').APIGatewayProxyResult>}
 */
export async function handler(event) {
  try {
    // --- Parse body (API Gateway may pass a string or a pre-parsed object) ---
    const body =
      typeof event.body === 'string' ? JSON.parse(event.body) : event.body ?? {};

    // --- Validate required fields ---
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

    // --- Extract uploader IP (REST API v1 or HTTP API v2) ---
    const ip =
      event.requestContext?.identity?.sourceIp ??
      event.requestContext?.http?.sourceIp ??
      'unknown';

    // --- Rate-limit: max N uploads per IP per calendar day (UTC) ---
    const todayCount = await countTodayUploads(ip);
    if (todayCount >= config.DAILY_UPLOAD_LIMIT) {
      return error(`Daily upload limit reached. Maximum ${config.DAILY_UPLOAD_LIMIT} videos per day.`, 429);
    }

    // --- Create record & pre-signed URL ---
    const videoId = crypto.randomUUID();
    const s3Key = `uploads/${videoId}.${ext}`;

    await createVideoRecord(videoId, title.trim(), ip, ext);

    const presignedUrl = await generatePresignedPutUrl(s3Key, MIME_MAP[ext]);

    return success({ videoId, presignedUrl }, 201);
  } catch (err) {
    console.error('[upload] Unhandled error:', err);
    return error('Internal server error. Please try again later.', 500);
  }
}
