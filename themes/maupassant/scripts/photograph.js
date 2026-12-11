/* global hexo */
'use strict';

const marked = require('marked');
const { unescapeHTML } = require('hexo-util');
const { generatePreviews } = require('../lib/previews');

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

hexo.extend.generator.register('photograph_previews', async function(locals) {
  const page = locals.pages.findOne({ layout: 'photograph' });
  if (!page) {
    collection = { categories: [], timelineHtml: '' };
    return [];
  }
  const { categories, timeline, sources, pageUrl } = readCollection(page);
  const { previews, routes } = await generatePreviews(this, sources, '摄影');
  for (const { albums } of categories) {
    for (const album of albums) {
      album.cover = previews.get(album.cover) || album.cover;
      for (const photo of album.photos) photo.thumb = previews.get(photo.src) || photo.src;
    }
  }
  collection = { categories, timelineHtml: renderTimeline(timeline, pageUrl, previews) };
  return routes;
});
