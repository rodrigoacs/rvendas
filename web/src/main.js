import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router.js';
import { aoNaoAutenticado } from './api/cliente.js';
import './estilo.css';

aoNaoAutenticado(() => {
  if (router.currentRoute.value.name !== 'login') router.push({ name: 'login' });
});

createApp(App).use(router).mount('#app');
