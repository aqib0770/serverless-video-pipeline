import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import config from '../config.mjs';

const s3Client = new S3Client({ region: config.AWS_REGION });

export async function generatePresignedPutUrl(key, contentType) {
  const command = new PutObjectCommand({
    Bucket: config.UPLOAD_BUCKET_NAME,
    Key: key,
    ContentType: contentType,
  });

  return getSignedUrl(s3Client, command, { expiresIn: 900 });
}
