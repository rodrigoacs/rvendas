import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: {
    // Em dev a API fica atrás do proxy do Vite: mesma origem, o cookie de sessão funciona sem CORS.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
