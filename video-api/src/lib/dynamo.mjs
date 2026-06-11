import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import config from '../config.mjs';

const ddbClient = new DynamoDBClient({ region: config.AWS_REGION });
const docClient = DynamoDBDocumentClient.from(ddbClient, {
  marshallOptions: { removeUndefinedValues: true },
});

export async function createVideoRecord(videoId, title, fileExtension) {
  const now = new Date();

  await docClient.send(
    new PutCommand({
      TableName: config.TABLE_NAME,
      Item: {
        id: videoId,
        title,
        fileExtension,
        status: 'PROCESSING',
        createdAt: now.toISOString(),
        ttl: Math.floor(now.getTime() / 1000) + 7200,
      },
    }),
  );
}

export async function getVideoRecord(videoId) {
  const { Item } = await docClient.send(
    new GetCommand({
      TableName: config.TABLE_NAME,
      Key: { id: videoId },
    }),
  );

  return Item ?? null;
}

export async function updateVideoStatus(videoId, status, hlsUrl, thumbnailUrl) {
  await docClient.send(
    new UpdateCommand({
      TableName: config.TABLE_NAME,
      Key: { id: videoId },
      UpdateExpression:
        'SET #s = :status, hlsUrl = :hlsUrl, thumbnailUrl = :thumbnailUrl, updatedAt = :updatedAt',
      ExpressionAttributeNames: {
        '#s': 'status',
      },
      ExpressionAttributeValues: {
        ':status': status,
        ':hlsUrl': hlsUrl,
        ':thumbnailUrl': thumbnailUrl,
        ':updatedAt': new Date().toISOString(),
      },
    }),
  );
}
