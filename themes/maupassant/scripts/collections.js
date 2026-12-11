/* global hexo */
'use strict';

// 文章合集：tag 写成《中南半岛》这种带书名号的形式，就自动归成一个合集。
// - 合集不进标签云，在「总览」页顶部展示，样式和摄影页的画册一致
// - 封面取合集里最新一篇文章的第一张图（最新一篇没有图就往前找）
// - 在总览页点合集，下面的列表就地换成这个合集的文章；合集有新文章时自动排到第一位

const { generatePreviews } = require('../lib/previews');

const COLLECTION_TAG = /^《(.+)》$/;
let collections = [];

function isCollection(name) {
  return COLLECTION_TAG.test(name || '');
}

// 和 scripts/photograph.js 的 resolveImage 一致：站内图片解析成根路径
function firstImage(post) {
  const match = /<img [^>]*src=['"]([^'"]+)['"]/i.exec(post.content || '');
  if (!match || match[1].startsWith('data:')) return '';
  try {
    const base = new URL(post.permalink);
    const url = new URL(match[1], base);
    return url.origin === base.origin ? url.pathname + url.search + url.hash : url.href;
  } catch {
    return '';
  }
}

hexo.extend.helper.register('is_collection', isCollection);
hexo.extend.helper.register('post_collections', () => collections);

hexo.extend.generator.register('collection_covers', async function(locals) {
  const items = [];
  locals.tags.forEach(tag => {
    if (!isCollection(tag.name) || !tag.length) return;
    const posts = tag.posts.sort('date').toArray();
    let cover = '';
    for (let i = posts.length - 1; i >= 0 && !cover; i--) cover = firstImage(posts[i]);
    items.push({
      name: tag.name,
      title: COLLECTION_TAG.exec(tag.name)[1],
      path: tag.path,
      // 合集从哪年哪月开始，对应摄影页画册标题里的日期
      date: posts[0].date.format('YYYY.MM'),
      updated: posts[posts.length - 1].date.valueOf(),
      cover,
      posts: posts.reverse()
    });
  });
  // 最近更新的合集排在前面
  items.sort((a, b) => b.updated - a.updated);

  const { previews, routes } = await generatePreviews(this, new Set(items.map(item => item.cover)), '合集封面');
  for (const item of items) item.cover = previews.get(item.cover) || item.cover;
  collections = items;
  return routes;
});
