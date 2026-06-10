# ecs-trigger

AWS Lambda function that bridges **S3 uploads → SQS → ECS Fargate** in the VideoStream processing pipeline.

## How it fits in the pipeline

```
┌──────────┐  PutObject   ┌─────┐  event   ┌──────────────┐  RunTask   ┌──────────────┐
│  Client   │ ──────────▶ │  S3  │ ───────▶ │  SQS Queue   │ ────────▶ │ ecs-trigger  │
│ (upload)  │             └─────┘           └──────────────┘           │   Lambda     │
└──────────┘                                                          └──────┬───────┘
                                                                             │
                                                                     ECS RunTask
                                                                             │
                                                                     ┌───────▼───────┐
                                                                     │  ECS Fargate   │
                                                                     │  (transcode)   │
                                                                     └───────────────┘
```

1. A video file is uploaded to the **S3 uploads bucket**.
2. S3 sends a **PutObject event notification** to an **SQS queue**.
3. This Lambda is triggered by the SQS queue, parses the S3 event, and launches an **ECS Fargate task** to transcode the video.
4. The ECS task receives all the context it needs (bucket, key, video ID, etc.) via container environment overrides.

## Environment Variables

| Variable                | Description                                                        |
| ----------------------- | ------------------------------------------------------------------ |
| `ECS_CLUSTER_ARN`       | ARN of the ECS cluster to run the transcoding task on              |
| `ECS_TASK_DEFINITION_ARN` | ARN of the ECS task definition for the transcoding container     |
| `ECS_CONTAINER_NAME`    | Name of the container inside the task definition to override       |
| `SUBNET_IDS`            | Comma-separated list of VPC subnet IDs for the Fargate task        |
| `SECURITY_GROUP_IDS`    | Comma-separated list of security group IDs for the Fargate task    |
| `OUTPUT_BUCKET_NAME`    | S3 bucket where the transcoded output will be written              |
| `CLOUDFRONT_DOMAIN`     | CloudFront distribution domain for serving transcoded content      |
| `WEBHOOK_URL`           | URL to call when the transcode job completes                       |
| `WEBHOOK_SECRET`        | Shared secret for authenticating webhook callbacks                 |

## Deployment

### Create deployment zip

```bash
# Install production dependencies
npm install --omit=dev

# Package the function
zip -r function.zip src/ package.json node_modules/
```

Or use the built-in scripts:

```bash
npm run install:prod
npm run zip
```

Upload `function.zip` to Lambda (Node.js 20.x runtime, handler: `src/index.handler`).

### Lambda configuration

- **Runtime:** Node.js 20.x
- **Handler:** `src/index.handler`
- **Memory:** 256 MB (recommended)
- **Timeout:** 60 seconds (to allow ECS API calls to complete)

## IAM Permissions

The Lambda execution role needs the following permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "ecs:RunTask",
      "Resource": "<ECS_TASK_DEFINITION_ARN>"
    },
    {
      "Effect": "Allow",
      "Action": "iam:PassRole",
      "Resource": [
        "<TASK_EXECUTION_ROLE_ARN>",
        "<TASK_ROLE_ARN>"
      ],
      "Condition": {
        "StringEquals": {
          "iam:PassedToService": "ecs-tasks.amazonaws.com"
        }
      }
    },
    {
      "Effect": "Allow",
      "Action": [
        "sqs:ReceiveMessage",
        "sqs:DeleteMessage",
        "sqs:GetQueueAttributes"
      ],
      "Resource": "<SQS_QUEUE_ARN>"
    },
    {
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "arn:aws:logs:*:*:*"
    }
  ]
}
```

## Example SQS Event Payload

Use this payload to test the Lambda in the AWS console:

```json
{
  "Records": [
    {
      "messageId": "19dd0b57-b21e-4ac1-bd88-01bbb068cb78",
      "receiptHandle": "MessageReceiptHandle",
      "body": "{\"Records\":[{\"eventVersion\":\"2.1\",\"eventSource\":\"aws:s3\",\"awsRegion\":\"us-east-1\",\"eventTime\":\"2024-01-15T12:00:00.000Z\",\"eventName\":\"ObjectCreated:Put\",\"s3\":{\"bucket\":{\"name\":\"my-upload-bucket\",\"arn\":\"arn:aws:s3:::my-upload-bucket\"},\"object\":{\"key\":\"uploads/abc-123-def.mp4\",\"size\":104857600}}}]}",
      "attributes": {
        "ApproximateReceiveCount": "1",
        "SentTimestamp": "1705320000000",
        "SenderId": "AIDAIT2UOQQY3AUEKVGXU",
        "ApproximateFirstReceiveTimestamp": "1705320000001"
      },
      "messageAttributes": {},
      "md5OfBody": "e4e68fb7bd0e697a0ae8f1bb342846b3",
      "eventSource": "aws:sqs",
      "eventSourceARN": "arn:aws:sqs:us-east-1:123456789012:video-upload-queue",
      "awsRegion": "us-east-1"
    }
  ]
}
```

In the above example the Lambda will:

1. Parse the S3 event from `body`.
2. Extract bucket `my-upload-bucket` and key `uploads/abc-123-def.mp4`.
3. Derive `videoId` = `abc-123-def`.
4. Launch an ECS Fargate task with those values passed as container environment variables.
