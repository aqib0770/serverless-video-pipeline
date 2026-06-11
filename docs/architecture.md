# Architecture

## Pipeline Flow

```
Client  ──POST /api/upload──▶  API Gateway  ──▶  Lambda (upload)
                         │                                  │
                         │       ┌──────────────────────────┤
                         │       │ 1. Create DynamoDB record │
                         │       │ 2. Return presigned URL   │
                         ▼       ▼                          ▼
                    DynamoDB                         S3 Upload Bucket
                    (videos)                         ◀── Client uploads
                                                           file
                                                           │
                                                           │ S3 ObjectCreated event
                                                           ▼
                                                      SQS Queue
                                                           │
                                                           ▼
                                                   Lambda (ecs-trigger)
                                                           │
                                                           │ Launch ECS task
                                                           ▼
                                                  ECS Fargate (FFmpeg)
                                                           │
                                              ┌────────────┼────────────┐
                                              │            │            │
                                              ▼            ▼            ▼
                                        S3 Outputs    Webhook      DynamoDB
                                        (HLS +        (Lambda)     (status →
                                        thumbnail)     │           COMPLETED)
                                                       │
                                              ┌────────┘
                                              ▼
                                         Client polls
                                         GET /api/videos/{id}
                                              │
                                              ▼
                                         HLS Player
```

## S3 Bucket Structure

### Uploads Bucket

```
uploads/
└── {videoId}.{ext}
```

### Outputs Bucket

```
hls/
└── {videoId}/
    ├── master.m3u8
    ├── 1080p/
    │   └── segment_*.ts
    ├── 720p/
    │   └── segment_*.ts
    ├── 480p/
    │   └── segment_*.ts
    └── thumb.jpg
```

## DynamoDB Schema

### Table: VideoStream-Videos

| Attribute | Type | Description |
|-----------|------|-------------|
| `id` | String (PK) | UUID |
| `title` | String | User-provided title |
| `fileExtension` | String | Original extension |
| `status` | String | `PROCESSING` or `COMPLETED` |
| `hlsUrl` | String | HLS manifest URL |
| `thumbnailUrl` | String | Thumbnail URL |
| `createdAt` | String | ISO-8601 timestamp |
| `updatedAt` | String | ISO-8601 timestamp |
| `ttl` | Number | Epoch seconds (auto-expire) |
