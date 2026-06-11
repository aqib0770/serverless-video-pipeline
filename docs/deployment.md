# Deployment Guide

Each component has its own README with setup instructions.

## Prerequisites

- AWS account with appropriate IAM permissions
- Node.js 20.x (for Lambda packaging)
- Docker (for building the transcoder image)

## Components

### 1. DynamoDB Table

Create a DynamoDB table (on-demand capacity) with:
- Partition key: `id` (String)
- No sort key

Enable TTL on the `ttl` attribute (optional, for auto-cleanup).

### 2. S3 Buckets

Create two buckets:
- **Uploads bucket** — stores raw videos before transcoding
- **Outputs bucket** — stores HLS segments + thumbnails after transcoding

Configure the uploads bucket to send `ObjectCreated` events to an SQS queue.

### 3. SQS Queue

Create a standard SQS queue. Configure the uploads bucket as an event source.

### 4. Lambda Functions

Three Lambda functions need to be deployed:

| Function | Runtime | Trigger | Source |
|----------|---------|---------|--------|
| `upload` | Node.js 20.x | API Gateway (HTTP API) | `video-api/src/handlers/upload.mjs` |
| `status` | Node.js 20.x | API Gateway (HTTP API) | `video-api/src/handlers/status.mjs` |
| `webhook` | Node.js 20.x | API Gateway (HTTP API) | `video-api/src/handlers/webhook.mjs` |
| `ecs-trigger` | Node.js 20.x | SQS | `ecs-trigger/src/index.mjs` |

Package each by running `npm install && zip -r function.zip .` in the respective directory.

### 5. ECS Fargate (Transcoder)

1. Build the Docker image from `video-transcoder/`:
   ```bash
   cd video-transcoder
   docker build -t video-transcoder .
   ```
2. Push to Amazon ECR.
3. Create an ECS cluster with a Fargate task definition using the image.
4. The `ecs-trigger` Lambda launches tasks with environment overrides for the specific video.

### 6. API Gateway

Create an HTTP API with routes:
- `POST /api/upload` → upload Lambda
- `GET /api/videos/{id}` → status Lambda
- `POST /api/webhook/video-complete` → webhook Lambda

### 7. Environment Variables

Configure these on each Lambda function:

| Variable | Description |
|----------|-------------|
| `TABLE_NAME` | DynamoDB table name |
| `UPLOAD_BUCKET_NAME` | S3 bucket for raw uploads |
| `WEBHOOK_SECRET` | Shared secret for webhook auth |
| `CLOUDFRONT_DOMAIN` | (Optional) CloudFront domain for signed cookies |
| `CLOUDFRONT_KEY_PAIR_ID` | (Optional) CloudFront key pair ID for signed cookies |

The transcoder container needs:
| Variable | Description |
|----------|-------------|
| `FETCH_BUCKET_NAME` | Uploads bucket |
| `KEY` | S3 object key of the video |
| `OUTPUT_BUCKET_NAME` | Outputs bucket |
| `WEBHOOK_URL` | Full webhook endpoint URL |
| `WEBHOOK_SECRET` | Shared secret |
| `VIDEO_ID` | Video UUID |
| `CLOUDFRONT_DOMAIN` | CloudFront domain for HLS URLs |
