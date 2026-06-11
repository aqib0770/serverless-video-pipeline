/**
 * Shared HTTP response helpers.
 *
 * Every response includes CORS headers so the API works from the
 * frontend origin when fronted by API Gateway.
 *
 * Credentials are allowed so the browser can receive and send
 * CloudFront signed cookies set via Set-Cookie headers.
 */

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': 'https://videostream.aqibansari.xyz',
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': 'Content-Type,x-webhook-secret',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

/**
 * Build a successful API Gateway proxy response.
 *
 * @param {unknown}    body            — payload to JSON-serialise
 * @param {number}     [statusCode=200]
 * @param {string[]}   [cookies]       — Set-Cookie header values (one per cookie).
 *   Included as both `cookies` (HTTP API v2) and `multiValueHeaders` (REST API v1)
 *   for compatibility across API Gateway versions.
 * @returns {import('aws-lambda').APIGatewayProxyResult}
 */
export function success(body, statusCode = 200, cookies = undefined) {
  const response = {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };

  if (cookies) {
    response.cookies = cookies;                              // HTTP API v2
    response.multiValueHeaders = { 'Set-Cookie': cookies };  // REST API v1
  }

  return response;
}

/**
 * Build an error API Gateway proxy response.
 *
 * @param {string} message   — human-readable error description
 * @param {number} [statusCode=500]
 * @returns {import('aws-lambda').APIGatewayProxyResult}
 */
export function error(message, statusCode = 500) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify({ error: message }),
  };
}
