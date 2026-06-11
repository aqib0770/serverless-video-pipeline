# API Reference

All endpoints are served through API Gateway (HTTP API).

## POST `/api/upload`

Initiate a video upload. Returns a presigned S3 URL you can use to upload the file directly.

### Request

```json
{
  "title": "My Video",
  "fileExtension": "mp4"
}
```

Allowed extensions: `mp4`, `mov`, `avi`, `mkv`, `webm`, `wmv`, `flv`

### Response (201)

```json
{
  "videoId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "presignedUrl": "https://..."
}
```

### Example

```bash
API_BASE="https://your-api-gateway-url.execute-api.region.amazonaws.com"

# 1. Request upload URL
curl -s "$API_BASE/api/upload" \
  -H "Content-Type: application/json" \
  -d '{"title":"Demo","fileExtension":"mp4"}' \
  | tee /tmp/upload.json

# 2. Upload video file directly to S3
VIDEO_ID=$(jq -r '.videoId' /tmp/upload.json)
UPLOAD_URL=$(jq -r '.presignedUrl' /tmp/upload.json)
curl -X PUT -T "my-video.mp4" "$UPLOAD_URL"
```

---

## GET `/api/videos/{id}`

Poll the processing status of a video.

### Response (processing)

```json
{
  "id": "a1b2c3d4-...",
  "title": "My Video",
  "status": "PROCESSING",
  "hlsUrl": null,
  "thumbnailUrl": null,
  "createdAt": "2026-06-01T12:00:00.000Z"
}
```

### Response (completed)

```json
{
  "id": "a1b2c3d4-...",
  "title": "My Video",
  "status": "COMPLETED",
  "hlsUrl": "https://d1234.cloudfront.net/hls/a1b2c3d4/master.m3u8",
  "thumbnailUrl": "https://d1234.cloudfront.net/hls/a1b2c3d4/thumb.jpg",
  "createdAt": "2026-06-01T12:00:00.000Z"
}
```

### Example

```bash
curl -s "$API_BASE/api/videos/$VIDEO_ID" | jq .
```

---

## POST `/api/webhook/video-complete`

Internal endpoint called by the transcoding container after processing completes.

### Request

```json
{
  "videoId": "a1b2c3d4-...",
  "hlsUrl": "https://...",
  "thumbnailUrl": "https://..."
}
```

Requires the `x-webhook-secret` header matching the `WEBHOOK_SECRET` environment variable.
