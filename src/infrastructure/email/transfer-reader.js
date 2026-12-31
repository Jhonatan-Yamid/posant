import { ImapFlow } from 'imapflow';
import { decryptSecret } from '@/core/security/secret-box';
import { parseTransferEmail } from '@/core/transfers/transfer-parser';

export const DEFAULT_IMAP_HOST = 'imap.gmail.com';
export const DEFAULT_IMAP_PORT = 993;
export const DEFAULT_IMAP_MAILBOX = 'INBOX';
export const DEFAULT_IMAP_SENDER = 'alertasynotificaciones@ayn.notificacionesbancolombia.com';

const SCAN_WINDOW_DAYS = 120;
const MAX_CANDIDATES = 24;
const PARALLEL_BATCH = 6;
const CONNECT_TIMEOUT_MS = 20000;

export function getImapConfig(tenant) {
  const password = decryptSecret(tenant?.imapPassword);
  if (!tenant?.imapUser || !password) return null;
  return {
    host: String(tenant.imapHost || DEFAULT_IMAP_HOST).trim(),
    port: Number(tenant.imapPort) || DEFAULT_IMAP_PORT,
    secure: true,
    auth: { user: tenant.imapUser, pass: password },
    mailbox: String(tenant.imapMailbox || DEFAULT_IMAP_MAILBOX).trim(),
    sender: tenant.imapSender || DEFAULT_IMAP_SENDER,
    connectionTimeout: CONNECT_TIMEOUT_MS,
    socketTimeout: CONNECT_TIMEOUT_MS,
    logger: false,
  };
}

function splitHeaderBody(raw) {
  const s = Buffer.isBuffer(raw) ? raw.toString('latin1') : String(raw ?? '');
  const idx = s.indexOf('\r\n\r\n') >= 0 ? s.indexOf('\r\n\r\n') : s.indexOf('\n\n');
  if (idx < 0) return { headers: {}, body: s };
  const headerText = s.slice(0, idx);
  const body = s.slice(idx + (s.slice(idx, idx + 4) === '\r\n\r\n' ? 4 : 2));
  const headers = {};
  let lastKey = null;
  for (const line of headerText.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && lastKey) {
      headers[lastKey] += ` ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    lastKey = line.slice(0, colon).trim().toLowerCase();
    headers[lastKey] = line.slice(colon + 1).trim();
  }
  return { headers, body };
}

function normalizeCharset(charset) {
  const c = String(charset ?? '').toLowerCase().replace(/["']/g, '');
  if (!c || c === 'utf-8' || c === 'utf8') return 'utf8';
  if (c === 'iso-8859-1' || c === 'latin1' || c === 'us-ascii' || c === 'ascii') return 'latin1';
  if (c === 'windows-1252' || c === 'cp1252') return 'win1252';
  return 'utf8';
}

function decodeQuotedPrintable(input) {
  return input.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
}

function decodePartBody(body, encoding, charset) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''), 'latin1');
  const enc = String(encoding ?? '').trim().toLowerCase();
  const cs = normalizeCharset(charset);
  if (enc === 'quoted-printable') {
    return Buffer.from(decodeQuotedPrintable(buf.toString('latin1')), 'latin1').toString(cs);
  }
  if (enc === 'base64') {
    const clean = buf.toString('ascii').replace(/[^A-Za-z0-9+/=]/g, '');
    return Buffer.from(clean, 'base64').toString(cs);
  }
  return buf.toString(cs);
}

function paramValue(header, name) {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]+)"|([^\\s;]+))`, 'i');
  const m = re.exec(String(header ?? ''));
  return m?.[1] ?? m?.[2] ?? null;
}

function isAttachment(headers) {
  const disposition = String(headers['content-disposition'] ?? '');
  return /attachment/i.test(disposition) || Boolean(paramValue(disposition, 'filename'));
}

function collectMimeParts(raw, depth = 0, out = { text: [], html: [] }) {
  if (depth > 5) return out;
  const { headers, body } = splitHeaderBody(raw);
  if (isAttachment(headers)) return out;
  const contentType = String(headers['content-type'] ?? 'text/plain');
  const charset = paramValue(contentType, 'charset');
  const encoding = headers['content-transfer-encoding'];

  if (/^multipart\//i.test(contentType)) {
    const boundary = paramValue(contentType, 'boundary');
    if (!boundary) return out;
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'latin1');
    const chunks = buf.toString('latin1').split(`--${boundary}`);
    for (const chunk of chunks.slice(1)) {
      if (chunk.startsWith('--')) break;
      const part = chunk.replace(/^\r?\n/, '');
      collectMimeParts(Buffer.from(part, 'latin1'), depth + 1, out);
    }
    return out;
  }
  if (/^text\/plain/i.test(contentType)) {
    out.text.push(decodePartBody(body, encoding, charset));
  } else if (/^text\/html/i.test(contentType)) {
    out.html.push(decodePartBody(body, encoding, charset));
  }
  return out;
}

function envelopeFrom(envelope) {
  const addr = envelope?.from?.find((a) => a?.address) ?? envelope?.from?.[0];
  if (!addr) return '';
  return addr.name ? `${addr.name} <${addr.address}>` : String(addr.address ?? '');
}

export async function readRecentTransferEmails(tenant, { limit = 5 } = {}) {
  const config = getImapConfig(tenant);
  if (!config) return [];
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth,
    connectionTimeout: config.connectionTimeout,
    socketTimeout: config.socketTimeout,
    logger: false,
  });
  let lock = null;
  try {
    await client.connect();
    lock = await client.getMailboxLock(config.mailbox);
    const since = new Date(Date.now() - SCAN_WINDOW_DAYS * 86400000);
    const uids = await client.search({ since }, { uid: true });
    const ordered = [...(uids ?? [])].reverse().slice(0, MAX_CANDIDATES);
    const domain = String(config.sender ?? '').toLowerCase().split('@')[1]?.trim();
    const rootDomain = domain ? domain.split('.').slice(-2).join('.') : null;
    let priorityUids = new Set();
    if (rootDomain) {
      try {
        priorityUids = new Set(await client.search({ since, from: rootDomain }, { uid: true }));
      } catch {
        priorityUids = new Set();
      }
    }
    const scanOrder = [
      ...ordered.filter((uid) => priorityUids.has(uid)),
      ...ordered.filter((uid) => !priorityUids.has(uid)),
    ];
    const messages = [];
    const seenUids = new Set();
    // Lotes paralelos con corte temprano al completar `limit` transferencias válidas.
    for (let i = 0; i < scanOrder.length; i += PARALLEL_BATCH) {
      const batch = await Promise.all(
        scanOrder.slice(i, i + PARALLEL_BATCH).map((uid) =>
          client.fetchOne(uid, { uid: true, envelope: true, source: true }, { uid: true }).catch(() => null)
        )
      );
      for (const msg of batch) {
        if (!msg?.source || seenUids.has(msg.uid)) continue;
        seenUids.add(msg.uid);
        const { text, html } = collectMimeParts(msg.source);
        messages.push({
          uid: msg.uid,
          subject: msg.envelope?.subject ?? '',
          from: envelopeFrom(msg.envelope),
          date: msg.envelope?.date ?? null,
          text: text.join('\n').trim(),
          html: html.join('\n').trim(),
        });
      }
      if (messages.filter((m) => parseTransferEmail(m)).length >= limit) break;
    }
    return messages;
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}

export async function testImapConnection(tenant) {
  const config = getImapConfig(tenant);
  if (!config) return false;
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth,
    connectionTimeout: config.connectionTimeout,
    socketTimeout: config.socketTimeout,
    logger: false,
  });
  let lock = null;
  try {
    await client.connect();
    lock = await client.getMailboxLock(config.mailbox);
    return true;
  } catch {
    return false;
  } finally {
    if (lock) lock.release();
    await client.logout().catch(() => {});
  }
}
