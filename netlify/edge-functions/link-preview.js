// Vista previa de los links compartidos (WhatsApp, Facebook, Telegram, X, etc.).
//
// Los "bots" que arman la tarjeta del link (foto, título y descripción) no ejecutan JavaScript: en la SPA verían
// siempre "Tienda Veloz" sin foto. Para ellos, esta Edge Function escribe en el HTML las etiquetas Open Graph:
// - /shop/:shopId/p/:productId → portada del producto, título, precio y descripción.
// - /shop/:shopId              → logo, nombre y descripción de la tienda.
// A las personas les llega la página de siempre, sin demoras extra (la función ni siquiera consulta Firestore).
//
// Lee Firestore por su API REST con la clave pública del cliente (VITE_FIREBASE_*): ve lo mismo que cualquier
// visitante de la tienda. La foto sale de R2 con el dominio público si está configurado (VITE_R2_PUBLIC_DOMAIN) o
// con una URL firmada de 7 días (las mismas credenciales VITE_R2_* que ya usa el cliente).
// Si falta algo o algo falla, la página sale sin tocar: el link se comparte igual, sin foto.
//
// Usa solo APIs web estándar (fetch, crypto.subtle, URL), así corre en Deno (Netlify) y en Node (pruebas).

const PREVIEW_BOTS = /whatsapp|facebookexternalhit|facebot|meta-externalagent|twitterbot|telegrambot|slackbot|discordbot|linkedinbot|pinterest|skypeuripreview|redditbot|applebot|googlebot|bingbot|embedly|iframely|vkshare|viber|snapchat|mastodon/i;
const FIRESTORE_TIMEOUT_MS = 3000;
const SIGNED_URL_SECONDS = 7 * 24 * 60 * 60; // el máximo que permite la firma de S3/R2
const DESCRIPTION_MAX = 180;

const env = (name) => globalThis.Netlify?.env?.get(name) || '';

// ---------- Firestore (API REST) ----------

const fromValue = (value = {}) => {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(fromValue);
  if ('mapValue' in value) return fromFields(value.mapValue.fields);
  return null;
};
const fromFields = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, fromValue(value)]));

const getDocument = async (collection, id, origin) => {
  const projectId = env('VITE_FIREBASE_PROJECT_ID');
  const apiKey = env('VITE_FIREBASE_API_KEY');
  if (!projectId || !apiKey || !id) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${collection}/${encodeURIComponent(id)}?key=${encodeURIComponent(apiKey)}`;
  // Referer: por si la clave web está restringida a los dominios del sitio
  const response = await fetch(url, { headers: { Referer: `${origin}/` }, signal: AbortSignal.timeout(FIRESTORE_TIMEOUT_MS) });
  if (!response.ok) return null;
  const document = await response.json();
  return fromFields(document.fields);
};

// ---------- R2: URL de la foto ----------

const encoder = new TextEncoder();
const toHex = (buffer) => [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');
const sha256Hex = async (text) => toHex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
const hmac = async (key, text) => {
  const rawKey = typeof key === 'string' ? encoder.encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(text));
};
// Codificación RFC 3986, la que exige la firma
const encodeRfc3986 = (text) => encodeURIComponent(text).replace(/[!'()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);

// URL firmada (AWS Signature V4 por query) para leer un objeto de R2, igual a la que arma el SDK de AWS en el
// cliente (path-style, región "auto").
export const presignGetUrl = async ({ endpoint, bucket, key, accessKeyId, secretAccessKey, expiresIn = SIGNED_URL_SECONDS, now = new Date() }) => {
  const { origin, host } = new URL(endpoint);
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); // 20261125T153000Z
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const path = `/${encodeRfc3986(bucket)}/${key.split('/').map(encodeRfc3986).join('/')}`;
  const params = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Content-Sha256': 'UNSIGNED-PAYLOAD',
    'X-Amz-Credential': `${accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresIn),
    'X-Amz-SignedHeaders': 'host',
    'x-id': 'GetObject',
  };
  const query = Object.keys(params).sort().map(name => `${encodeRfc3986(name)}=${encodeRfc3986(params[name])}`).join('&');
  const canonicalRequest = ['GET', path, query, `host:${host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest)].join('\n');
  let signingKey = await hmac(`AWS4${secretAccessKey}`, dateStamp);
  for (const part of ['auto', 's3', 'aws4_request']) signingKey = await hmac(signingKey, part);
  const signature = toHex(await hmac(signingKey, stringToSign));
  return `${origin}${path}?${query}&X-Amz-Signature=${signature}`;
};

const imageUrlFor = async (key) => {
  if (!key || typeof key !== 'string') return '';
  if (/^https?:\/\//i.test(key)) return key; // productos viejos con URL absoluta
  const publicDomain = env('VITE_R2_PUBLIC_DOMAIN');
  if (publicDomain) return `${publicDomain.replace(/\/+$/, '')}/${key}`;
  const endpoint = env('VITE_R2_ENDPOINT');
  const bucket = env('VITE_R2_BUCKET_NAME');
  const accessKeyId = env('VITE_R2_ACCESS_KEY_ID');
  const secretAccessKey = env('VITE_R2_SECRET_ACCESS_KEY');
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return '';
  return presignGetUrl({ endpoint, bucket, key, accessKeyId, secretAccessKey });
};

// ---------- Vista previa ----------

const truncate = (text, max) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};
const formatPrice = (price) => `$${Number(price || 0).toLocaleString('es-AR')}`;

export const buildPreview = async ({ shopId, productId, pageUrl, origin }) => {
  const [shop, product] = await Promise.all([
    getDocument('shops', shopId, origin),
    productId ? getDocument('products', productId, origin) : null,
  ]);
  if (!shop) return null;
  const shopName = shop.name || 'Tienda Veloz';

  // Un producto de otra tienda o dado de baja no se muestra: queda la vista previa de la tienda
  if (product && product.shopId === shopId && product.status !== 'inactive') {
    const sources = Array.isArray(product.images) && product.images.length > 0
      ? product.images
      : (product.imageUrl ? [product.imageUrl] : []);
    const price = product.status === 'sold' ? 'Vendido' : formatPrice(product.price);
    return {
      title: product.title || shopName,
      description: truncate([price, product.description].filter(Boolean).join(' · '), DESCRIPTION_MAX),
      siteName: shopName,
      image: await imageUrlFor(sources[0]), // la portada
      imageAlt: product.title || shopName,
      url: pageUrl,
    };
  }

  return {
    title: shopName,
    description: truncate(shop.description || `Catálogo de ${shopName}. Consultá y comprá por WhatsApp.`, DESCRIPTION_MAX),
    siteName: shopName,
    image: await imageUrlFor(shop.logo),
    imageAlt: `Logo de ${shopName}`,
    url: pageUrl,
  };
};

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, char => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]
));

export const injectPreview = (html, preview) => {
  const meta = (attribute, name, content) => (content ? `<meta ${attribute}="${name}" content="${escapeHtml(content)}" />` : '');
  const tags = [
    meta('name', 'description', preview.description),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:locale', 'es_AR'),
    meta('property', 'og:site_name', preview.siteName),
    meta('property', 'og:title', preview.title),
    meta('property', 'og:description', preview.description),
    meta('property', 'og:url', preview.url),
    meta('property', 'og:image', preview.image),
    meta('property', 'og:image:secure_url', preview.image.startsWith('https://') ? preview.image : ''),
    meta('property', 'og:image:alt', preview.image ? preview.imageAlt : ''),
    meta('name', 'twitter:card', preview.image ? 'summary_large_image' : 'summary'),
    meta('name', 'twitter:title', preview.title),
    meta('name', 'twitter:description', preview.description),
    meta('name', 'twitter:image', preview.image),
  ].filter(Boolean).join('\n    ');
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(preview.title)}</title>`)
    .replace(/<\/head>/i, `    ${tags}\n  </head>`);
};

export default async (request, context) => {
  // Personas y otros pedidos: la página sigue su camino normal (devolver nada = no intervenir)
  if (request.method !== 'GET' || !PREVIEW_BOTS.test(request.headers.get('user-agent') || '')) return;
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/shop\/([^/]+)(?:\/p\/([^/]+))?\/?$/);
  if (!match) return;

  let preview = null;
  try {
    preview = await buildPreview({
      shopId: decodeURIComponent(match[1]),
      productId: match[2] ? decodeURIComponent(match[2]) : null,
      pageUrl: `${url.origin}${url.pathname}`,
      origin: url.origin,
    });
  } catch (error) {
    console.error(`link-preview: ${error.message}`);
  }
  if (!preview) return;

  const response = await context.next();
  if (!(response.headers.get('content-type') || '').includes('text/html')) return response;
  const html = await response.text();
  const headers = new Headers(response.headers);
  headers.delete('content-length');
  headers.delete('etag');
  return new Response(injectPreview(html, preview), { status: response.status, headers });
};

export const config = { path: '/shop/*' };
