/**
 * POST /api/webhook/video-complete — called by the transcoding pipeline
 * once a video has been fully processed into HLS + thumbnail.
 *
 * Security: the caller must include the shared secret in the
 * `x-webhook-secret` header; requests with a missing or incorrect
 * secret are rejected with 403.
 *
 * @example
 * // Lambda test event (API Gateway REST API format)
 * {
 *   "httpMethod": "POST",
 *   "path": "/api/webhook/video-complete",
 *   "headers": {
 *     "Content-Type": "application/json",
 *     "x-webhook-secret": "my-super-secret-key"
 *   },
 *   "body": "{\"videoId\":\"a1b2c3d4-e5f6-7890-abcd-ef1234567890\",\"hlsUrl\":\"https://d123.cloudfront.net/videos/a1b2c3d4/master.m3u8\",\"thumbnailUrl\":\"https://d123.cloudfront.net/videos/a1b2c3d4/thumb.jpg\"}"
 * }
 */

import config from '../config.mjs';
import { success, error } from '../lib/response.mjs';
import { updateVideoStatus } from '../lib/dynamo.mjs';

/**
 * Lambda handler.
 *
 * @param {import('aws-lambda').APIGatewayProxyEvent} event
 * @returns {Promise<import('aws-lambda').APIGatewayProxyResult>}
 */
export async function handler(event) {
  try {
    // --- Authenticate via shared secret header ---
    // API Gateway may normalise header names to lowercase, so we do a
    // case-insensitive lookup to be safe across REST API v1 and HTTP API v2.
    const headers = Object.fromEntries(
      Object.entries(event.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
    );

    const secret = headers['x-webhook-secret'];

    if (!secret || secret !== config.WEBHOOK_SECRET) {
      return error('Forbidden: invalid or missing webhook secret.', 403);
    }

    // --- Parse body ---
    const body =
      typeof event.body === 'string' ? JSON.parse(event.body) : event.body ?? {};

    const { videoId, hlsUrl, thumbnailUrl } = body;

    // --- Validate required fields ---
    if (!videoId || !hlsUrl || !thumbnailUrl) {
      return error(
        'Missing required fields. Expected: videoId, hlsUrl, thumbnailUrl.',
        400,
      );
    }

    // --- Persist the update ---
    await updateVideoStatus(videoId, 'COMPLETED', hlsUrl, thumbnailUrl);

    return success({ message: 'Video status updated successfully' });
  } catch (err) {
    console.error('[webhook] Unhandled error:', err);
    return error('Internal server error. Please try again later.', 500);
  }
}
