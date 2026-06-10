/**
 * @module config
 * @description Centralised configuration loaded from environment variables.
 *
 * All values are injected by the ECS task definition at runtime.
 * AWS_REGION is automatically set by the ECS execution environment.
 *
 * @example
 * // Environment variables expected:
 * // FETCH_BUCKET_NAME  – S3 bucket containing the raw upload
 * // OUTPUT_BUCKET_NAME – S3 bucket for the transcoded HLS output
 * // KEY                – S3 object key of the raw video
 * // CLOUDFRONT_DOMAIN  – CloudFront distribution domain (no protocol)
 * // WEBHOOK_URL        – API endpoint to notify on completion
 * // WEBHOOK_SECRET     – shared secret for webhook authentication
 * // VIDEO_ID           – unique identifier for this video
 * // AWS_REGION         – AWS region (set automatically by ECS)
 */

export const config = {
  /** S3 bucket that holds the raw uploaded video */
  FETCH_BUCKET_NAME: process.env.FETCH_BUCKET_NAME,

  /** S3 bucket where the transcoded HLS output is stored */
  OUTPUT_BUCKET_NAME: process.env.OUTPUT_BUCKET_NAME,

  /** S3 object key of the raw video file */
  KEY: process.env.KEY,

  /** CloudFront distribution domain for serving HLS content */
  CLOUDFRONT_DOMAIN: process.env.CLOUDFRONT_DOMAIN,

  /** Webhook URL to notify the API on completion */
  WEBHOOK_URL: process.env.WEBHOOK_URL,

  /** Shared secret sent with the webhook for authentication */
  WEBHOOK_SECRET: process.env.WEBHOOK_SECRET,

  /** Unique identifier for the video being processed */
  VIDEO_ID: process.env.VIDEO_ID,

  /** AWS region — automatically provided by the ECS runtime */
  AWS_REGION: process.env.AWS_REGION,
};
