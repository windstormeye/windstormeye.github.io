'use strict';

// Shared by scripts/photograph.js and scripts/collections.js: encode small
// previews of local images and serve them under photograph/thumbnails/.

const sharp = require('sharp');
const { existsSync } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// The content hash identifies the original; the recipe identifies its rendering.
const previewSize = 640;
const jpegQuality = 82;
const previewRecipe = `${previewSize}-jpeg${jpegQuality}-png-${sharp.versions.sharp}`;

// Cache encoded previews outside source/ and public/ so watch and clean builds
// can use the same files. Rename only completed images into the shared cache.
async function ensurePreview(source, hash, directory, cachedNames) {
  for (const name of [hash + '.jpg', hash + '.png']) {
    if (cachedNames.has(name)) return name;
  }

  const image = sharp(source);
  const { hasAlpha } = await image.metadata();
  const name = hash + (hasAlpha ? '.png' : '.jpg');
  const cached = path.join(directory, name);
  const temp = cached + '.' + randomUUID();
  try {
    image.autoOrient().resize({ width: previewSize, height: previewSize, fit: 'inside', withoutEnlargement: true });
    if (hasAlpha) image.png();
    else image.jpeg({ quality: jpegQuality });
    await image.toFile(temp);
    await fs.rename(temp, cached);
    return name;
  } finally {
    await fs.rm(temp, { force: true });
  }
}

// `sources` are root-relative image URLs. Returns the routes to generate and a
// Map from each source that got a (smaller) preview to the preview's URL.
async function generatePreviews(ctx, sources, label) {
  const previews = new Map();
  const assets = new Map(ctx.model('Asset').map(asset => [asset.path, asset]));
  const cache = ctx.model('Cache');
  const directory = path.join(ctx.base_dir, 'node_modules', '.cache', 'photograph', previewRecipe);
  const jobs = new Map();
  for (const src of sources) {
    if (!src.startsWith(ctx.config.root) || src.startsWith('//')) continue;
    const pathname = new URL(src, ctx.config.url).pathname;
    if (!/\.(jpe?g|png|webp|avif)$/i.test(pathname)) continue;
    let assetPath = pathname.slice(ctx.config.root.length);
    try {
      assetPath = decodeURIComponent(assetPath);
    } catch {
      // A literal percent sign in a filename need not be a URL escape.
    }
    const asset = assets.get(assetPath);
    const hash = asset && cache.findById(asset._id)?.hash;
    if (!hash) continue;
    if (!jobs.has(hash)) jobs.set(hash, { source: asset.source, urls: [] });
    jobs.get(hash).urls.push(src);
  }
  await fs.mkdir(directory, { recursive: true });
  const cachedNames = new Set(await fs.readdir(directory));
  const routes = [];
  const pending = jobs.entries();
  const worker = async () => {
    for (const [hash, job] of pending) {
      let name, cached;
      try {
        name = await ensurePreview(job.source, hash, directory, cachedNames);
        cached = path.join(directory, name);
        const [preview, original] = await Promise.all([fs.stat(cached), fs.stat(job.source)]);
        if (preview.size >= original.size) continue;
      } catch (err) {
        ctx.log.warn('%s缩略图生成失败，使用原图 %s: %s', label, job.urls[0], err.message);
        continue;
      }
      const route = 'photograph/thumbnails/' + previewRecipe + '/' + name;
      // Hexo keeps the cache entry when watch mode removes an unused thumbnail.
      const modified = !cache.findById('public/' + route) || !existsSync(path.join(ctx.public_dir, route));
      for (const src of job.urls) previews.set(src, ctx.config.root + route);
      routes.push({
        path: route,
        data: { modified, data: () => fs.readFile(cached) }
      });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { previews, routes };
}

module.exports = { generatePreviews };
