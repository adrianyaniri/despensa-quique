import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { resolve } from 'path';

export default defineConfig({
  plugins: [
    tailwindcss(),
    {
      name: 'dev-clean-urls',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const pathname = req.url.split('?')[0];
          const query = req.url.includes('?') ? '?' + req.url.split('?')[1] : '';

          if (pathname === '/admin' || pathname === '/admin/') {
            req.url = '/admin/index.html' + query;
          } else if (pathname === '/precios' || pathname === '/precios/') {
            res.writeHead(301, { Location: '/catalogo' + query });
            res.end();
            return;
          } else if (pathname === '/catalogo' || pathname === '/catalogo/') {
            req.url = '/catalogo/index.html' + query;
          } else if (pathname === '/ofertas' || pathname === '/ofertas/') {
            req.url = '/ofertas/index.html' + query;
          } else if (pathname === '/eventos' || pathname === '/eventos/') {
            req.url = '/eventos/index.html' + query;
          } else if (pathname === '/ig' || pathname === '/ig/') {
            req.url = '/ig/index.html' + query;
          }
          next();
        });
      },
    },
  ],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        catalogo: resolve(import.meta.dirname, 'catalogo/index.html'),
        precios: resolve(import.meta.dirname, 'precios/index.html'),
        ofertas: resolve(import.meta.dirname, 'ofertas/index.html'),
        eventos: resolve(import.meta.dirname, 'eventos/index.html'),
        admin: resolve(import.meta.dirname, 'admin/index.html'),
        ig: resolve(import.meta.dirname, 'ig/index.html'),
      },
    },
  },
});
