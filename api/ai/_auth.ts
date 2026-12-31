import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';

function getAllowedAiEmails(): Set<string> {
  const raw = (process.env.POMO_AI_ALLOWED_EMAILS || '').trim();
  const list = raw
    ? raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
    : ['admin@example.invalid', 'assistant@example.invalid'];
  return new Set(list);
}

function getFirebaseProjectId(): string {
  return (process.env.POMO_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '').trim();
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('No se pudieron obtener los certificados de verificación de Firebase.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + Math.max(60, maxAgeSec) * 1000;
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const json = Buffer.from(normalized + pad, 'base64').toString('utf8');
  return JSON.parse(json) as T;
}

export async function verifyAuthorizedAiCaller(
  authHeader: string | null | undefined
): Promise<{ ok: true; email: string; uid: string } | { ok: false; status: number; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Se requiere sesión autenticada para usar el Asistente IA.' };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Token de sesión inválido.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };
  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    return { ok: false, status: 401, error: 'Token de sesión malformado.' };
  }

  if (header.alg !== 'RS256' || !header.kid) {
    return { ok: false, status: 401, error: 'Algoritmo de token no admitido.' };
  }

  let certs = await getFirebasePublicCerts();
  let cert = certs[header.kid];
  if (!cert) {
    certsExpiresAt = 0;
    certs = await getFirebasePublicCerts();
    cert = certs[header.kid];
  }
  if (!cert) {
    return { ok: false, status: 401, error: 'Certificado de firma de sesión inválido.' };
  }

  const normalizedSig = sigB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPad = normalizedSig.length % 4 === 0 ? '' : '='.repeat(4 - (normalizedSig.length % 4));
  const signature = Buffer.from(normalizedSig + sigPad, 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(cert, signature)) {
    return { ok: false, status: 401, error: 'Firma de sesión inválida.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.sub || !payload.exp || payload.exp <= nowSec || (payload.iat && payload.iat > nowSec + 120)) {
    return { ok: false, status: 401, error: 'Tu sesión expiró. Recargá la página e intentá nuevamente.' };
  }

  const firebaseProjectId = getFirebaseProjectId();
  if (
    firebaseProjectId &&
    (payload.aud !== firebaseProjectId ||
      payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`)
  ) {
    return { ok: false, status: 401, error: 'Token emitido para un proyecto no autorizado.' };
  }

  const email = (payload.email || '').trim().toLowerCase();
  const allowedEmails = getAllowedAiEmails();
  if (!payload.email_verified || !allowedEmails.has(email)) {
    return {
      ok: false,
      status: 403,
      error: 'El Asistente IA no está habilitado para tu cuenta.',
    };
  }

  return { ok: true, email, uid: payload.sub };
}

export function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}
