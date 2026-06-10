/**
 * S3 helpers for generating pre-signed upload URLs.
 *
 * The S3Client is initialised at module scope for warm-start reuse.
 */

import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import config from '../config.mjs';

// ---------------------------------------------------------------------------
// Client initialisation (runs once per cold start)
// ---------------------------------------------------------------------------
const s3Client = new S3Client({ region: config.AWS_REGION });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Generate a time-limited pre-signed PUT URL so clients can upload
 * directly to S3 without routing binary data through the Lambda.
 *
 * @param   {string} key         — S3 object key (e.g. "uploads/abc-123.mp4")
 * @param   {string} contentType — MIME type to enforce (e.g. "video/mp4")
 * @returns {Promise<string>}     Pre-signed URL valid for 15 minutes.
 */
export async function generatePresignedPutUrl(key, contentType) {
  const command = new PutObjectCommand({
    Bucket: config.UPLOAD_BUCKET_NAME,
    Key: key,
    ContentType: contentType,
  });

  return getSignedUrl(s3Client, command, { expiresIn: 900 }); // 15 minutes
}
