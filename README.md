# VideoStream — Serverless Video Processing Pipeline

A fully serverless video processing pipeline built on AWS. Users upload videos via a
presigned URL, which triggers an automated transcoding workflow that converts the video
into multi-bitrate HLS streams using FFmpeg on ECS Fargate, then serves the output
through CloudFront. All resources auto-clean after a configurable TTL.

---

## Architecture

```
┌────────────┐     ┌──────────────────┐     ┌──────────────┐
│   Client   │────▶│  API Gateway     │────▶│   Lambda     │
│            │     │  (HTTP API)      │     │  (upload)    │
└────────────┘     └──────────────────┘     └──────┬───────┘
                                                   │
                                 ┌─────────────────┼─────────────────┐
                                 │ 1. Create record │ 2. Presigned URL│
                                 ▼                  ▼                 │
                          ┌────────────┐     ┌──────────────┐        │
                          │  DynamoDB  │     │  S3 Uploads  │        │
                          │  (videos)  │     │  Bucket      │◀───────┘
                          └────────────┘     └──────┬───────┘  Client
                                                    │          uploads
                                                    │          file
                                                    ▼
                                             ┌──────────────┐
                                             │  SQS Queue   │
                                             │  (events)    │
                                             └──────┬───────┘
                                                    │
                                                    ▼
                                             ┌──────────────┐
                                             │   Lambda     │
                                             │  (ecs-      │
                                             │   trigger)   │
                                             └──────┬───────┘
                                                    │
                                                    ▼
                                             ┌──────────────┐
                                             │  ECS Fargate │
                                             │  (FFmpeg     │
                                             │   transcode) │
                                             └──────┬───────┘
                                                    │
                                    ┌───────────────┼───────────────┐
                                    ▼                               ▼
                             ┌──────────────┐              ┌──────────────┐
                             │  S3 Outputs  │              │  Webhook     │
                             │  Bucket      │              │  (Lambda)    │
                             └──────┬───────┘              └──────┬───────┘
                                    │                             │
                                    ▼                             ▼
                             ┌──────────────┐              ┌────────────┐
                             │  CloudFront  │              │  DynamoDB  │
                             │  (CDN)       │              │  (update)  │
                             └──────────────┘              └────────────┘
```

### Flow Summary

1. Client calls `POST /api/upload` → Lambda creates a DynamoDB record and returns a
   presigned S3 upload URL.
2. Client uploads the video file directly to S3 via the presigned URL.
3. S3 emits an `ObjectCreated` event to SQS.
4. SQS triggers the ECS-trigger Lambda, which launches an ECS Fargate task.
5. The Fargate task runs FFmpeg to transcode the video into multi-bitrate HLS.
6. Transcoded output is written to the S3 outputs bucket.
7. The container calls the webhook endpoint, which updates the DynamoDB record with the
   CloudFront playback URL.
8. Client polls `GET /api/videos/{id}` until status is `completed`, then plays the HLS
   stream via CloudFront.

---

## Project Structure

```
Video-Processing-Pipeline/
├── video-api/                  # Lambda functions for the REST API
│   ├── src/
│   │   ├── handlers/
│   │   │   ├── upload.mjs      # POST /api/upload
│   │   │   ├── status.mjs      # GET /api/videos/{id}
│   │   │   └── webhook.mjs     # POST /api/webhook/video-complete
│   │   └── lib/
│   │       └── dynamodb.mjs    # Shared DynamoDB client & helpers
│   └── package.json
│
├── ecs-trigger/                # Lambda: SQS → ECS Fargate launcher
│   ├── src/
│   │   └── index.mjs           # SQS event handler
│   └── package.json
│
├── video-transcoder/           # Docker container: FFmpeg transcoding
│   ├── src/
│   │   └── transcode.sh        # FFmpeg transcoding script
│   ├── Dockerfile
│   └── package.json
│
├── docs/
│   └── aws-setup-guide.md      # Step-by-step AWS Console setup
│
└── README.md                   # ← You are here
```

---

## Quick Start

> **Full setup instructions** → [docs/aws-setup-guide.md](docs/aws-setup-guide.md)

The setup guide walks you through creating every AWS resource in the correct order using
the AWS Management Console.

---

## API Endpoints

All endpoints are served through **API Gateway (HTTP API)**.

| Method | Path                              | Description                             |
| ------ | --------------------------------- | --------------------------------------- |
| POST   | `/api/upload`                     | Initiate a video upload                 |
| GET    | `/api/videos/{id}`                | Poll video processing status            |
| POST   | `/api/webhook/video-complete`     | Transcode completion callback (internal)|

### POST `/api/upload`

**Request body:**

```json
{
  "title": "My Video",
  "fileExtension": "mp4"
}
```

**Response:**

```json
{
  "videoId": "a1b2c3d4-e5f6-...",
  "uploadUrl": "https://videostream-uploads.s3.amazonaws.com/uploads/...",
  "statusUrl": "/api/videos/a1b2c3d4-e5f6-..."
}
```

### GET `/api/videos/{id}`

**Response (processing):**

```json
{
  "id": "a1b2c3d4-e5f6-...",
  "title": "My Video",
  "status": "processing"
}
```

**Response (completed):**

```json
{
  "id": "a1b2c3d4-e5f6-...",
  "title": "My Video",
  "status": "completed",
  "playbackUrl": "https://d1234abcd.cloudfront.net/hls/a1b2c3d4/master.m3u8"
}
```

### POST `/api/webhook/video-complete`

> ⚠️ Internal endpoint — called by the ECS transcoder container, not by clients.

**Request body:**

```json
{
  "videoId": "a1b2c3d4-e5f6-...",
  "status": "completed",
  "playbackUrl": "https://d1234abcd.cloudfront.net/hls/a1b2c3d4/master.m3u8",
  "secret": "WEBHOOK_SECRET"
}
```

---

## Components Overview

### `video-api/`

Three Lambda function handlers that make up the REST API. Built with Node.js 20.x and
AWS SDK v3. The upload handler generates presigned S3 URLs, the status handler reads
from DynamoDB, and the webhook handler validates a shared secret before updating the
video record.

### `ecs-trigger/`

A Lambda function triggered by SQS that parses the S3 event notification and launches
an ECS Fargate task with the correct environment variables (input bucket, output bucket,
video ID, etc.).

### `video-transcoder/`

A Docker container that runs on ECS Fargate. It downloads the uploaded video from S3,
uses FFmpeg to transcode it into multiple HLS renditions (360p, 720p, 1080p), uploads
the output to S3, and calls the webhook to signal completion.

---

## Tech Stack

| Layer          | Technology                                    |
| -------------- | --------------------------------------------- |
| Runtime        | Node.js 20.x                                 |
| AWS SDK        | AWS SDK for JavaScript v3 (modular imports)   |
| Transcoding    | FFmpeg (inside Docker)                        |
| Containerisation | Docker on ECS Fargate                       |
| CDN            | Amazon CloudFront                             |
| Database       | Amazon DynamoDB (on-demand)                   |
| Queue          | Amazon SQS                                    |
| API            | Amazon API Gateway (HTTP API)                 |
| Storage        | Amazon S3                                     |

---

## Auto-Cleanup

All data is **ephemeral by design** — this is a demo/processing pipeline, not permanent
storage.

| Resource   | Mechanism              | TTL               |
| ---------- | ---------------------- | ------------------ |
| DynamoDB   | TTL attribute (`ttl`)  | **2 hours**        |
| S3 Uploads | Lifecycle rule         | **1 day**          |
| S3 Outputs | Lifecycle rule         | **1 day**          |

---

## Rate Limiting

To prevent abuse, the upload endpoint enforces a rate limit of **2 videos per IP
address per day**. This is implemented by querying the
`uploaderIp-createdAt-index` GSI on the DynamoDB table to count recent uploads
from the same IP.

---

## License

This project is provided as-is for educational and demonstration purposes.
