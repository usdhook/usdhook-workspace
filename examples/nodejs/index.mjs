import crypto from 'node:crypto';

const BASE_URL = process.env.USDHOOK_BASE_URL || 'http://localhost:8080';
const API_KEY = process.env.USDHOOK_API_KEY || 'uh_live_replace_me';
const API_SECRET = process.env.USDHOOK_API_SECRET || 'replace_me';
const WEBHOOK_SECRET = process.env.USDHOOK_WEBHOOK_SECRET || 'replace_me';

function signRequest(secret, timestamp, method, path, rawBody) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${method}.${path}.${rawBody}`)
    .digest('hex');
}

export async function createOrder(payload, idempotencyKey) {
  const path = '/v1/orders';
  const method = 'POST';
  const rawBody = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = signRequest(API_SECRET, timestamp, method, path, rawBody);

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
      'X-Timestamp': timestamp,
      'X-Signature': signature,
      'Idempotency-Key': idempotencyKey,
    },
    body: rawBody,
  });

  const data = await res.json();
  if (!res.ok) throw new Error(`USDHook error (${res.status}): ${JSON.stringify(data)}`);
  return data;
}

export function verifyWebhookSignature(timestamp, rawBody, signatureHeader, maxAgeSeconds = 300) {
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > maxAgeSeconds) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signatureHeader || '').trim().toLowerCase(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

// Quick test when executed directly: node examples/nodejs/index.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  const order = await createOrder(
    {
      merchant_order_id: `ORD-${Date.now()}`,
      fiat_currency: 'USD',
      fiat_amount: '19.90',
      chain: 'tron',
      asset: 'USDT',
      redirect_url: 'https://merchant.example.com/success',
    },
    `idem-${Date.now()}`,
  );
  console.log('Created checkout URL:', order.checkout_url);
}
