import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router.js';
import { aoNaoAutenticado } from './api/cliente.js';
import { useSessao } from './composables/useSessao.js';
import './estilo.css';

// Sessão expirou no meio do uso: volta ao login e depois para onde estava.
aoNaoAutenticado(() => {
  useSessao().esquecer();
  const atual = router.currentRoute.value;
  if (atual.name !== 'login') router.push({ name: 'login', query: { voltar: atual.fullPath } });
});

createApp(App).use(router).mount('#app');
