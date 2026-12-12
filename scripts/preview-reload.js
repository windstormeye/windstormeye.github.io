/* global hexo */
'use strict';

if (hexo.extend.console.alias[hexo.env.cmd] === 'server' && !hexo.env.args.static && !hexo.env.args.s) {
  const endpoint = '/__preview/revision';
  let revision = Date.now();

  // Deleted routes must return 404 even if an older build still exists in public/.
  hexo.extend.filter.unregister('server_middleware', require('hexo-server/lib/middlewares/static'));

  // Hexo has replaced the in-memory routes by the time it emits this event.
  hexo.on('generateAfter', () => { revision++; });

  hexo.extend.filter.register('server_middleware', app => {
    app.use((_req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      next();
    });
    app.use(endpoint, (_req, res) => res.end(String(revision)));
  }, 1);

  hexo.extend.filter.register('after_render:html', html => {
    const script = `<script>
      async function checkPreviewRevision() {
        if (document.hidden) {
          document.addEventListener('visibilitychange', checkPreviewRevision, { once: true });
          return;
        }
        try {
          const response = await fetch('${endpoint}', { cache: 'no-store' });
          if (response.ok && await response.text() !== '${revision}') {
            location.reload();
            return;
          }
        } catch {
          // The preview server may be restarting.
        }
        setTimeout(checkPreviewRevision, 1000);
      }
      setTimeout(checkPreviewRevision, 1000);
    </script>`;
    return html.replace('</body>', script + '</body>');
  });
}
