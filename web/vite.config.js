import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import ui from '@nuxt/ui/vite';
import theme from './nuxt-ui-theme.js';

export default defineConfig({
  plugins: [
    vue(),
    ui({
      colorMode: false, // só tema claro
      // Põe no build os ícones que as telas usam. Sem isto, o navegador os busca em api.iconify.design.
      icon: { clientBundle: { scan: true } },
      // `finish` é o marinho do botão que conclui. Os valores das cores ficam em src/nuxt-bridge.css.
      theme: { colors: ['primary', 'success', 'warning', 'error', 'finish'] },
      ui: theme,
    }),
  ],
  server: {
    // Em dev a API fica atrás do proxy do Vite: mesma origem, o cookie de sessão funciona sem CORS.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
