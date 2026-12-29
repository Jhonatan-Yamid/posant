import { createHash, randomBytes } from 'node:crypto';
import { badRequest } from '@/core/errors';
import { decryptSecret } from '@/core/security/secret-box';

const CLOUDINARY_HOST = 'res.cloudinary.com';

export function getCloudinaryConfig(tenant) {
  const cloudName = String(tenant?.cloudinaryCloudName ?? '').trim();
  const apiKey = String(tenant?.cloudinaryApiKey ?? '').trim();
  const apiSecret = decryptSecret(tenant?.cloudinaryApiSecret);
  if (!cloudName || !apiKey || !apiSecret) return null;
  return {
    cloudName,
    apiKey,
    apiSecret,
    folder: String(tenant?.cloudinaryFolder ?? '').trim() || `posant/tenant-${tenant.id}/providers`,
  };
}

// Cloudinary firma SHA-1 del string ordenado de parámetros + API secret, sin delimitador.
// Excluye file, cloud_name, resource_type, api_key y signature (documentación de autenticación).
const UNSIGNED_PARAMS = new Set(['file', 'cloud_name', 'resource_type', 'api_key', 'signature']);

export function signCloudinaryParams(params, apiSecret) {
  const toSign = Object.keys(params)
    .filter((key) => !UNSIGNED_PARAMS.has(key) && params[key] != null && params[key] !== '')
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(`${toSign}${apiSecret}`, 'utf8').digest('hex');
}

export function publicIdFromCloudinaryUrl(imageUrl, cloudName) {
  try {
    const url = new URL(String(imageUrl));
    if (url.protocol !== 'https:' || url.hostname !== CLOUDINARY_HOST) return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] !== cloudName || parts[1] !== 'image') return null;
    const versionIndex = parts.findIndex((p, i) => i >= 2 && /^v\d+$/.test(p));
    if (versionIndex < 0) return null;
    return parts.slice(versionIndex + 1).join('/').replace(/\.[^/.]+$/, '') || null;
  } catch {
    return null;
  }
}

export function isCloudinaryImageUrl(imageUrl, cloudName) {
  return Boolean(publicIdFromCloudinaryUrl(imageUrl, cloudName));
}

// Acepta data URL (image/jpeg|png|webp, <= 5 MB) o URL pública de Cloudinary del propio tenant.
export function parseReceiptImage(rawImage, cloudName) {
  if (rawImage == null || rawImage === '') return null;
  const value = String(rawImage);
  if (value.length > 7_000_000) throw badRequest('La imagen del comprobante es demasiado grande (máx. 5 MB)');
  const dataMatch = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (dataMatch) {
    const buffer = Buffer.from(dataMatch[2], 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      throw badRequest('La imagen del comprobante es demasiado grande (máx. 5 MB)');
    }
    return { kind: 'data', mime: dataMatch[1], buffer };
  }
  if (isCloudinaryImageUrl(value, cloudName)) return { kind: 'url', url: value };
  throw badRequest('Imagen inválida: se admite JPG, PNG, WebP o URL de Cloudinary del tenant');
}

export async function uploadProviderReceipt(config, image) {
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `receipt-${timestamp}-${randomBytes(6).toString('hex')}`;
  const params = {
    folder: config.folder,
    public_id: publicId,
    timestamp,
    overwrite: 'false',
  };
  const signature = signCloudinaryParams(params, config.apiSecret);
  const form = new FormData();
  form.append('file', new Blob([image.buffer], { type: image.mime }), `comprobante.${image.mime.split('/')[1]}`);
  form.append('api_key', config.apiKey);
  form.append('signature', signature);
  for (const [key, value] of Object.entries(params)) form.append(key, String(value));

  const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`;
  let res;
  try {
    res = await fetch(url, { method: 'POST', body: form, cache: 'no-store' });
  } catch {
    throw badRequest('No se pudo conectar con Cloudinary');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !isCloudinaryImageUrl(data.secure_url, config.cloudName)) {
    throw badRequest(data.error?.message ?? 'Cloudinary rechazó la imagen del comprobante');
  }
  return data.secure_url;
}

export async function destroyProviderReceipt(config, imageUrl) {
  const publicId = publicIdFromCloudinaryUrl(imageUrl, config.cloudName);
  if (!publicId) return false;
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ public_id: publicId, timestamp }, config.apiSecret);
  const body = new URLSearchParams({
    public_id: publicId,
    timestamp: String(timestamp),
    api_key: config.apiKey,
    signature,
  });
  try {
    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/destroy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
    });
    return res.ok;
  } catch {
    return false;
  }
}

// Prueba de conexión desde Configuración: valida firma contra Cloudinary sin subir archivos.
export async function testCloudinaryConfig(config) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signCloudinaryParams({ timestamp }, config.apiSecret);
  const body = new URLSearchParams({ timestamp: String(timestamp), api_key: config.apiKey, signature });
  let res;
  try {
    res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      cache: 'no-store',
    });
  } catch {
    throw badRequest('No se pudo conectar con Cloudinary');
  }
  const data = await res.json().catch(() => ({}));
  // Sin archivo Cloudinary responde 400 "Missing required parameter - file" (o "No file provided");
  // cualquier otro error (p. ej. Invalid Signature) indica credenciales inválidas.
  if (data.error?.message && !/no file provided|missing required parameter\s*-\s*file/i.test(data.error.message)) {
    throw badRequest(data.error.message);
  }
  return true;
}
