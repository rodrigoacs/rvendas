import { createApp } from 'vue';
import ui from '@nuxt/ui/vue-plugin';
import App from './App.vue';
import { router } from './router.js';
import { onUnauthenticated } from './api/client.js';
import { useSession } from './composables/useSession.js';
import { vStack } from './directives/stack.js';
import './main.css';

// Sessão expirou no meio do uso: volta ao login e depois para onde estava.
onUnauthenticated(() => {
  useSession().forget();
  const current = router.currentRoute.value;
  if (current.name !== 'login') router.push({ name: 'login', query: { back: current.fullPath } });
});

createApp(App).use(router).use(ui).directive('stack', vStack).mount('#app');
