import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { pipeline } from 'node:stream/promises';
import { createWriteStream, createReadStream } from 'node:fs';
import { readdir, stat, readFile } from 'node:fs/promises';
import path from 'node:path';

import { config } from './config.mjs';

const s3 = new S3Client({ region: config.AWS_REGION });

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const types = {
    '.m3u8': 'application/x-mpegURL',
    '.ts': 'video/MP2T',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
  };
  return types[ext] || 'application/octet-stream';
}

export async function downloadFile(bucket, key, localPath) {
  console.log(`⬇  Downloading s3://${bucket}/${key} → ${localPath}`);

  const { Body } = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );

  await pipeline(Body, createWriteStream(localPath));

  console.log(`✅ Download complete: ${localPath}`);
}

async function walkDir(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkDir(fullPath)));
    } else {
      files.push(fullPath);
    }
  }

  return files;
}

export async function uploadDirectory(localDir, bucket, s3Prefix) {
  console.log(`⬆  Uploading ${localDir} → s3://${bucket}/${s3Prefix}/`);

  const files = await walkDir(localDir);
  console.log(`   Found ${files.length} file(s) to upload`);

  for (const filePath of files) {
    const relativePath = path.relative(localDir, filePath);
    const s3Key = `${s3Prefix}/${relativePath}`;
    const contentType = getContentType(filePath);

    const body = await readFile(filePath);

    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: s3Key,
        Body: body,
        ContentType: contentType,
      }),
    );

    console.log(`   📤 ${s3Key} (${contentType})`);
  }

  console.log(`✅ Upload complete: ${files.length} file(s)`);
}
