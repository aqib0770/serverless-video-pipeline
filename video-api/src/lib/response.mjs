/**
 * Shared HTTP response helpers.
 *
 * Every response includes CORS headers so the API works from any browser
 * origin when fronted by API Gateway.
 */

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,x-webhook-secret',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

/**
 * Build a successful API Gateway proxy response.
 *
 * @param {unknown} body  — payload to JSON-serialise
 * @param {number}  [statusCode=200]
 * @returns {{ statusCode: number, headers: Record<string,string>, body: string }}
 */
export function success(body, statusCode = 200) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };
}

/**
 * Build an error API Gateway proxy response.
 *
 * @param {string} message   — human-readable error description
 * @param {number} [statusCode=500]
 * @returns {{ statusCode: number, headers: Record<string,string>, body: string }}
 */
export function error(message, statusCode = 500) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify({ error: message }),
  };
}
