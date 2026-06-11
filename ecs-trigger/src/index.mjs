import { ECSClient, RunTaskCommand } from "@aws-sdk/client-ecs";

const ecs = new ECSClient();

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

export const handler = async (event) => {
  console.log(`Received ${event.Records.length} SQS record(s)`);

  for (const record of event.Records) {
    const s3Event = JSON.parse(record.body);
    const s3Record = s3Event.Records[0].s3;

    const bucketName = s3Record.bucket.name;
    const objectKey = decodeURIComponent(s3Record.object.key.replace(/\+/g, " "));

    console.log(`Processing upload — bucket: ${bucketName}, key: ${objectKey}`);

    const fileName = objectKey.split("/").pop();
    const videoId = fileName.split(".").slice(0, -1).join(".");

    if (!videoId) {
      throw new Error(`Unable to extract videoId from object key: ${objectKey}`);
    }

    console.log(`Extracted videoId: ${videoId}`);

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
