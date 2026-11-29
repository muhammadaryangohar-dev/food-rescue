import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The backend's CORS rule allows http://localhost:5173 (CLIENT_URL), so keep that port.
  server: { port: 5173, strictPort: true },
});
