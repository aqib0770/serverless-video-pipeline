import config from '../config.mjs';
import { success, error } from '../lib/response.mjs';
import { getVideoRecord } from '../lib/dynamo.mjs';

export async function handler(event) {
  try {
    const videoId = event.pathParameters?.id;

    if (!videoId) {
      return error('Missing video id in path parameters.', 400);
    }

    const record = await getVideoRecord(videoId);

    if (!record) {
      return error(`Video not found: ${videoId}`, 404);
    }

    const body = {
      id: record.id,
      title: record.title,
      status: record.status,
      hlsUrl: record.hlsUrl ?? null,
      thumbnailUrl: record.thumbnailUrl ?? null,
      createdAt: record.createdAt,
    };

    if (record.status === 'COMPLETED' && config.CLOUDFRONT_DOMAIN && config.CLOUDFRONT_KEY_PAIR_ID) {
      try {
        const { generateCookieHeaders } = await import('../lib/cloudfront-cookies.mjs');
        const setCookieHeaders = generateCookieHeaders();
        return success(body, 200, setCookieHeaders);
      } catch (cookieErr) {
        console.error('[status] Failed to generate CloudFront cookies:', cookieErr);
      }
    }

    return success(body);
  } catch (err) {
    console.error('[status] Unhandled error:', err);
    return error('Internal server error. Please try again later.', 500);
  }
}
