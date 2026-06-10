# AWS Setup Guide — VideoStream Serverless Video Processing Pipeline

This guide walks you through manually configuring every AWS resource needed for the
VideoStream pipeline using the **AWS Management Console**. Follow the steps in order —
later steps reference resources created in earlier ones.

> **Prerequisites**
>
> - An AWS account with Administrator access
> - AWS CLI v2 installed and configured (`aws configure`)
> - Docker installed locally (for building the transcoder image)
> - A test `.mp4` video file for end-to-end testing

---

## Table of Contents

1. [S3 Buckets](#step-1-s3-buckets)
2. [DynamoDB Table](#step-2-dynamodb-table)
3. [IAM Roles](#step-3-iam-roles)
4. [ECR Repository & Docker Image](#step-4-ecr-repository--docker-image)
5. [SQS Queue](#step-5-sqs-queue)
6. [ECS Cluster & Task Definition](#step-6-ecs-cluster--task-definition)
7. [Lambda Functions](#step-7-lambda-functions)
8. [CloudFront Distribution](#step-8-cloudfront-distribution)
9. [API Gateway](#step-9-api-gateway)
10. [VPC & Networking for ECS](#step-10-vpc--networking-for-ecs)
11. [Testing](#step-11-testing)

---

## Step 1: S3 Buckets

You need two buckets — one for raw uploads and one for transcoded HLS output.

### 1-A. Create `videostream-uploads`

1. Open **S3** → **Create bucket**.
2. **Bucket name**: `videostream-uploads` (must be globally unique — append your
   account ID or a short suffix if needed).
3. **AWS Region**: `ap-south-1` (Mumbai) — or whichever region you prefer. Use the
   **same region** for every resource in this guide.
4. **Block all public access**: ✅ **Yes** — keep every checkbox checked.
5. Leave all other defaults and click **Create bucket**.

#### CORS Configuration

1. Open the bucket → **Permissions** tab → **Cross-origin resource sharing (CORS)** →
   **Edit**.
2. Paste the following and save:

```json
[
  {
    "AllowedHeaders": ["*"],
    "AllowedMethods": ["PUT"],
    "AllowedOrigins": ["*"],
    "ExposeHeaders": ["ETag"]
  }
]
```

> This allows browsers to upload directly to S3 via presigned URLs.

#### Lifecycle Rule

1. **Management** tab → **Create lifecycle rule**.
2. **Rule name**: `delete-uploads-after-1-day`
3. **Prefix filter**: `uploads/`
4. **Lifecycle rule actions**: check **Expire current versions of objects**.
5. **Days after creation**: `1`
6. Save.

#### Event Notification (configure after Step 5)

You will come back here after creating the SQS queue in
[Step 5](#step-5-sqs-queue) to add an event notification.

---

### 1-B. Create `videostream-outputs`

1. **S3** → **Create bucket**.
2. **Bucket name**: `videostream-outputs`
3. **AWS Region**: same as above.
4. **Block all public access**: ❌ **Uncheck "Block all public access"** and
   acknowledge the warning. CloudFront OAC needs access to this bucket.
5. Create the bucket.

#### Lifecycle Rule

1. **Management** tab → **Create lifecycle rule**.
2. **Rule name**: `delete-hls-after-1-day`
3. **Prefix filter**: `hls/`
4. **Lifecycle rule actions**: check **Expire current versions of objects**.
5. **Days after creation**: `1`
6. Save.

#### Bucket Policy (configure after Step 8)

After creating the CloudFront distribution in [Step 8](#step-8-cloudfront-distribution),
come back here and add the following bucket policy. Replace the placeholders:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowCloudFrontServicePrincipal",
      "Effect": "Allow",
      "Principal": {
        "Service": "cloudfront.amazonaws.com"
      },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::videostream-outputs/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "arn:aws:cloudfront::ACCOUNT_ID:distribution/DISTRIBUTION_ID"
        }
      }
    }
  ]
}
```

> Replace `ACCOUNT_ID` with your 12-digit AWS account ID and `DISTRIBUTION_ID` with
> the CloudFront distribution ID from Step 8.

---

## Step 2: DynamoDB Table

1. Open **DynamoDB** → **Create table**.
2. **Table name**: `videostream-videos`
3. **Partition key**: `id` (String)
4. **Sort key**: leave empty.
5. **Table settings**: choose **Customize settings**.
6. **Read/write capacity settings**: select **On-demand**.
7. Click **Create table**.

### Enable TTL

1. Open the table → **Additional settings** tab → **Time to Live (TTL)** → **Turn on**.
2. **TTL attribute name**: `ttl`
3. Save.

### Create Global Secondary Index (GSI)

1. Open the table → **Indexes** tab → **Create index**.
2. **Partition key**: `uploaderIp` (String)
3. **Sort key**: `createdAt` (String)
4. **Index name**: `uploaderIp-createdAt-index`
5. **Projected attributes**: **All**
6. Click **Create index** and wait for the status to become **Active**.

---

## Step 3: IAM Roles

Create **4 IAM roles**. For each role, go to **IAM** → **Roles** → **Create role**.

---

### Role 1: `videostream-lambda-api-role`

> Used by the 3 API Lambda functions (upload, status, webhook).

**Trust policy** — Select **AWS service** → **Lambda**.

**Managed policies — attach these:**

- `AWSLambdaBasicExecutionRole`

**Inline policy** — create after the role is created. Name it
`videostream-lambda-api-policy`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DynamoDBAccess",
      "Effect": "Allow",
      "Action": [
        "dynamodb:PutItem",
        "dynamodb:GetItem",
        "dynamodb:UpdateItem",
        "dynamodb:Query"
      ],
      "Resource": [
        "arn:aws:dynamodb:REGION:ACCOUNT_ID:table/videostream-videos",
        "arn:aws:dynamodb:REGION:ACCOUNT_ID:table/videostream-videos/index/uploaderIp-createdAt-index"
      ]
    },
    {
      "Sid": "S3UploadAccess",
      "Effect": "Allow",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::videostream-uploads/*"
    }
  ]
}
```

> Replace `REGION` and `ACCOUNT_ID` in every ARN throughout this guide.

---

### Role 2: `videostream-lambda-ecs-trigger-role`

> Used by the SQS-triggered Lambda that launches ECS tasks.

**Trust policy** — Select **AWS service** → **Lambda**.

**Managed policies — attach these:**

- `AWSLambdaBasicExecutionRole`
- `AWSLambdaSQSQueueExecutionRole`

**Inline policy** — name it `videostream-lambda-ecs-trigger-policy`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ECSRunTask",
      "Effect": "Allow",
      "Action": "ecs:RunTask",
      "Resource": "arn:aws:ecs:REGION:ACCOUNT_ID:task-definition/videostream-transcoder:*"
    },
    {
      "Sid": "PassRole",
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": [
        "arn:aws:iam::ACCOUNT_ID:role/videostream-ecs-task-execution-role",
        "arn:aws:iam::ACCOUNT_ID:role/videostream-ecs-task-role"
      ]
    }
  ]
}
```

---

### Role 3: `videostream-ecs-task-execution-role`

> Used by ECS/Fargate to pull the container image and push logs.

**Trust policy** — Select **AWS service** → **Elastic Container Service** →
**Elastic Container Service Task** (`ecs-tasks.amazonaws.com`).

**Managed policies — attach:**

- `AmazonECSTaskExecutionRolePolicy`

No inline policy needed.

---

### Role 4: `videostream-ecs-task-role`

> The runtime permissions the container code uses (S3 read/write).

**Trust policy** — Select **AWS service** → **Elastic Container Service** →
**Elastic Container Service Task** (`ecs-tasks.amazonaws.com`).

**Inline policy** — name it `videostream-ecs-task-policy`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "S3GetUploads",
      "Effect": "Allow",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::videostream-uploads/*"
    },
    {
      "Sid": "S3PutOutputs",
      "Effect": "Allow",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::videostream-outputs/*"
    }
  ]
}
```

---

## Step 4: ECR Repository & Docker Image

### Create the ECR Repository

1. Open **Elastic Container Registry** → **Repositories** → **Create repository**.
2. **Repository name**: `videostream-transcoder`
3. **Image tag mutability**: Mutable (default).
4. **Scan on push**: optional.
5. Click **Create repository**.
6. Copy the **Repository URI** — you will need it for the task definition.

### Build & Push the Docker Image

Run these commands from the project root. Replace `REGION` and `ACCOUNT_ID`:

```bash
# Authenticate Docker with ECR
aws ecr get-login-password --region REGION | \
  docker login --username AWS --password-stdin ACCOUNT_ID.dkr.ecr.REGION.amazonaws.com

# Build the image
docker build -t videostream-transcoder ./video-transcoder

# Tag for ECR
docker tag videostream-transcoder:latest \
  ACCOUNT_ID.dkr.ecr.REGION.amazonaws.com/videostream-transcoder:latest

# Push to ECR
docker push ACCOUNT_ID.dkr.ecr.REGION.amazonaws.com/videostream-transcoder:latest
```

> **Tip**: If you are on an ARM-based machine (e.g., Apple Silicon), add
> `--platform linux/amd64` to the `docker build` command so the image runs on
> Fargate's x86 instances.

---

## Step 5: SQS Queue

1. Open **SQS** → **Create queue**.
2. **Type**: Standard.
3. **Name**: `videostream-upload-events`
4. **Visibility timeout**: `300` seconds (5 minutes).
   > This must be longer than the ECS-trigger Lambda timeout (60 s) to prevent
   > duplicate processing.
5. Leave other defaults.
6. Click **Create queue**.

### Access Policy

Edit the queue's **Access policy** to allow the S3 uploads bucket to send messages:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowS3ToSendMessage",
      "Effect": "Allow",
      "Principal": {
        "Service": "s3.amazonaws.com"
      },
      "Action": "sqs:SendMessage",
      "Resource": "arn:aws:sqs:REGION:ACCOUNT_ID:videostream-upload-events",
      "Condition": {
        "ArnEquals": {
          "aws:SourceArn": "arn:aws:s3:::videostream-uploads"
        }
      }
    }
  ]
}
```

### Configure S3 Event Notification (back to Step 1)

1. Go back to the **videostream-uploads** bucket.
2. **Properties** tab → **Event notifications** → **Create event notification**.
3. **Event name**: `upload-created`
4. **Prefix**: `uploads/`
5. **Event types**: check `s3:ObjectCreated:*` (All object create events).
6. **Destination**: **SQS queue** → select `videostream-upload-events`.
7. Save.

---

## Step 6: ECS Cluster & Task Definition

### Create the ECS Cluster

1. Open **Elastic Container Service** → **Clusters** → **Create cluster**.
2. **Cluster name**: `videostream-cluster`
3. **Infrastructure**: select only **AWS Fargate** (uncheck EC2 if checked).
4. Click **Create**.

### Create a CloudWatch Log Group

1. Open **CloudWatch** → **Log groups** → **Create log group**.
2. **Log group name**: `/ecs/videostream-transcoder`
3. **Retention**: 1 day (or your preference).

### Register the Task Definition

1. **ECS** → **Task definitions** → **Create new task definition**.
2. **Task definition family**: `videostream-transcoder`
3. **Launch type**: **AWS Fargate**
4. **Operating system/architecture**: Linux/X86_64
5. **CPU**: `2 vCPU` (2048)
6. **Memory**: `4 GB` (4096)
7. **Task execution role**: `videostream-ecs-task-execution-role`
8. **Task role**: `videostream-ecs-task-role`

#### Container Definition

Click **Add container**:

| Setting               | Value                                                                   |
| --------------------- | ----------------------------------------------------------------------- |
| Container name        | `video-transcoder`                                                      |
| Image URI             | `ACCOUNT_ID.dkr.ecr.REGION.amazonaws.com/videostream-transcoder:latest` |
| Essential             | Yes                                                                     |
| Port mappings         | (none required)                                                         |
| Log driver            | `awslogs`                                                               |
| `awslogs-group`       | `/ecs/videostream-transcoder`                                           |
| `awslogs-region`      | `REGION`                                                                |
| `awslogs-stream-prefix` | `ecs`                                                                 |

9. Click **Create**.
10. Note the **Task definition ARN** — you need it for the Lambda environment variables.

---

## Step 7: Lambda Functions

Create **4 Lambda functions**. For each one go to **Lambda** → **Create function** →
**Author from scratch**.

### Packaging Note

Before creating the functions, prepare two deployment packages:

- **`video-api.zip`** — contains the `video-api/` source code (used by functions 1–3).
- **`ecs-trigger.zip`** — contains the `ecs-trigger/` source code (used by function 4).

Run `npm ci --omit=dev` inside each directory before zipping.

---

### Function 1: `videostream-upload`

| Setting         | Value                                |
| --------------- | ------------------------------------ |
| Function name   | `videostream-upload`                 |
| Runtime         | Node.js 20.x                        |
| Architecture    | x86_64                               |
| Handler         | `src/handlers/upload.handler`        |
| Execution role  | `videostream-lambda-api-role`        |
| Memory          | 256 MB                               |
| Timeout         | 30 seconds                           |
| Deployment      | Upload `video-api.zip`               |

**Environment variables:**

| Key                  | Value                  |
| -------------------- | ---------------------- |
| `TABLE_NAME`         | `videostream-videos`   |
| `UPLOAD_BUCKET_NAME` | `videostream-uploads`  |

---

### Function 2: `videostream-status`

| Setting         | Value                                |
| --------------- | ------------------------------------ |
| Function name   | `videostream-status`                 |
| Runtime         | Node.js 20.x                        |
| Handler         | `src/handlers/status.handler`        |
| Execution role  | `videostream-lambda-api-role`        |
| Memory          | 256 MB                               |
| Timeout         | 30 seconds                           |
| Deployment      | Upload `video-api.zip`               |

**Environment variables:**

| Key          | Value                |
| ------------ | -------------------- |
| `TABLE_NAME` | `videostream-videos` |

---

### Function 3: `videostream-webhook`

| Setting         | Value                                |
| --------------- | ------------------------------------ |
| Function name   | `videostream-webhook`                |
| Runtime         | Node.js 20.x                        |
| Handler         | `src/handlers/webhook.handler`       |
| Execution role  | `videostream-lambda-api-role`        |
| Memory          | 256 MB                               |
| Timeout         | 30 seconds                           |
| Deployment      | Upload `video-api.zip`               |

**Environment variables:**

| Key              | Value                                            |
| ---------------- | ------------------------------------------------ |
| `TABLE_NAME`     | `videostream-videos`                             |
| `WEBHOOK_SECRET` | A strong random string (e.g., `openssl rand -hex 32`) |

> ⚠️ Use the **same** `WEBHOOK_SECRET` value here and in the `videostream-ecs-trigger`
> Lambda below.

---

### Function 4: `videostream-ecs-trigger`

| Setting         | Value                                     |
| --------------- | ----------------------------------------- |
| Function name   | `videostream-ecs-trigger`                 |
| Runtime         | Node.js 20.x                             |
| Handler         | `src/index.handler`                       |
| Execution role  | `videostream-lambda-ecs-trigger-role`     |
| Memory          | 256 MB                                    |
| Timeout         | 60 seconds                                |
| Deployment      | Upload `ecs-trigger.zip`                  |

**Environment variables:**

| Key                        | Value                                                          |
| -------------------------- | -------------------------------------------------------------- |
| `ECS_CLUSTER_ARN`          | ARN of `videostream-cluster`                                   |
| `ECS_TASK_DEFINITION_ARN`  | ARN of `videostream-transcoder` task definition                |
| `ECS_CONTAINER_NAME`       | `video-transcoder`                                             |
| `SUBNET_IDS`               | Comma-separated subnet IDs (from Step 10)                      |
| `SECURITY_GROUP_IDS`       | Comma-separated security group IDs (from Step 10)              |
| `OUTPUT_BUCKET_NAME`       | `videostream-outputs`                                          |
| `CLOUDFRONT_DOMAIN`        | CloudFront domain (from Step 8, e.g., `d1234abcd.cloudfront.net`) |
| `WEBHOOK_URL`              | `https://YOUR_API_ENDPOINT/api/webhook/video-complete`         |
| `WEBHOOK_SECRET`           | Same value as the webhook Lambda above                         |

#### Add SQS Trigger

1. Open the `videostream-ecs-trigger` function.
2. **Configuration** → **Triggers** → **Add trigger**.
3. Select **SQS**.
4. **SQS queue**: `videostream-upload-events`
5. **Batch size**: `1`
6. **Enable trigger**: ✅
7. Save.

---

## Step 8: CloudFront Distribution

1. Open **CloudFront** → **Create distribution**.

### Origin Settings

| Setting              | Value                                              |
| -------------------- | -------------------------------------------------- |
| Origin domain        | `videostream-outputs.s3.REGION.amazonaws.com`      |
| Origin access        | **Origin access control settings (OAC)**           |
| Origin access control | Create a new OAC — name: `videostream-outputs-oac` |
| Origin type          | S3                                                  |

### Default Cache Behavior

| Setting               | Value                          |
| --------------------- | ------------------------------ |
| Viewer protocol policy | Redirect HTTP to HTTPS        |
| Allowed HTTP methods  | GET, HEAD                      |
| Cache policy          | `CachingOptimized` (managed)  |
| Origin request policy | `CORS-S3Origin` (managed)     |

> The `CORS-S3Origin` policy forwards the `Origin` header so S3 returns proper CORS
> response headers.

### Settings

- **Default root object**: leave **empty**.
- **Price class**: choose based on your audience (e.g., Use all edge locations).

2. Click **Create distribution**.
3. Copy the **Distribution domain name** (e.g., `d1234abcd.cloudfront.net`) — this is
   your `CLOUDFRONT_DOMAIN`.
4. Copy the **Distribution ID**.

### Update the Outputs Bucket Policy

Go back to [Step 1-B](#1-b-create-videostream-outputs) and add the bucket policy, replacing
`ACCOUNT_ID` and `DISTRIBUTION_ID` with real values.

### Update Lambda Environment Variables

- Set `CLOUDFRONT_DOMAIN` in the `videostream-ecs-trigger` Lambda.

---

## Step 9: API Gateway

1. Open **API Gateway** → **Create API** → **HTTP API** → **Build**.

> ⚠️ Choose **HTTP API**, not REST API. HTTP APIs are simpler, faster, and cheaper.

2. **API name**: `videostream-api`

### Add Integrations & Routes

| Method | Route                               | Integration target         |
| ------ | ----------------------------------- | -------------------------- |
| POST   | `/api/upload`                       | `videostream-upload`       |
| GET    | `/api/videos/{id}`                  | `videostream-status`       |
| POST   | `/api/webhook/video-complete`       | `videostream-webhook`      |

For each route:
1. Click **Add integration** → **Lambda**.
2. Select the corresponding Lambda function.
3. Set the route path.

### Configure CORS

1. Go to the API → **CORS** settings.
2. **Access-Control-Allow-Origin**: `*`
3. **Access-Control-Allow-Methods**: `GET, POST, PUT, DELETE, OPTIONS`
4. **Access-Control-Allow-Headers**: `*`
5. Save.

### Deploy

1. **Deploy** tab → use the `$default` stage (auto-deploy is enabled by default for
   HTTP APIs).
2. Copy the **Invoke URL** (e.g., `https://abc123def4.execute-api.REGION.amazonaws.com`).
   This is your **API base URL**.

### Update Lambda Environment Variables

Go to the `videostream-ecs-trigger` Lambda and update:

```
WEBHOOK_URL = https://abc123def4.execute-api.REGION.amazonaws.com/api/webhook/video-complete
```

---

## Step 10: VPC & Networking for ECS

ECS Fargate tasks run inside a VPC. They need **outbound internet access** to reach S3,
ECR, CloudWatch, and the webhook endpoint.

### Using the Default VPC

1. Open **VPC** → **Subnets**. Note the **Subnet IDs** of at least 2 subnets in
   different Availability Zones.
2. Open **Security Groups** → **Create security group**:
   - **Name**: `videostream-ecs-sg`
   - **VPC**: default VPC
   - **Inbound rules**: none needed (the container does not receive inbound traffic).
   - **Outbound rules**: Allow **All traffic** to `0.0.0.0/0` (default rule — keep it).
3. Note the **Security Group ID**.

### Update Lambda Environment Variables

Go to the `videostream-ecs-trigger` Lambda and set:

```
SUBNET_IDS       = subnet-aaa111,subnet-bbb222
SECURITY_GROUP_IDS = sg-ccc333
```

> **Note**: If your subnets are **private** (no Internet Gateway route), you must either
> use **public subnets with `assignPublicIp: ENABLED`** (which the ECS trigger Lambda
> already does) or set up a **NAT Gateway**. The default VPC subnets are typically
> public, so assigning a public IP is sufficient.

---

## Step 11: Testing

### 11-A. Initiate an Upload

```bash
curl -X POST https://YOUR_API_ENDPOINT/api/upload \
  -H 'Content-Type: application/json' \
  -d '{"title": "Test Video", "fileExtension": "mp4"}'
```

**Expected response** (HTTP 200):

```json
{
  "videoId": "a1b2c3d4-...",
  "uploadUrl": "https://videostream-uploads.s3.amazonaws.com/uploads/...",
  "statusUrl": "/api/videos/a1b2c3d4-..."
}
```

Save the `videoId` and `uploadUrl`.

### 11-B. Upload a Video File via Presigned URL

```bash
curl -X PUT "PRESIGNED_URL" \
  -H 'Content-Type: video/mp4' \
  --upload-file test-video.mp4
```

You should get an HTTP `200 OK` with an empty body.

### 11-C. Poll the Video Status

```bash
curl https://YOUR_API_ENDPOINT/api/videos/VIDEO_ID
```

Possible status progression:

| Status         | Meaning                                  |
| -------------- | ---------------------------------------- |
| `pending`      | Record created, waiting for upload       |
| `uploading`    | File is being uploaded                   |
| `processing`   | ECS transcoder is running                |
| `completed`    | HLS output is ready on CloudFront        |
| `failed`       | Something went wrong — check logs        |

When status is `completed`, the response will include a `playbackUrl` pointing to the
CloudFront-hosted `.m3u8` playlist.

### 11-D. Check Logs

Open **CloudWatch Logs** and inspect these log groups:

| Log Group                         | What to look for                     |
| --------------------------------- | ------------------------------------ |
| `/aws/lambda/videostream-upload`  | Upload request handling              |
| `/aws/lambda/videostream-status`  | Status polling                       |
| `/aws/lambda/videostream-webhook` | Webhook callback from ECS            |
| `/aws/lambda/videostream-ecs-trigger` | SQS event → ECS RunTask         |
| `/ecs/videostream-transcoder`     | FFmpeg transcoding output            |

### 11-E. Verify End-to-End

1. Upload a short video (< 30 seconds).
2. Wait 2-3 minutes for the ECS task to complete.
3. Poll status until `completed`.
4. Open the `playbackUrl` in a browser or HLS player (e.g., [hls.js demo](https://hlsjs.video-dev.org/demo/)).
5. Confirm video plays back at multiple quality levels.

---

## Troubleshooting

| Symptom | Likely Cause | Fix |
|---|---|---|
| Upload Lambda returns 403 | Missing S3 permissions | Check `videostream-lambda-api-role` inline policy |
| SQS messages not arriving | S3 event notification misconfigured | Verify prefix is `uploads/` and destination queue is correct |
| ECS task fails to start | Wrong subnet / security group | Ensure subnets have internet access and SG allows outbound |
| ECS task runs but FFmpeg errors | Image not pushed or wrong URI | Verify ECR image URI in task definition |
| Webhook returns 401 | Secret mismatch | Ensure `WEBHOOK_SECRET` is identical in both Lambdas |
| CloudFront returns 403 | Bucket policy missing/wrong | Update `DISTRIBUTION_ID` and `ACCOUNT_ID` in outputs bucket policy |

---

## Cleanup

To avoid ongoing charges, delete resources in **reverse order**:

1. CloudFront distribution (disable first, wait, then delete)
2. API Gateway
3. Lambda functions
4. SQS queue
5. ECS task definition & cluster
6. ECR repository (delete images first)
7. DynamoDB table
8. S3 buckets (empty first)
9. IAM roles
10. CloudWatch log groups

---

> **Next step**: Return to the [README](../README.md) for an overview of the full
> project architecture and codebase.
