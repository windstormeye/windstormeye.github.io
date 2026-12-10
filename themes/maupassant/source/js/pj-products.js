/*
 * 关于页「作品 ｜ PJ.Studio」：每次打开页面时从 App Store 实时拉取 App 信息，
 * 按最近更新时间排序渲染。要展示哪些 App 由 about/index.md 里 .pj-products
 * 下的 <a data-app-id> 链接决定；拉取失败或 JS 不可用时，这些链接本身就是兜底内容。
 * 改动本文件后，记得同步更新 about/index.md 里 <script> 的 ?v= 参数，避免浏览器缓存旧版本。
 *
 * <a> 上可用的属性：
 *   data-app-id  App Store ID（必填）
 *   data-site    官网地址，有则显示「官网」按钮
 *   data-note    名称后的小字备注
 *   href         兜底链接（指向 App Store）
 */
(function () {
  var root = document.querySelector('.pj-products');
  if (!root || !window.fetch) return;

  var country = root.getAttribute('data-country') || 'cn';
  var configs = [].map.call(root.querySelectorAll('a[data-app-id]'), function (a) {
    return {
      id: a.getAttribute('data-app-id'),
      site: a.getAttribute('data-site') || '',
      note: a.getAttribute('data-note') || ''
    };
  });
  if (!configs.length) return;
  var byId = {};
  configs.forEach(function (c) { byId[c.id] = c; });

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function link(cls, href, text) {
    var a = el('a', cls, text);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  function formatDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function platforms(app) {
    if (app.kind === 'mac-software') return ['macOS'];
    var devices = (app.supportedDevices || []).join(',');
    var list = [];
    if (/iPhone/.test(devices)) list.push('iOS');
    if (/iPad/.test(devices)) list.push('iPadOS');
    if (/MacDesktop/.test(devices)) list.push('macOS');
    if (/Watch/.test(devices)) list.push('watchOS');
    return list.length ? list : ['iOS'];
  }

  // 取描述开头、第一个「【小标题】」/ 列表 / 链接之前的段落作为简介
  function summary(desc) {
    var out = [];
    var lines = (desc || '').split('\n');
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) { if (out.length) out.push(''); continue; }
      if (/^[【•·\-\*]/.test(line) || /https?:\/\//.test(line) || /[:：]$/.test(line)) break;
      out.push(line);
    }
    return out.join('\n').replace(/\n{2,}/g, '\n').trim();
  }

  function resize(url, size) {
    return url.replace(/\/\d+x\d+bb\.(\w+)$/, '/' + size + 'bb.$1');
  }

  function render(apps) {
    root.innerHTML = '';
    apps.forEach(function (app) {
      var cfg = byId[String(app.trackId)] || {};
      var isMac = app.kind === 'mac-software';
      var card = el('section', 'pj-card');

      var head = el('div', 'pj-head');
      var icon = el('img', 'pj-icon nofancybox');
      icon.src = app.artworkUrl512 || app.artworkUrl100;
      icon.alt = '';
      icon.loading = 'lazy';
      head.appendChild(icon);

      var body = el('div', 'pj-body');
      var titlebar = el('div', 'pj-titlebar');
      var h3 = el('h3');
      h3.appendChild(link('', cfg.site || app.trackViewUrl, app.trackName));
      if (cfg.note) h3.appendChild(el('small', '', '（' + cfg.note + '）'));
      titlebar.appendChild(h3);

      var links = el('p', 'pj-links');
      links.appendChild(link('pj-btn pj-btn-primary', app.trackViewUrl, '在 App Store 查看'));
      if (cfg.site) links.appendChild(link('pj-btn', cfg.site, '官网'));
      titlebar.appendChild(links);
      body.appendChild(titlebar);

      var meta = el('p', 'pj-meta');
      meta.appendChild(el('span', 'pj-version', 'v' + app.version + ' · ' + formatDate(app.currentVersionReleaseDate) + '更新'));
      platforms(app).forEach(function (p) { meta.appendChild(el('span', 'pj-platform', p)); });
      body.appendChild(meta);

      var desc = summary(app.description);
      if (desc) body.appendChild(el('p', 'pj-desc', desc));

      head.appendChild(body);
      card.appendChild(head);

      // 只用 iPhone 截图（Mac App 则是 Mac 截图），不用 iPad 截图
      var shots = app.screenshotUrls || [];
      if (shots.length) {
        var strip = el('div', 'pj-shots ' + (isMac ? 'pj-shots-wide' : 'pj-shots-phone'));
        shots.forEach(function (src) {
          var a = el('a', 'pj-shot');
          a.href = resize(src, '1200x1200');
          a.target = '_blank';
          a.rel = 'noopener';
          a.setAttribute('data-gallery', 'pj-' + app.trackId);
          var img = el('img', 'nofancybox');
          img.src = src;
          img.alt = '';
          img.loading = 'lazy';
          a.appendChild(img);
          strip.appendChild(a);
        });
        card.appendChild(strip);
      }
      root.appendChild(card);
    });

    // 主题的 fancybox 是异步加载的：已就绪时给截图接上灯箱，否则点击在新标签页打开大图
    var $ = window.jQuery;
    if ($ && $.fn && $.fn.fancybox) {
      $(root).find('a.pj-shot').each(function () {
        $(this).attr('rel', $(this).attr('data-gallery')).removeAttr('target');
      }).fancybox();
    }
  }

  root.classList.add('pj-loading');
  var url = 'https://itunes.apple.com/lookup?country=' + encodeURIComponent(country) +
    '&entity=software&id=' + configs.map(function (c) { return c.id; }).join(',') +
    '&_ts=' + Date.now();

  fetch(url, { cache: 'no-store' })
    .then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    })
    .then(function (data) {
      var apps = (data.results || []).filter(function (a) { return byId[String(a.trackId)]; });
      if (!apps.length) throw new Error('empty');
      apps.sort(function (a, b) {
        return new Date(b.currentVersionReleaseDate) - new Date(a.currentVersionReleaseDate);
      });
      render(apps);
    })
    .catch(function () {
      // 拉取失败时保留原有链接作为兜底
    })
    .then(function () {
      root.classList.remove('pj-loading');
    });
})();
