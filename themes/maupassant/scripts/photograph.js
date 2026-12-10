/* global hexo */
'use strict';

const marked = require('marked');
const sharp = require('sharp');
const { unescapeHTML } = require('hexo-util');
const { existsSync } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// The content hash identifies the original; the recipe identifies its rendering.
const previewSize = 640;
const jpegQuality = 82;
const previewRecipe = `${previewSize}-jpeg${jpegQuality}-png-${sharp.versions.sharp}`;
let collection = { categories: [], timelineHtml: '' };

// Marked resolves link definitions across the whole document. Retain their exact
// Markdown (including escaped titles) when handing the timeline to Hexo separately.
class CollectionTokenizer extends marked.Tokenizer {
  constructor() {
    super();
    this.definitionSource = new Map();
  }

  def(source) {
    const token = super.def(source);
    if (token && !this.lexer.tokens.links[token.tag]) this.definitionSource.set(token.tag, token.raw);
    return token;
  }

  hr(source) {
    const token = super.hr(source);
    if (token && token.raw.trim() === '---') {
      const definitions = Object.keys(this.lexer.tokens.links).map(tag => this.definitionSource.get(tag));
      token.timeline = [...definitions, source.slice(token.raw.length)].join('\n\n');
    }
    return token;
  }
}

function resolveImage(href, pageUrl) {
  try {
    const url = new URL(href, pageUrl);
    return url.origin === pageUrl.origin ? url.pathname + url.search + url.hash : url.href;
  } catch {
    return href;
  }
}

function readCollection(page) {
  const categories = [];
  const covers = new Map((page.featured_albums || []).map(entry => [entry.album, entry.cover]));
  const pageUrl = new URL(page.permalink);
  const blocks = marked.lexer(page._content, {
    ...marked.defaults, ...hexo.config.marked, tokenizer: new CollectionTokenizer()
  });
  // Inspect root blocks only. Fenced code, tables and quoted rules aren't dividers.
  const divider = blocks.findIndex(block => block.type === 'hr' && block.timeline !== undefined);
  const projects = divider < 0 ? blocks : blocks.slice(0, divider);
  const timeline = divider < 0 ? '' : blocks[divider].timeline;
  const sources = new Set();
  const timelineBlocks = divider < 0 ? [] : blocks.slice(divider + 1);
  marked.walkTokens(timelineBlocks, token => {
    if (token.type === 'image') sources.add(resolveImage(token.href, pageUrl));
  });
  let category;
  let album;
  let configuredCoverNumber;
  let markedCoverNumber;

  for (const block of projects) {
    if (block.type === 'heading' && block.depth === 1) {
      category = { title: block.text.trim(), albums: [] };
      categories.push(category);
      album = undefined;
    } else if (block.type === 'heading' && block.depth === 2) {
      if (!category) {
        category = { title: '', albums: [] };
        categories.push(category);
      }
      const title = block.text.trim();
      const dated = /^(\d{4}(?:\.\d{1,2}){0,2}(?:~[\d.]+)?)\s+(.+)$/.exec(title);
      album = { title: dated ? dated[2] : title, date: dated ? dated[1] : '', photos: [] };
      configuredCoverNumber = Number(covers.get(title)) || 1;
      markedCoverNumber = undefined;
      category.albums.push(album);
    } else if (album) {
      marked.walkTokens([block], token => {
        // walkTokens visits **![alt](url)** immediately before its image.
        if (token.type === 'strong' && token.tokens.length === 1 && token.tokens[0].type === 'image') {
          markedCoverNumber ??= album.photos.length + 1;
        }
        if (token.type !== 'image') return;
        const src = resolveImage(token.href, pageUrl);
        sources.add(src);
        album.photos.push({ src, alt: unescapeHTML(token.text) });
        const coverNumber = markedCoverNumber ?? configuredCoverNumber;
        if (album.photos.length === 1 || album.photos.length === coverNumber) album.cover = src;
      });
    }
  }

  for (const group of categories) {
    group.albums = group.albums.filter(item => item.photos.length);
  }
  return { categories, timeline, sources, pageUrl };
}

// At render time even a standalone photo is a link, thanks to walkTokens below.
function renderPhotoParagraph({ tokens }) {
  const content = tokens.filter(token => token.type !== 'br' && !(token.type === 'text' && !token.text.trim()));
  const photosOnly = content.length && content.every(token =>
    token.type === 'link' && token.tokens.length === 1 && token.tokens[0].type === 'image');
  if (!photosOnly) return false; // Use the usual Markdown paragraph renderer for prose.
  return `<p class="timeline-photos">${this.parser.parseInline(tokens)}</p>\n`;
}

function renderTimeline(markdown, pageUrl, previews) {
  if (!markdown) return '';
  const linkedImages = new WeakSet();
  return hexo.render.renderSync({ engine: 'md', text: markdown }, {
    lazyload: true,
    prependRoot: false,
    extensions: { renderers: { paragraph: renderPhotoParagraph } },
    walkTokens(token) {
      if (token.type === 'link') {
        marked.walkTokens(token.tokens, child => linkedImages.add(child));
      } else if (token.type === 'image') {
        const href = token.href;
        token.href = previews.get(resolveImage(href, pageUrl)) || href;
        // Preserve the author's link, or make a standalone photo open its original.
        if (!linkedImages.has(token)) {
          const image = { ...token };
          linkedImages.add(image);
          Object.assign(token, { type: 'link', href, title: null, tokens: [image] });
        }
      }
    }
  });
}

hexo.extend.helper.register('photograph_collection', () => collection);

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
    collection = { categories: [], timelineHtml: '' };
    return [];
  }
  const { categories, timeline, sources, pageUrl } = readCollection(page);
  const assets = new Map(this.model('Asset').map(asset => [asset.path, asset]));
  const cache = this.model('Cache');
  const directory = path.join(this.base_dir, 'node_modules', '.cache', 'photograph', previewRecipe);
  const jobs = new Map();
  for (const src of sources) {
    if (!src.startsWith(this.config.root) || src.startsWith('//')) continue;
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
      let name, cached;
      try {
        name = await ensurePreview(job.source, hash, directory, cachedNames);
        cached = path.join(directory, name);
        const [preview, original] = await Promise.all([fs.stat(cached), fs.stat(job.source)]);
        if (preview.size >= original.size) continue;
      } catch (err) {
        this.log.warn('摄影缩略图生成失败，使用原图 %s: %s', job.urls[0], err.message);
        continue;
      }
      const route = 'photograph/thumbnails/' + previewRecipe + '/' + name;
      // Hexo keeps the cache entry when watch mode removes an unused thumbnail.
      const modified = !cache.findById('public/' + route) || !existsSync(path.join(this.public_dir, route));
      for (const src of job.urls) previews.set(src, this.config.root + route);
      routes.push({
        path: route,
        data: { modified, data: () => fs.readFile(cached) }
      });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  for (const { albums } of categories) {
    for (const album of albums) {
      album.cover = previews.get(album.cover) || album.cover;
      for (const photo of album.photos) photo.thumb = previews.get(photo.src) || photo.src;
    }
  }
  collection = { categories, timelineHtml: renderTimeline(timeline, pageUrl, previews) };
  return routes;
});
