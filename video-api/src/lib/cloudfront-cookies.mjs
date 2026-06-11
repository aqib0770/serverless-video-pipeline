/**
 * CloudFront signed-cookie helper.
 *
 * Generates `Set-Cookie` header values that grant time-limited access to
 * HLS content served through the CloudFront distribution.
 *
 * The private key is read once at module load (survives across warm Lambda
 * invocations) to avoid repeated filesystem reads.
 *
 * Cookie attributes:
 *   - Domain=.aqibansari.xyz  → sent to all *.aqibansari.xyz subdomains
 *   - SameSite=Strict         → only sent on same-site requests (hls.js ✅,
 *                                direct URL in new tab ❌)
 *   - HttpOnly + Secure       → not accessible via JS, HTTPS only
 */

import { getSignedCookies } from '@aws-sdk/cloudfront-signer';
import { readFileSync } from 'node:fs';
import config from '../config.mjs';

// ---------------------------------------------------------------------------
// Private key — loaded once per cold start
// ---------------------------------------------------------------------------
let privateKey;
try {
  privateKey = readFileSync('./private_key.pem', 'utf8');
} catch {
  throw new Error(
    'CloudFront private key not found. Set CLOUDFRONT_DOMAIN and CLOUDFRONT_KEY_PAIR_ID ' +
    'in your Lambda environment variables and place private_key.pem in the function root.',
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Build an array of `Set-Cookie` header strings for CloudFront signed cookies.
 *
 * @returns {string[]} Three Set-Cookie values (Key-Pair-Id, Signature, Policy).
 */
export function generateCookieHeaders() {
  const expiry = new Date(Date.now() + 6 * 60 * 60 * 1000); // 6 hours

  const policy = JSON.stringify({
    Statement: [
      {
        Resource: `https://${config.CLOUDFRONT_DOMAIN}/hls/*`,
        Condition: {
          DateLessThan: {
            'AWS:EpochTime': Math.floor(expiry.getTime() / 1000),
          },
        },
      },
    ],
  });

  const cookies = getSignedCookies({
    keyPairId: config.CLOUDFRONT_KEY_PAIR_ID,
    privateKey,
    policy,
  });

  const opts = [
    'Domain=.aqibansari.xyz',
    'Path=/',
    'Secure',
    'HttpOnly',
    'SameSite=Strict',
    `Expires=${expiry.toUTCString()}`,
  ].join('; ');

  return [
    `CloudFront-Key-Pair-Id=${cookies['CloudFront-Key-Pair-Id']}; ${opts}`,
    `CloudFront-Signature=${cookies['CloudFront-Signature']}; ${opts}`,
    `CloudFront-Policy=${cookies['CloudFront-Policy']}; ${opts}`,
  ];
}
