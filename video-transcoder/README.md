# Video Transcoder

Docker container for the **VideoStream** serverless video processing pipeline. Runs on **ECS Fargate**, processes exactly one video, and then exits.

## What it does

1. **Downloads** the raw uploaded video from an S3 bucket.
2. **Extracts** a JPEG thumbnail at a random timestamp (1–10 s).
3. **Transcodes** the video to **HLS adaptive bitrate** with three renditions:
   - **1080p** — 5 000 kbps video / 192 kbps audio
   - **720p** — 2 800 kbps video / 128 kbps audio
   - **480p** — 1 400 kbps video / 96 kbps audio
4. **Uploads** the HLS output (master playlist, per-rendition playlists, `.ts` segments, and thumbnail) to a separate S3 bucket.
5. **Notifies** the API via a webhook with the CloudFront URLs for the master playlist and thumbnail.

## Environment Variables

| Variable           | Description                                         | Example                                      |
| ------------------ | --------------------------------------------------- | -------------------------------------------- |
| `FETCH_BUCKET_NAME`  | S3 bucket containing the raw upload                | `videostream-raw-uploads`                    |
| `OUTPUT_BUCKET_NAME` | S3 bucket for HLS output                           | `videostream-hls-output`                     |
| `KEY`                | S3 object key of the raw video                     | `uploads/abc123/video.mp4`                   |
| `CLOUDFRONT_DOMAIN`  | CloudFront distribution domain (no protocol)       | `d1234abcdef.cloudfront.net`                 |
| `WEBHOOK_URL`        | API endpoint to notify on completion               | `https://api.example.com/webhooks/transcode` |
| `WEBHOOK_SECRET`     | Shared secret for webhook authentication           | `super-secret-token`                         |
| `VIDEO_ID`           | Unique identifier for this video                   | `vid_abc123`                                 |
| `AWS_REGION`         | AWS region (set automatically by ECS)              | `ap-south-1`                                 |

## Build

```bash
docker build -t video-transcoder .
```

## Run locally (for testing)

```bash
docker run --rm \
  -e FETCH_BUCKET_NAME="my-raw-bucket" \
  -e OUTPUT_BUCKET_NAME="my-hls-bucket" \
  -e KEY="uploads/test/sample.mp4" \
  -e CLOUDFRONT_DOMAIN="d1234abcdef.cloudfront.net" \
  -e WEBHOOK_URL="http://host.docker.internal:3000/api/webhooks/transcode" \
  -e WEBHOOK_SECRET="dev-secret" \
  -e VIDEO_ID="test-video-001" \
  -e AWS_REGION="ap-south-1" \
  -e AWS_ACCESS_KEY_ID="$AWS_ACCESS_KEY_ID" \
  -e AWS_SECRET_ACCESS_KEY="$AWS_SECRET_ACCESS_KEY" \
  video-transcoder
```

> **Note:** When running locally you must pass valid AWS credentials. On ECS Fargate the task role provides credentials automatically.

## Push to ECR

```bash
# Authenticate Docker with ECR
aws ecr get-login-password --region ap-south-1 | \
  docker login --username AWS --password-stdin <ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com

# Tag & push
docker tag video-transcoder:latest <ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/video-transcoder:latest
docker push <ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/video-transcoder:latest
```

## Project Structure

```
video-transcoder/
├── Dockerfile
├── .dockerignore
├── package.json
├── README.md
└── src/
    ├── config.mjs    # Environment variable configuration
    ├── ffmpeg.mjs     # FFmpeg thumbnail & HLS transcoding wrappers
    ├── index.mjs      # Main orchestrator (entry point)
    └── s3.mjs         # S3 download / upload helpers
```
