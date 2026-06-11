const config = {
  TABLE_NAME: process.env.TABLE_NAME,
  UPLOAD_BUCKET_NAME: process.env.UPLOAD_BUCKET_NAME,
  WEBHOOK_SECRET: process.env.WEBHOOK_SECRET,
  CLOUDFRONT_DOMAIN: process.env.CLOUDFRONT_DOMAIN ?? null,
  CLOUDFRONT_KEY_PAIR_ID: process.env.CLOUDFRONT_KEY_PAIR_ID ?? null,
  AWS_REGION: process.env.AWS_REGION,
};

export default config;
