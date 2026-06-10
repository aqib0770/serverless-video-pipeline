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
  'Access-Control-Allow-Origin': 'https://video.aqibansari.xyz',
  'Access-Control-Allow-Credentials': 'true',
  'Access-Control-Allow-Headers': 'Content-Type,x-webhook-secret',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

/**
 * Build a successful API Gateway proxy response.
 *
 * @param {unknown}               body                — payload to JSON-serialise
 * @param {number}                [statusCode=200]
 * @param {{ 'Set-Cookie'?: string[] }} [multiValueHeaders] — headers that need
 *   multiple values (e.g. several Set-Cookie entries).
 * @returns {import('aws-lambda').APIGatewayProxyResult}
 */
export function success(body, statusCode = 200, multiValueHeaders = undefined) {
  const response = {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };

  if (multiValueHeaders) {
    response.multiValueHeaders = multiValueHeaders;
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
