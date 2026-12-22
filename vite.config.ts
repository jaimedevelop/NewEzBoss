import { defineConfig, loadEnv } from 'vite';
import { securityHeaders } from './scripts/security-headers.mjs';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };
  return {
  define: {
    'import.meta.env.EZBOSS_LOCAL_GOOGLE_ID': JSON.stringify(env.EZBOSS_USE_RAILWAY === 'true' ? env.EZBOSS_GOOGLE_CLIENT_ID || '' : ''),
    ...(env.VITE_AUTH_PROVIDER === 'better-auth' ? { 'import.meta.env.VITE_API_URL': JSON.stringify('/api') } : {}),
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.VITE_APP_VERSION || '0.34.15'),
    'import.meta.env.VITE_BUILD_ID': JSON.stringify(process.env.RAILWAY_GIT_COMMIT_SHA || process.env.COMMIT_REF || new Date().toISOString()),
  },
  plugins: [react(), {
    name: 'deployment-security-headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: securityHeaders(env) });
    },
  }],
  // Only values explicitly needed by browser code may be injected into a
  // client build. Adding a VITE_ secret to a hosting environment is not
  // enough to expose it accidentally.
  envPrefix: [
    'VITE_API_URL',
    'VITE_AUTH_PROVIDER',
    'VITE_AUTH0_AUDIENCE',
    'VITE_AUTH0_CLIENT_ID',
    'VITE_AUTH0_DOMAIN',
    'VITE_STRIPE_PUBLISHABLE_KEY',
  ],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  appType: 'spa',
  server: {
    port: 5173,
    strictPort: true,
    proxy: env.EZBOSS_USE_RAILWAY === 'true' ? {
      // Alpha's gateway routes both services and expects the full /api path.
      '^/api(?:/|[?]|$)': {
        target: 'https://alpha.ezboss.pro',
        changeOrigin: true,
        cookieDomainRewrite: '',
        configure(proxy) {
          proxy.on('proxyReq', (outgoing, req) => {
            // Translate only same-origin browser requests from this dev server.
            if (req.headers.host === 'localhost:5173' &&
                req.headers.origin === 'http://localhost:5173' &&
                req.headers['sec-fetch-site'] === 'same-origin') {
              outgoing.setHeader('Origin', 'https://alpha.ezboss.pro');
            }
          });
        },
      },
    } : {
      '^/api/auth(?:/|[?]|$)': process.env.AUTH_SERVICE_INTERNAL_URL || 'http://127.0.0.1:3005',
      '^/api(?:/|[?]|$)': {
        target: 'http://localhost:3000',
        rewrite: (path) => path.replace(/^\/api\/?/, '/'),
      },
    },
    middlewareMode: false,
    fs: {
      strict: false,
    },
  },
  };
});
