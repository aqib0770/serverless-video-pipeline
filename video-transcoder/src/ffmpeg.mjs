/**
 * @module ffmpeg
 * @description FFmpeg wrappers for thumbnail extraction and HLS transcoding.
 *
 * Every FFmpeg invocation is wrapped in a Promise that resolves on exit
 * code 0 and rejects with a descriptive Error on any non-zero exit.
 */

import { spawn } from 'node:child_process';

/**
 * Extract a single thumbnail frame from a video at a random timestamp
 * between 1 and 10 seconds.
 *
 * @param {string} inputPath  – path to the source video file
 * @param {string} outputPath – path where the JPEG thumbnail will be saved
 * @returns {Promise<void>}
 *
 * @example
 * await extractThumbnail('/app/videos/raw.mp4', '/app/outputs/abc/thumbnail.jpg');
 */
export function extractThumbnail(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    // Random timestamp between 1–10 seconds
    const seconds = Math.floor(Math.random() * 10) + 1;
    const timestamp = `00:00:${String(seconds).padStart(2, '0')}`;

    console.log(`🖼  Extracting thumbnail at ${timestamp} → ${outputPath}`);

    const args = [
      '-i', inputPath,
      '-ss', timestamp,
      '-frames:v', '1',
      '-q:v', '2',
      '-update', '1',
      outputPath,
    ];

    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });

    let stderr = '';
    proc.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

    proc.on('close', (code) => {
      if (code === 0) {
        console.log('✅ Thumbnail extracted');
        resolve();
      } else {
        reject(new Error(`ffmpeg thumbnail extraction failed (exit ${code}):\n${stderr}`));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to spawn ffmpeg for thumbnail: ${err.message}`));
    });
  });
}

/**
 * Transcode a video to HLS adaptive bitrate with three renditions:
 * 1080p, 720p, and 480p.
 *
 * Produces a master playlist (`master.m3u8`) and per-rendition playlists
 * with 6-second VOD segments.
 *
 * @param {string} inputPath – path to the source video file
 * @param {string} outputDir – directory where HLS output will be written
 * @returns {Promise<void>}
 *
 * @example
 * await transcodeToHLS('/app/videos/raw.mp4', '/app/outputs/abc');
 */
export function transcodeToHLS(inputPath, outputDir) {
  return new Promise((resolve, reject) => {
    console.log(`🎬 Transcoding to HLS → ${outputDir}`);

    const filterComplex = [
      '[0:v]split=3[v1][v2][v3];',
      '[v1]scale=w=1920:h=1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p[v1out];',
      '[v2]scale=w=1280:h=720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p[v2out];',
      '[v3]scale=w=640:h=480:force_original_aspect_ratio=decrease,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=black,format=yuv420p[v3out]',
    ].join('');

    const args = [
      '-i', inputPath,

      // ── Filter graph: split into 3 scaled + padded streams ────────────
      '-filter_complex', filterComplex,

      // ── 1080p rendition ───────────────────────────────────────────────
      '-map', '[v1out]', '-map', 'a:0',
      '-c:v:0', 'libx264', '-preset', 'medium', '-crf', '20',
      '-b:v:0', '5000k', '-maxrate:v:0', '5350k', '-bufsize:v:0', '7500k',
      '-c:a:0', 'aac', '-b:a:0', '192k',

      // ── 720p rendition ────────────────────────────────────────────────
      '-map', '[v2out]', '-map', 'a:0',
      '-c:v:1', 'libx264', '-preset', 'medium', '-crf', '23',
      '-b:v:1', '2800k', '-maxrate:v:1', '2996k', '-bufsize:v:1', '4200k',
      '-c:a:1', 'aac', '-b:a:1', '128k',

      // ── 480p rendition ────────────────────────────────────────────────
      '-map', '[v3out]', '-map', 'a:0',
      '-c:v:2', 'libx264', '-preset', 'medium', '-crf', '28',
      '-b:v:2', '1400k', '-maxrate:v:2', '1498k', '-bufsize:v:2', '2100k',
      '-c:a:2', 'aac', '-b:a:2', '96k',

      // ── HLS output options ────────────────────────────────────────────
      '-f', 'hls',
      '-hls_time', '6',
      '-hls_playlist_type', 'vod',
      '-hls_flags', 'independent_segments',
      '-var_stream_map', 'v:0,a:0,name:1080p v:1,a:1,name:720p v:2,a:2,name:480p',
      '-hls_segment_filename', `${outputDir}/%v/%03d.ts`,
      '-master_pl_name', 'master.m3u8',
      `${outputDir}/%v/playlist.m3u8`,
    ];

    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });

    // Stream stderr so we can see FFmpeg progress in container logs
    proc.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
    });

    proc.on('close', (code) => {
      if (code === 0) {
        console.log('✅ HLS transcoding complete');
        resolve();
      } else {
        reject(new Error(`ffmpeg HLS transcoding failed with exit code ${code}`));
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Failed to spawn ffmpeg for HLS transcoding: ${err.message}`));
    });
  });
}
