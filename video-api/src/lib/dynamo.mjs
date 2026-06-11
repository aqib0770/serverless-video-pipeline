/**
 * DynamoDB data-access layer for video metadata.
 *
 * SDK clients are initialised at module scope so they survive across
 * warm Lambda invocations — avoiding the cost of re-creating connections.
 */

import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import config from '../config.mjs';

// ---------------------------------------------------------------------------
// Client initialisation (runs once per cold start)
// ---------------------------------------------------------------------------
const ddbClient = new DynamoDBClient({ region: config.AWS_REGION });
const docClient = DynamoDBDocumentClient.from(ddbClient, {
  marshallOptions: { removeUndefinedValues: true },
});

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

/**
 * Persist a new video record.
 *
 * @param {string} videoId       — UUID primary key
 * @param {string} title         — user-provided title
 * @param {string} fileExtension — original file extension (e.g. "mp4")
 */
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
        ttl: Math.floor(now.getTime() / 1000) + 7200, // 2 hours from now
      },
    }),
  );
}

/**
 * Fetch a single video record by its id.
 *
 * @param   {string} videoId
 * @returns {Promise<Record<string,unknown>|null>} The item, or null when missing.
 */
export async function getVideoRecord(videoId) {
  const { Item } = await docClient.send(
    new GetCommand({
      TableName: config.TABLE_NAME,
      Key: { id: videoId },
    }),
  );

  return Item ?? null;
}

/**
 * Mark a video as completed (or any other status) and attach streaming URLs.
 *
 * @param {string} videoId
 * @param {string} status       — e.g. "COMPLETED"
 * @param {string} hlsUrl       — HLS manifest URL
 * @param {string} thumbnailUrl — poster / thumbnail image URL
 */
export async function updateVideoStatus(videoId, status, hlsUrl, thumbnailUrl) {
  await docClient.send(
    new UpdateCommand({
      TableName: config.TABLE_NAME,
      Key: { id: videoId },
      UpdateExpression:
        'SET #s = :status, hlsUrl = :hlsUrl, thumbnailUrl = :thumbnailUrl, updatedAt = :updatedAt',
      ExpressionAttributeNames: {
        '#s': 'status', // "status" is a DynamoDB reserved word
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
