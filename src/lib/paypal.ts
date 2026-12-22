// PayPal Orders v2 REST 客户端 + Webhook 签名校验。
// 全程仅在 Worker 服务端使用，密钥来自 Env 密文，不进入前端 bundle。

export function paypalBase(env: Env): string {
  return env.PAYPAL_ENV === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

export async function getAccessToken(env: Env): Promise<string> {
  const basic = btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`);
  const res = await fetch(`${paypalBase(env)}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) throw new Error(`PayPal token error: ${await res.text()}`);
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

export async function createOrder(env: Env, totalCents: number, referenceId: string): Promise<string> {
  const token = await getAccessToken(env);
  const res = await fetch(`${paypalBase(env)}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'PayPal-Request-Id': referenceId,
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: referenceId,
          amount: { currency_code: 'USD', value: (totalCents / 100).toFixed(2) },
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`PayPal create order error: ${await res.text()}`);
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function captureOrder(env: Env, paypalOrderId: string): Promise<any> {
  const token = await getAccessToken(env);
  const res = await fetch(`${paypalBase(env)}/v2/checkout/orders/${paypalOrderId}/capture`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`PayPal capture error: ${JSON.stringify(body)}`);
  return body;
}

// ---------------- Webhook 验签 ----------------
// PayPal 签名串: transmissionId|transmissionTime|webhookId|crc32(rawBody)
// 证书 URL 必须来自 PayPal 官方域名，防止伪造证书发起 SSRF。

const ALLOWED_CERT_HOSTS: Record<Env['PAYPAL_ENV'], string[]> = {
  sandbox: ['api.sandbox.paypal.com', 'api.sandbox.paypal.cn'],
  live: ['api.paypal.com', 'api.paypal.cn'],
};

export function crc32(input: string): string {
  let crc = 0xffffffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i);
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    }
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// 从 PEM 证书提取 SubjectPublicKeyInfo 的 DER，再验证签名
async function importPublicKeyFromPem(pem: string): Promise<CryptoKey> {
  const body = pem
    .replace(/-----BEGIN CERTIFICATE-----/g, '')
    .replace(/-----END CERTIFICATE-----/g, '')
    .replace(/\s+/g, '');
  const der = base64ToBytes(body);
  const spki = extractSpkiFromCert(der);
  return crypto.subtle.importKey(
    'spki',
    spki as BufferSource,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
}

// 极简 DER 遍历：定位 SubjectPublicKeyInfo (SEQUENCE, OID id-ecPublicKey)
// 证书结构: Certificate -> tbsCertificate -> [version?] serial signature issuer validity subject SPKI
function extractSpkiFromCert(certDer: Uint8Array): Uint8Array {
  let p = readTlv(certDer, 0); // Certificate SEQUENCE
  p = readTlv(certDer, p); // tbsCertificate SEQUENCE
  const tbsEnd = tlvEnd(certDer, p - headerLen(certDer, p));
  let q = p;
  // 可选 version [0] EXPLICIT
  if (certDer[q] === 0xa0) q = skipTlv(certDer, q);
  q = skipTlv(certDer, q); // serialNumber
  q = skipTlv(certDer, q); // signature
  q = skipTlv(certDer, q); // issuer
  q = skipTlv(certDer, q); // validity
  q = skipTlv(certDer, q); // subject
  // q 指向 SPKI TLV 起点
  const spkiStart = q;
  const spkiEnd = skipTlv(certDer, q);
  if (spkiEnd > tbsEnd || spkiEnd > certDer.length) throw new Error('Invalid certificate DER');
  return certDer.slice(spkiStart, spkiEnd);
}

function tlvLen(buf: Uint8Array, pos: number): number {
  const b = buf[pos + 1];
  if (b < 0x80) return b;
  const n = b & 0x7f;
  let len = 0;
  for (let i = 0; i < n; i++) len = (len << 8) | buf[pos + 2 + i];
  return len;
}

function headerLen(buf: Uint8Array, pos: number): number {
  const b = buf[pos + 1];
  return b < 0x80 ? 2 : 2 + (b & 0x7f);
}

function readTlv(buf: Uint8Array, pos: number): number {
  return pos + headerLen(buf, pos);
}

function tlvEnd(buf: Uint8Array, pos: number): number {
  return pos + headerLen(buf, pos) + tlvLen(buf, pos);
}

function skipTlv(buf: Uint8Array, pos: number): number {
  return tlvEnd(buf, pos);
}

export interface WebhookHeaders {
  transmissionId: string;
  transmissionTime: string;
  transmissionSig: string;
  certUrl: string;
  authAlgo: string;
}

export function readWebhookHeaders(headers: Headers): WebhookHeaders | null {
  const transmissionId = headers.get('PAYPAL-TRANSMISSION-ID');
  const transmissionTime = headers.get('PAYPAL-TRANSMISSION-TIME');
  const transmissionSig = headers.get('PAYPAL-TRANSMISSION-SIG');
  const certUrl = headers.get('PAYPAL-CERT-URL');
  const authAlgo = headers.get('PAYPAL-AUTH-ALGO') || 'SHA256withECDSA';
  if (!transmissionId || !transmissionTime || !transmissionSig || !certUrl) return null;
  return { transmissionId, transmissionTime, transmissionSig, certUrl, authAlgo };
}

// 严格验签：域名白名单 + 算法白名单 + ECDSA P-256 + crc32 消息串
export async function verifyWebhook(
  env: Env,
  h: WebhookHeaders,
  rawBody: string
): Promise<boolean> {
  try {
    if (h.authAlgo !== 'SHA256withECDSA') return false;

    const url = new URL(h.certUrl);
    if (url.protocol !== 'https:') return false;
    if (!ALLOWED_CERT_HOSTS[env.PAYPAL_ENV].includes(url.hostname)) return false;

    const certRes = await fetch(h.certUrl);
    if (!certRes.ok) return false;
    const pem = await certRes.text();
    if (!pem.includes('BEGIN CERTIFICATE')) return false;

    const key = await importPublicKeyFromPem(pem);
    const message = `${h.transmissionId}|${h.transmissionTime}|${env.PAYPAL_WEBHOOK_ID}|${crc32(rawBody)}`;
    const sig = base64ToBytes(h.transmissionSig);
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      sig as BufferSource,
      new TextEncoder().encode(message)
    );
  } catch {
    return false;
  }
}
