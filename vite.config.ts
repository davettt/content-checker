import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { isHtmlContentType, validateTarget } from './src/services/urlGuard';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      // Mirrors functions/api/fetch.ts for local development. Both share the
      // same guard module so the two cannot drift apart again.
      name: 'dev-fetch-proxy',
      configureServer(server) {
        server.middlewares.use('/api/fetch', async (req, res) => {
          const url = new URL(req.url ?? '', 'http://localhost');
          const guard = validateTarget(url.searchParams.get('url'));

          if (!guard.ok) {
            res.statusCode = guard.status;
            res.end(guard.message);
            return;
          }

          try {
            const response = await fetch(guard.url.toString(), {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (compatible; ContentChecker/1.0; +https://contentchecker.davidtiong.com)',
                Accept: 'text/html,application/xhtml+xml',
              },
              redirect: 'follow',
            });

            if (!isHtmlContentType(response.headers.get('content-type'))) {
              res.statusCode = 400;
              res.end('URL did not return HTML content');
              return;
            }

            const html = await response.text();
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(html);
          } catch (err) {
            res.statusCode = 502;
            const message =
              err instanceof Error ? err.message : 'Failed to fetch';
            res.end(`Could not fetch the page: ${message}`);
          }
        });
      },
    },
  ],
});
