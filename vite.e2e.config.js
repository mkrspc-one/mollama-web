import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import base from './vite.config.js';

// Local end-to-end check: the web app against a Mollama server on the test database (model-trial/e2e-server.mjs).
const SERVER = process.env.E2E_SERVER || 'http://localhost:8390';
// The server allows the suite's own addresses, 8380 to 8389, as origins.
const toServer = { target: SERVER, changeOrigin: true, headers: { origin: 'http://localhost:8389' } };
const live = { ...toServer, ws: true, bypass: (req) => (req.headers.upgrade ? undefined : req.url) };

export default defineConfig((env) => {
  const shared = base(env);
  return {
    ...shared,
    plugins: [react()],
    server: { port: 8097, strictPort: true, proxy: { '/api': toServer, '/notifications': live, '/devices': live } },
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api/v1'), 'import.meta.env.VITE_WS_BASE_URL': JSON.stringify('ws://localhost:8097') }
  };
});
