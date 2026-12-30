import { zonedDateTimeToUtc } from '@/lib/business-day';

// Palabras que aparecen como remitente en correos transaccionales y no son personas.
const SYSTEM_NAME_RE = /bancolombia|notificaciones|alertas?|nequi|\bsuper\b|banco|transferencia|recibo|abono|dep[oó]sito|consignaci[oó]n|asunto|fecha|valor|monto|cop|pqrs|servicio|cliente|empresa|comercio|www\.|https?:|@/i;

const TRANSFER_HINT_RE = /transferencia|transferido|transfiri[oó]|recibiste\s+un\s+pago|recibo\s+de\s+pago|abono\s+a\s+tu\s+cuenta|has\s+recibido\s+(?:dinero|un\s+abono)|te\s+han\s+enviado/i;

const NAME_CANDIDATE_RES = [
  /(?:remitente|transferido\s+por|quien\s+transfiri[oó]|nombre\s+del\s+remitente|nombre\s+de\s+quien\s+transfiere|enviado\s+por|recibiste\s+un\s+pago\s+de)\s*[:\-|]?\s*([^\n\r|;]{3,80})/i,
  /(?:recibimos\s+una\s+transferencia\s+de|recibiste\s+una\s+transferencia\s+de|transferencia\s+(?:recibida|entrante)\s+de|te\s+transfiri[oó]|te\s+envi[oó]|ha\s+transferido|nos\s+ha\s+transferido)\s*[:\-|]?\s*([A-ZÁÉÍÓÚÑ][^\n\r|;:]{2,70}?)(?=\s*(?:[,;.|\n]|$|\s+(?:por|de)\s+\$))/i,
  /(?:de\s+parte\s+de)\s*[:\-|]?\s*([A-ZÁÉÍÓÚÑ][^\n\r|;:]{2,70}?)(?=\s*(?:[,;.|\n]|$|\s+(?:por|de)\s+\$))/i,
  /\bde\s+([A-ZÁÉÍÓÚÑ][^\n\r|;:]{2,60}?)\s+por\s+\$\s*\d/i,
];

const AMOUNT_RE = /\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:,\d{2})?|\d+(?:\.\d{2})?|\d+)(?![\d.,])|\bCOP\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+)/gi;

const DATE_KEY_RE = /(\d{1,2})\/(\d{1,2})\/(\d{4})/;
const ISO_DATE_RE = /(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/;

const NAMED_ENTITIES = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  ntilde: 'ñ', Ntilde: 'Ñ', iexcl: '¡', iquest: '¿',
  bull: '•', middot: '·', deg: '°', euro: '€',
};

const ENTITY_RE = /&([a-z]+|#\d+|#x[0-9a-f]+);/gi;

function decodeEntity(full, token) {
  if (token in NAMED_ENTITIES) return NAMED_ENTITIES[token];
  const key = token.toLowerCase();
  if (key in NAMED_ENTITIES) return NAMED_ENTITIES[key];
  if (key.startsWith('#x')) {
    const cp = parseInt(key.slice(2), 16);
    return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
  }
  if (key.startsWith('#')) {
    const cp = Number(key.slice(1));
    return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
  }
  return full;
}

export function htmlToPlainText(html) {
  return String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|head|title)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\/\s*(p|div|tr|li|h[1-6]|table|section)\s*>/gi, '\n')
    .replace(/<\/\s*(td|th)\s*>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ')
    .replace(ENTITY_RE, decodeEntity)
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\| *(?=\|)/g, '')
    .replace(/ *\| *$/gm, '')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function parseTransferAmount(text) {
  const matches = [...String(text ?? '').matchAll(AMOUNT_RE)];
  const parsed = matches
    .map((m) => parseAmountToken(m[1] ?? m[2]))
    .filter((v) => Number.isFinite(v) && v > 0);
  // Prefiere montos con separador de miles (típico "$ 150.000" sobre "$ 150,00").
  const withThousands = matches
    .map((m, i) => ({ token: m[1] ?? m[2], value: parsed[i] }))
    .filter((x) => /\.\d{3}/.test(x.token) && Number.isFinite(x.value) && x.value > 0);
  const chosen = withThousands.length ? withThousands[0].value : parsed[0];
  return chosen ? Math.round(chosen * 100) / 100 : null;
}

function parseAmountToken(raw) {
  const value = String(raw ?? '').trim();
  if (!/^\d[\d.,]*$/.test(value)) return null;
  if (value.includes('.') && value.includes(',')) {
    if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(value)) {
      return Number(value.replace(/\./g, '').replace(',', '.'));
    }
    if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(value)) {
      return Number(value.replace(/,/g, ''));
    }
    return null;
  }
  if (/^\d{1,3}(\.\d{3})+$/.test(value)) return Number(value.replace(/\./g, ''));
  if (/^\d+,\d{1,2}$/.test(value)) return Number(value.replace(',', '.'));
  if (/^\d+\.\d{2}$/.test(value)) return Number(value);
  if (/^\d+$/.test(value)) return Number(value);
  return null;
}

function cleanSenderName(raw) {
  let name = String(raw ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^[:\-|;\s]+|[:\-|,;.\s]+$/g, '')
    .replace(/\s+(?:por|de)\s+\$.*$/i, '')
    .replace(/\s+a\s+las\s+.*$/i, '')
    .replace(/\s+\d{1,2}\/\d{1,2}\/\d{4}.*$/i, '')
    .trim();
  if (name.length < 3 || name.length > 70) return null;
  if (/^\d[\d/.,\-\s]*$/.test(name)) return null;
  if (SYSTEM_NAME_RE.test(name)) return null;
  if (NAME_CANDIDATE_RES.some((re) => re.test(name))) return null;
  return name;
}

export function detectTransferSource(text) {
  const s = String(text ?? '');
  if (/\bsuper\b|super\s+bancolombia|cuenta\s+super/i.test(s)) return 'Super';
  if (/nequi/i.test(s)) return 'Nequi';
  if (/bancolombia/i.test(s)) return 'Bancolombia';
  return null;
}

function applyMeridiem(hour, meridiem) {
  const h = Number(hour);
  const m = String(meridiem ?? '').replace(/\s+/g, '').toLowerCase();
  if (m.startsWith('p') && h < 12) return h + 12;
  if (m.startsWith('a') && h === 12) return 0;
  return h;
}

export function parseTransferTimestamp(text, fallbackDate) {
  const s = String(text ?? '');
  const keyMatch = DATE_KEY_RE.exec(s);
  if (keyMatch) {
    const day = Number(keyMatch[1]);
    const month = Number(keyMatch[2]);
    const year = Number(keyMatch[3]);
    const tail = s.slice(keyMatch.index + keyMatch[0].length, keyMatch.index + keyMatch[0].length + 40);
    const timeMatch = /(?:a\s+las|las)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)?/i.exec(tail);
    const hour = timeMatch ? applyMeridiem(timeMatch[1], timeMatch[4]) : 12;
    const minute = timeMatch ? Number(timeMatch[2]) : 0;
    const second = timeMatch?.[3] ? Number(timeMatch[3]) : 0;
    try {
      return zonedDateTimeToUtc({ year, month, day, hour, minute, second }).toISOString();
    } catch {
      // cae al respaldo
    }
  }
  const isoMatch = ISO_DATE_RE.exec(s);
  if (isoMatch) {
    const d = new Date(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T${isoMatch[4].padStart(2, '0')}:${isoMatch[5]}:${isoMatch[6] ?? '00'}-05:00`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const fallback = fallbackDate ? new Date(fallbackDate) : null;
  return fallback && !Number.isNaN(fallback.getTime()) ? fallback.toISOString() : null;
}

export function parseTransferEmail(message) {
  const subject = String(message?.subject ?? '');
  const from = String(message?.from ?? '');
  const text = message?.text ?? '';
  const html = message?.html ?? '';
  const plain = htmlToPlainText(html);
  const body = [text, plain].filter(Boolean).join('\n').replace(/[ \t]+/g, ' ');
  const searchable = `${subject}\n${from}\n${body}`;

  if (!TRANSFER_HINT_RE.test(searchable)) return null;
  const amount = parseTransferAmount(body || subject);
  if (amount == null) return null;

  let senderName = null;
  for (const re of NAME_CANDIDATE_RES) {
    const m = re.exec(body);
    if (m) {
      senderName = cleanSenderName(m[1]);
      if (senderName) break;
    }
  }
  if (!senderName) senderName = cleanSenderName(from);

  const transferredAt = parseTransferTimestamp(body, message?.date);
  if (!senderName || !transferredAt) return null;

  return {
    uid: message?.uid != null ? String(message.uid) : null,
    senderName,
    amount,
    transferredAt,
    source: detectTransferSource(`${from}\n${subject}\n${body}`),
    subject: subject.slice(0, 160),
  };
}

export function extractRecentTransfers(messages, { limit = 5 } = {}) {
  const seenUids = new Set();
  const seenKeys = new Set();
  const result = [];
  for (const message of messages ?? []) {
    const transfer = parseTransferEmail(message);
    if (!transfer) continue;
    if (transfer.uid) {
      if (seenUids.has(transfer.uid)) continue;
      seenUids.add(transfer.uid);
    }
    const key = `${transfer.senderName.toLowerCase()}|${transfer.amount}|${transfer.transferredAt.slice(0, 16)}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    result.push(transfer);
  }
  result.sort((a, b) => (b.transferredAt ?? '').localeCompare(a.transferredAt ?? ''));
  return result.slice(0, Math.max(1, Math.min(Number(limit) || 5, 20)));
}
