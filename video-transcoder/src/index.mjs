import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { config } from './config.mjs';
import { downloadFile, uploadDirectory } from './s3.mjs';
import { extractThumbnail, transcodeToHLS } from './ffmpeg.mjs';

const VIDEO_DIR = '/app/videos';
const OUTPUT_DIR = `/app/outputs/${config.VIDEO_ID}`;
const LOCAL_INPUT_PATH = path.join(VIDEO_DIR, path.basename(config.KEY));
const THUMBNAIL_PATH = path.join(OUTPUT_DIR, 'thumbnail.jpg');

async function main() {
  const { FETCH_BUCKET_NAME, OUTPUT_BUCKET_NAME, KEY, CLOUDFRONT_DOMAIN, WEBHOOK_URL, WEBHOOK_SECRET, VIDEO_ID } = config;

  console.log('─'.repeat(60));
  console.log(`🚀 Video Transcoder started`);
  console.log(`   Video ID : ${VIDEO_ID}`);
  console.log(`   S3 Key   : ${KEY}`);
  console.log('─'.repeat(60));

  console.log('\n📁 Creating working directories…');
  await mkdir(VIDEO_DIR, { recursive: true });
  await mkdir(`${OUTPUT_DIR}/1080p`, { recursive: true });
  await mkdir(`${OUTPUT_DIR}/720p`, { recursive: true });
  await mkdir(`${OUTPUT_DIR}/480p`, { recursive: true });
  console.log('✅ Directories ready');

  console.log('\n📥 Step 1/5 — Downloading raw video…');
  await downloadFile(FETCH_BUCKET_NAME, KEY, LOCAL_INPUT_PATH);

  console.log('\n🖼  Step 2/5 — Extracting thumbnail…');
  await extractThumbnail(LOCAL_INPUT_PATH, THUMBNAIL_PATH);

  console.log('\n🎬 Step 3/5 — Transcoding to HLS (1080p / 720p / 480p)…');
  await transcodeToHLS(LOCAL_INPUT_PATH, OUTPUT_DIR);

  console.log('\n⬆  Step 4/5 — Uploading HLS output to S3…');
  const s3Prefix = `hls/${VIDEO_ID}`;
  await uploadDirectory(OUTPUT_DIR, OUTPUT_BUCKET_NAME, s3Prefix);

  console.log('\n📡 Step 5/5 — Sending webhook notification…');
  const webhookPayload = {
    videoId: VIDEO_ID,
    hlsUrl: `https://${CLOUDFRONT_DOMAIN}/hls/${VIDEO_ID}/master.m3u8`,
    thumbnailUrl: `https://${CLOUDFRONT_DOMAIN}/hls/${VIDEO_ID}/thumbnail.jpg`,
  };

  const response = await fetch(WEBHOOK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-webhook-secret': WEBHOOK_SECRET,
    },
    body: JSON.stringify(webhookPayload),
  });

  if (response.ok) {
    console.log(`✅ Webhook succeeded — ${response.status} ${response.statusText}`);
  } else {
    const body = await response.text().catch(() => '(no body)');
    console.error(`⚠️  Webhook returned ${response.status}: ${body}`);
  }

  console.log('\n' + '─'.repeat(60));
  console.log('🎉 Video transcoding pipeline complete!');
  console.log('─'.repeat(60));

  process.exit(0);
}

main().catch((err) => {
  console.error('\n💥 Fatal error in transcoding pipeline:');
  console.error(err);
  process.exit(1);
});
