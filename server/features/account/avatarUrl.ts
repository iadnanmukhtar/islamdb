import { createHash } from "node:crypto";

export function photoUrl(value: unknown) {
  try { const url = new URL(String(value)); return url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 2048 ? url.href : null; }
  catch (_) { return null; }
}
export function gravatar(email?: string | null, size = 96) {
  const normalized = String(email || '').trim().toLowerCase();
  const hash = normalized ? createHash('md5').update(normalized).digest('hex') : '';
  return `https://www.gravatar.com/avatar/${hash}?d=mp&s=${size}`;
}
