# Serverless Video Processing Pipeline

A fully serverless video processing pipeline on AWS. Upload a video via a presigned URL, transcode it to multi-bitrate HLS with FFmpeg on ECS Fargate, and stream the output.

## Architecture

```
Client  ──POST /api/upload──▶  API Gateway  ──▶  Lambda (upload)
                         │                                  │
                         ▼                                  ▼
                    DynamoDB                          S3 Upload Bucket
                    (videos)                          ◀── Client uploads
                                                           │
                                                           │ S3 ObjectCreated
                                                           ▼
                                                      SQS Queue
                                                           │
                                                           ▼
                                                   Lambda (ecs-trigger)
                                                           │
                                                           ▼
                                                  ECS Fargate (FFmpeg)
                                                           │
                                              ┌────────────┼────────────┐
                                              ▼            ▼            ▼
                                        S3 Outputs    Webhook      DynamoDB
                                        (HLS +        (Lambda)     (status →
                                        thumbnail)     │           COMPLETED)
                                                       ▼
                                              Client polls
                                              GET /api/videos/{id}
                                                       │
                                                       ▼
                                                  HLS Player
```

### Flow

1. Client calls `POST /api/upload` → Lambda creates a DynamoDB record and returns a presigned S3 upload URL.
2. Client uploads the video file directly to S3 via the presigned URL.
3. S3 emits an `ObjectCreated` event to SQS.
4. SQS triggers the ECS-trigger Lambda, which launches an ECS Fargate task.
5. The Fargate task runs FFmpeg to transcode the video into multi-bitrate HLS (480p, 720p, 1080p) and extract a thumbnail.
6. Transcoded output is written to the S3 outputs bucket.
7. The container calls the webhook endpoint, which updates the DynamoDB record with playback URLs.
8. Client polls `GET /api/videos/{id}` until status is `COMPLETED`, then plays the HLS stream.

## Project Structure

```
├── video-api/              # Lambda functions: upload, status, webhook
├── ecs-trigger/            # Lambda: SQS → ECS Fargate launcher
├── video-transcoder/       # Docker container: FFmpeg transcoding
├── docs/                   # API reference, architecture, deployment
├── examples/               # Usage examples (curl scripts)
└── LICENSE                 # MIT
```

## Quick Start

See [docs/deployment.md](docs/deployment.md) for deployment instructions and [docs/api.md](docs/api.md) for API usage.

## Components

| Component | Description |
|-----------|-------------|
| `video-api/` | Three Lambda handlers: upload (presigned URL generation), status (polling), webhook (completion callback) |
| `ecs-trigger/` | Lambda that parses S3/SQS events and launches ECS tasks |
| `video-transcoder/` | Docker container with FFmpeg that produces multi-bitrate HLS + thumbnails |

## Tech Stack

| Layer | Technology |
|-------|------------|
| Runtime | Node.js 20.x |
| AWS SDK | AWS SDK for JavaScript v3 |
| Transcoding | FFmpeg (Docker) |
| Compute | Lambda + ECS Fargate |
| Storage | S3 + DynamoDB |
| Queue | SQS |
| API | API Gateway (HTTP API) |
| CDN | CloudFront (optional) |

## License

MIT — see [LICENSE](LICENSE).
