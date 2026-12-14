import { createRouter, createWebHistory } from 'vue-router';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'inicio', component: () => import('./paginas/Inicio.vue') },
    // A tela de login chega na fase 9; a rota já existe para o cliente da API redirecionar o 401.
    { path: '/login', name: 'login', component: () => import('./paginas/Inicio.vue') },
  ],
});
