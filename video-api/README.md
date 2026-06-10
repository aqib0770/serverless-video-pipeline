# video-api

Serverless API layer for the **VideoStream** video processing pipeline. Provides three AWS Lambda handlers behind API Gateway:

| Endpoint | Method | Description |
|---|---|---|
| `/api/upload` | POST | Validate input, rate-limit, create a DynamoDB record, return a pre-signed S3 PUT URL |
| `/api/videos/{id}` | GET | Retrieve video metadata and current processing status |
| `/api/webhook/video-complete` | POST | Called by the transcoding pipeline to mark a video as completed |

---

## Environment Variables

| Variable | Description | Example |
|---|---|---|
| `TABLE_NAME` | DynamoDB table for video metadata | `VideoStream-Videos` |
| `UPLOAD_BUCKET_NAME` | S3 bucket for raw video uploads | `videostream-uploads-prod` |
| `WEBHOOK_SECRET` | Shared secret for authenticating webhook calls | `super-secret-key-123` |
| `CLOUDFRONT_DOMAIN` | CloudFront distribution domain | `d1234abcdef.cloudfront.net` |
| `AWS_REGION` | AWS region (set automatically by the Lambda runtime) | `us-east-1` |

---

## Getting Started

### Install dependencies

```bash
npm install
```

### Create a deployment zip

```bash
zip -r video-api.zip . -x '*.git*' 'node_modules/.cache/*'
```

---

## DynamoDB Table Schema

| Attribute | Type | Description |
|---|---|---|
| `id` | String (PK) | UUID generated on upload |
| `title` | String | User-provided video title |
| `uploaderIp` | String | Requester IP address |
| `fileExtension` | String | Original file extension |
| `status` | String | `PROCESSING` or `COMPLETED` |
| `hlsUrl` | String | HLS manifest URL (set on completion) |
| `thumbnailUrl` | String | Thumbnail image URL (set on completion) |
| `createdAt` | String | ISO-8601 creation timestamp |
| `updatedAt` | String | ISO-8601 last-update timestamp |
| `ttl` | Number | Unix epoch seconds (auto-expire after 2 hours) |

**GSI:** `uploaderIp-createdAt-index` — partition key `uploaderIp`, sort key `createdAt`

---

## Example Lambda Test Events

### POST /api/upload

```json
{
  "httpMethod": "POST",
  "path": "/api/upload",
  "headers": {
    "Content-Type": "application/json"
  },
  "requestContext": {
    "identity": {
      "sourceIp": "203.0.113.42"
    }
  },
  "body": "{\"title\":\"My Awesome Video\",\"fileExtension\":\"mp4\"}"
}
```

**Expected response (201):**

```json
{
  "videoId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "presignedUrl": "https://videostream-uploads-prod.s3.amazonaws.com/uploads/a1b2c3d4...?X-Amz-..."
}
```

### GET /api/videos/{id}

```json
{
  "httpMethod": "GET",
  "path": "/api/videos/a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "pathParameters": {
    "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
  },
  "requestContext": {
    "identity": {
      "sourceIp": "203.0.113.42"
    }
  }
}
```

**Expected response (200):**

```json
{
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "title": "My Awesome Video",
  "status": "PROCESSING",
  "hlsUrl": null,
  "thumbnailUrl": null,
  "createdAt": "2026-05-30T19:30:00.000Z"
}
```

### POST /api/webhook/video-complete

```json
{
  "httpMethod": "POST",
  "path": "/api/webhook/video-complete",
  "headers": {
    "Content-Type": "application/json",
    "x-webhook-secret": "super-secret-key-123"
  },
  "body": "{\"videoId\":\"a1b2c3d4-e5f6-7890-abcd-ef1234567890\",\"hlsUrl\":\"https://d1234abcdef.cloudfront.net/videos/a1b2c3d4/master.m3u8\",\"thumbnailUrl\":\"https://d1234abcdef.cloudfront.net/videos/a1b2c3d4/thumb.jpg\"}"
}
```

**Expected response (200):**

```json
{
  "message": "Video status updated successfully"
}
```

---

## Project Structure

```
video-api/
├── package.json
├── README.md
└── src/
    ├── config.mjs              # Centralised environment config
    ├── handlers/
    │   ├── upload.mjs          # POST /api/upload
    │   ├── status.mjs          # GET /api/videos/{id}
    │   └── webhook.mjs         # POST /api/webhook/video-complete
    └── lib/
        ├── dynamo.mjs          # DynamoDB data-access layer
        ├── response.mjs        # HTTP response helpers
        └── s3.mjs              # S3 pre-signed URL helper
```
