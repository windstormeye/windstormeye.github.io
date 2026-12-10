/* global hexo */
'use strict';

const marked = require('marked');
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// The content hash identifies the original; the recipe identifies its rendering.
const previewSize = 640;
const jpegQuality = 82;
const previewRecipe = `${previewSize}-jpeg${jpegQuality}-png-${sharp.versions.sharp}`;
let previewUrls = new Map();

function readAlbums(page, previews) {
  const albums = [];
  const featured = new Map((page.featured_albums || []).map((entry, order) => [
    entry.album, { order, cover: entry.cover }
  ]));
  const pageUrl = new URL(page.permalink);
  let album;

  marked.walkTokens(marked.lexer(page._content), token => {
    if (token.type === 'heading' && token.depth === 2) {
      const heading = token.text.trim();
      const dated = /^(\d{4}(?:\.\d{1,2}){0,2}(?:~[\d.]+)?)\s+(.+)$/.exec(heading);
      album = {
        title: dated ? dated[2] : heading,
        date: dated ? dated[1] : '',
        photos: [],
        featured: featured.get(heading)
      };
      albums.push(album);
    } else if (album && token.type === 'image') {
      const url = new URL(token.href, pageUrl);
      const src = url.origin === pageUrl.origin ? url.pathname + url.search + url.hash : url.href;
      album.photos.push({ src, alt: token.text, thumb: previews.get(src) || src });
    }
  });

  const byTitle = new Intl.Collator('zh-CN', { numeric: true });
  return albums.filter(item => item.photos.length).sort((a, b) => {
    const first = a.featured?.order ?? albums.length;
    const second = b.featured?.order ?? albums.length;
    return first - second || byTitle.compare(a.title, b.title) || byTitle.compare(a.date, b.date);
  }).map(({ featured, ...item }) => {
    const cover = item.photos[(featured?.cover || 1) - 1] || item.photos[0];
    return { ...item, cover: cover.thumb };
  });
}

hexo.extend.helper.register('photograph_albums', function() {
  return readAlbums(this.page, previewUrls);
});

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

hexo.extend.generator.register('photograph_previews', async function(locals) {
  const page = locals.pages.findOne({ layout: 'photograph' });
  const previews = new Map();
  if (!page) {
    previewUrls = previews;
    return [];
  }
  const albums = readAlbums(page, previews);
  const sources = new Set(albums.flatMap(album => album.photos.map(photo => photo.src)));
  const assets = new Map(this.model('Asset').map(asset => [asset.path, asset]));
  const cache = this.model('Cache');
  const directory = path.join(this.base_dir, 'node_modules', '.cache', 'photograph', previewRecipe);
  const jobs = new Map();
  for (const src of sources) {
    if (!src.startsWith(this.config.root)) continue;
    const pathname = new URL(src, page.permalink).pathname;
    if (!/\.(jpe?g|png|webp|avif)$/i.test(pathname)) continue;
    let assetPath = pathname.slice(this.config.root.length);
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
      let name;
      try {
        name = await ensurePreview(job.source, hash, directory, cachedNames);
      } catch (err) {
        this.log.warn('摄影缩略图生成失败，使用原图 %s: %s', job.urls[0], err.message);
        continue;
      }
      const cached = path.join(directory, name);
      const route = 'photograph/thumbnails/' + previewRecipe + '/' + name;
      for (const src of job.urls) previews.set(src, this.config.root + route);
      routes.push({
        path: route,
        data: { modified: !cache.findById('public/' + route), data: () => fs.readFile(cached) }
      });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  previewUrls = previews;
  return routes;
});
