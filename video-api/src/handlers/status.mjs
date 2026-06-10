/**
 * GET /api/videos/{id} — retrieve current processing status for a video.
 *
 * Returns the video metadata stored in DynamoDB, including streaming URLs
 * once the transcoding pipeline has marked the record as COMPLETED.
 *
 * When the status is COMPLETED, the response also sets CloudFront signed
 * cookies via Set-Cookie headers. These cookies allow the browser to
 * access HLS content on the CDN (videocdn.aqibansari.xyz) without
 * needing a separate cookie-fetching endpoint.
 *
 * @example
 * // Lambda test event (API Gateway REST API format)
 * {
 *   "httpMethod": "GET",
 *   "path": "/api/videos/a1b2c3d4-e5f6-7890-abcd-ef1234567890",
 *   "pathParameters": {
 *     "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
 *   },
 *   "requestContext": {
 *     "identity": { "sourceIp": "203.0.113.42" }
 *   }
 * }
 */

import { success, error } from '../lib/response.mjs';
import { getVideoRecord } from '../lib/dynamo.mjs';
import { generateCookieHeaders } from '../lib/cloudfront-cookies.mjs';

/**
 * Lambda handler.
 *
 * @param {import('aws-lambda').APIGatewayProxyEvent} event
 * @returns {Promise<import('aws-lambda').APIGatewayProxyResult>}
 */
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

    // When the video is ready, set CloudFront signed cookies so the
    // browser can stream HLS content from the CDN.
    if (record.status === 'COMPLETED') {
      try {
        const setCookieHeaders = generateCookieHeaders();
        return success(body, 200, { 'Set-Cookie': setCookieHeaders });
      } catch (cookieErr) {
        // Cookie generation failed — still return the video data so the
        // frontend knows transcoding succeeded, but log the problem.
        console.error('[status] Failed to generate CloudFront cookies:', cookieErr);
      }
    }

    return success(body);
  } catch (err) {
    console.error('[status] Unhandled error:', err);
    return error('Internal server error. Please try again later.', 500);
  }
}
