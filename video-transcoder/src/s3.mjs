/**
 * @module s3
 * @description S3 helper utilities for downloading and uploading files.
 *
 * The S3Client is initialised at module level so it is created once per
 * container lifetime and reused across every call.
 */

import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { pipeline } from 'node:stream/promises';
import { createWriteStream, createReadStream } from 'node:fs';
import { readdir, stat, readFile } from 'node:fs/promises';
import path from 'node:path';

import { config } from './config.mjs';

// ── SDK client (module-level for warm-start reuse) ──────────────────────────
const s3 = new S3Client({ region: config.AWS_REGION });

/**
 * Content-type lookup for common HLS / media file extensions.
 * @param {string} filePath
 * @returns {string}
 */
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

/**
 * Download an object from S3 and write it to a local file.
 *
 * S3 GetObject returns a ReadableStream as the Body — we pipe it directly
 * to disk via `node:stream/promises.pipeline` to avoid buffering the
 * entire file in memory.
 *
 * @param {string} bucket  – S3 bucket name
 * @param {string} key     – S3 object key
 * @param {string} localPath – absolute local file path to write to
 * @returns {Promise<void>}
 *
 * @example
 * await downloadFile('raw-uploads', 'videos/abc.mp4', '/app/videos/abc.mp4');
 */
export async function downloadFile(bucket, key, localPath) {
  console.log(`⬇  Downloading s3://${bucket}/${key} → ${localPath}`);

  const { Body } = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );

  // Body is a ReadableStream — pipe it straight to disk
  await pipeline(Body, createWriteStream(localPath));

  console.log(`✅ Download complete: ${localPath}`);
}

/**
 * Recursively collect every file path under a directory.
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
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

/**
 * Upload every file in a local directory tree to S3 under a given prefix.
 *
 * The relative path of each file (from `localDir`) is preserved in the S3
 * key so the directory structure is mirrored in the bucket.
 *
 * @param {string} localDir   – root directory to upload
 * @param {string} bucket     – target S3 bucket
 * @param {string} s3Prefix   – key prefix in S3 (e.g. `hls/<videoId>`)
 * @returns {Promise<void>}
 *
 * @example
 * await uploadDirectory('/app/outputs/abc', 'hls-output', 'hls/abc');
 */
export async function uploadDirectory(localDir, bucket, s3Prefix) {
  console.log(`⬆  Uploading ${localDir} → s3://${bucket}/${s3Prefix}/`);

  const files = await walkDir(localDir);
  console.log(`   Found ${files.length} file(s) to upload`);

  for (const filePath of files) {
    // Preserve directory structure relative to localDir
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
