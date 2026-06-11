import config from '../config.mjs';
import { success, error } from '../lib/response.mjs';
import { updateVideoStatus } from '../lib/dynamo.mjs';

export async function handler(event) {
  try {
    const headers = Object.fromEntries(
      Object.entries(event.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]),
    );

    const secret = headers['x-webhook-secret'];

    if (!secret || secret !== config.WEBHOOK_SECRET) {
      return error('Forbidden: invalid or missing webhook secret.', 403);
    }

    const body =
      typeof event.body === 'string' ? JSON.parse(event.body) : event.body ?? {};

    const { videoId, hlsUrl, thumbnailUrl } = body;

    if (!videoId || !hlsUrl || !thumbnailUrl) {
      return error(
        'Missing required fields. Expected: videoId, hlsUrl, thumbnailUrl.',
        400,
      );
    }

    await updateVideoStatus(videoId, 'COMPLETED', hlsUrl, thumbnailUrl);

    return success({ message: 'Video status updated successfully' });
  } catch (err) {
    console.error('[webhook] Unhandled error:', err);
    return error('Internal server error. Please try again later.', 500);
  }
}
