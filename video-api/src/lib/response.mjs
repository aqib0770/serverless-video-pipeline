const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,x-webhook-secret',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

export function success(body, statusCode = 200, cookies = undefined) {
  const response = {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  };

  if (cookies) {
    response.cookies = cookies;
    response.multiValueHeaders = { 'Set-Cookie': cookies };
  }

  return response;
}

export function error(message, statusCode = 500) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify({ error: message }),
  };
}
