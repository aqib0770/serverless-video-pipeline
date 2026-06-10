/**
 * Centralized configuration — reads all environment variables once at module load.
 *
 * Lambda pre-sets AWS_REGION automatically; the remaining vars must be
 * configured on each function via the SAM/CDK/CF template.
 */
const config = {
  /** DynamoDB table that stores video metadata. */
  TABLE_NAME: process.env.TABLE_NAME,

  /** S3 bucket where raw uploads land before transcoding. */
  UPLOAD_BUCKET_NAME: process.env.UPLOAD_BUCKET_NAME,

  /** Shared secret the transcoding pipeline sends in the webhook header. */
  WEBHOOK_SECRET: process.env.WEBHOOK_SECRET,

  /** CloudFront distribution domain used to build playback URLs. */
  CLOUDFRONT_DOMAIN: process.env.CLOUDFRONT_DOMAIN,

  /** CloudFront key pair ID for generating signed cookies. */
  CLOUDFRONT_KEY_PAIR_ID: process.env.CLOUDFRONT_KEY_PAIR_ID,

  /** AWS region — set automatically by the Lambda runtime. */
  AWS_REGION: process.env.AWS_REGION,

  /** Max uploads per IP per day. Default 2. Set higher for dev/testing. */
  DAILY_UPLOAD_LIMIT: parseInt(process.env.DAILY_UPLOAD_LIMIT, 10) || 2,
};

export default config;
