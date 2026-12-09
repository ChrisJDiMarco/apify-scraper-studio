const fs = require('node:fs');
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_THUMBNAIL_BYTES = 160 * 1024;
const MAX_CACHE_ENTRIES = 48;
const cache = new Map();

async function thumbnail(filename) {
  const stat = await fs.promises.stat(filename).catch(() => null);
  if (!stat?.isFile() || !stat.size || stat.size > MAX_SOURCE_BYTES) return '';
  const revision = stat.mtimeMs + ':' + stat.size;
  const previous = cache.get(filename);
  if (previous?.revision === revision) {
    cache.delete(filename);
    cache.set(filename, previous);
    return previous.promise;
  }
  const promise = Promise.resolve().then(async () => {
    const sharp = require('sharp');
    const image = await sharp(filename, { limitInputPixels: 24_000_000 })
      .resize(640, 400, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    return image.length <= MAX_THUMBNAIL_BYTES ? 'data:image/webp;base64,' + image.toString('base64') : '';
  }).catch(() => {
    // Full-size files still open through the usual viewer. Keep small PNG previews usable on hosts without a resize codec.
    if (stat.size > MAX_THUMBNAIL_BYTES) return '';
    return fs.promises.readFile(filename)
      .then(image => image.length <= MAX_THUMBNAIL_BYTES && image.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
        ? 'data:image/png;base64,' + image.toString('base64') : '').catch(() => '');
  });
  cache.set(filename, { revision, promise });
  if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
  return promise;
}

module.exports = { thumbnail };
