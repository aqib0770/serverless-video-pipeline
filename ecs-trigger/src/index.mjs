import { ECSClient, RunTaskCommand } from "@aws-sdk/client-ecs";

/**
 * ECS client — initialized at module level for warm-start reuse across
 * Lambda invocations.
 */
const ecs = new ECSClient();

// ---------------------------------------------------------------------------
// Environment configuration
// ---------------------------------------------------------------------------
const {
  ECS_CLUSTER_ARN,
  ECS_TASK_DEFINITION_ARN,
  ECS_CONTAINER_NAME,
  SUBNET_IDS,
  SECURITY_GROUP_IDS,
  OUTPUT_BUCKET_NAME,
  CLOUDFRONT_DOMAIN,
  WEBHOOK_URL,
  WEBHOOK_SECRET,
} = process.env;

/**
 * Lambda handler — receives SQS events whose messages contain S3 PutObject
 * event notifications. For every uploaded video it launches an ECS Fargate
 * transcoding task.
 *
 * @param {import("aws-lambda").SQSEvent} event
 * @returns {Promise<{ statusCode: number, body: string }>}
 *
 * @example
 * // Example SQS event with an embedded S3 notification:
 * {
 *   "Records": [
 *     {
 *       "messageId": "abc-123",
 *       "receiptHandle": "handle",
 *       "body": "{\"Records\":[{\"s3\":{\"bucket\":{\"name\":\"my-upload-bucket\"},\"object\":{\"key\":\"uploads/vid-001.mp4\"}}}]}",
 *       "attributes": {},
 *       "messageAttributes": {},
 *       "md5OfBody": "",
 *       "eventSource": "aws:sqs",
 *       "eventSourceARN": "arn:aws:sqs:us-east-1:123456789012:video-upload-queue",
 *       "awsRegion": "us-east-1"
 *     }
 *   ]
 * }
 */
export const handler = async (event) => {
  console.log(`Received ${event.Records.length} SQS record(s)`);

  for (const record of event.Records) {
    // -----------------------------------------------------------------
    // 1. Parse the S3 event notification embedded in the SQS message
    // -----------------------------------------------------------------
    const s3Event = JSON.parse(record.body);
    const s3Record = s3Event.Records[0].s3;

    const bucketName = s3Record.bucket.name;
    // S3 URL-encodes special characters (e.g. spaces → "+"); decode them.
    const objectKey = decodeURIComponent(s3Record.object.key.replace(/\+/g, " "));

    console.log(`Processing upload — bucket: ${bucketName}, key: ${objectKey}`);

    // -----------------------------------------------------------------
    // 2. Extract the videoId from the key
    //    Expected pattern: uploads/{videoId}.{ext}
    // -----------------------------------------------------------------
    const fileName = objectKey.split("/").pop();       // "vid-001.mp4"
    const videoId = fileName.split(".").slice(0, -1).join("."); // "vid-001"

    if (!videoId) {
      throw new Error(`Unable to extract videoId from object key: ${objectKey}`);
    }

    console.log(`Extracted videoId: ${videoId}`);

    // -----------------------------------------------------------------
    // 3. Launch ECS Fargate transcoding task
    // -----------------------------------------------------------------
    const command = new RunTaskCommand({
      cluster: ECS_CLUSTER_ARN,
      taskDefinition: ECS_TASK_DEFINITION_ARN,
      count: 1,
      launchType: "FARGATE",
      networkConfiguration: {
        awsvpcConfiguration: {
          subnets: SUBNET_IDS.split(",").map((s) => s.trim()),
          securityGroups: SECURITY_GROUP_IDS.split(",").map((s) => s.trim()),
          assignPublicIp: "ENABLED",
        },
      },
      overrides: {
        containerOverrides: [
          {
            name: ECS_CONTAINER_NAME,
            environment: [
              { name: "FETCH_BUCKET_NAME", value: bucketName },
              { name: "KEY", value: objectKey },
              { name: "OUTPUT_BUCKET_NAME", value: OUTPUT_BUCKET_NAME },
              { name: "CLOUDFRONT_DOMAIN", value: CLOUDFRONT_DOMAIN },
              { name: "WEBHOOK_URL", value: WEBHOOK_URL },
              { name: "WEBHOOK_SECRET", value: WEBHOOK_SECRET },
              { name: "VIDEO_ID", value: videoId },
            ],
          },
        ],
      },
    });

    try {
      const response = await ecs.send(command);

      // -----------------------------------------------------------------
      // 4. Check for launch failures
      // -----------------------------------------------------------------
      if (response.failures && response.failures.length > 0) {
        console.error("ECS RunTask failures:", JSON.stringify(response.failures, null, 2));
        throw new Error(
          `ECS task launch failed: ${response.failures.map((f) => f.reason).join(", ")}`
        );
      }

      const taskArn = response.tasks?.[0]?.taskArn ?? "unknown";
      console.log(`ECS task launched successfully — taskArn: ${taskArn}, videoId: ${videoId}`);
    } catch (error) {
      console.error(`Failed to launch ECS task for videoId ${videoId}:`, error);
      throw error;
    }
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ message: `Processed ${event.Records.length} record(s)` }),
  };
};
