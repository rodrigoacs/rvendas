import { computed, ref } from 'vue';
import { api } from '../api/cliente.js';

const usuario = ref(null);
let verificado = false;

export function useSessao() {
  return {
    usuario,
    ehAdmin: computed(() => usuario.value?.papel === 'admin'),

    /** Pergunta à API quem está logado, uma vez por carga da página. */
    async carregar() {
      if (verificado) return usuario.value;
      try {
        usuario.value = (await api.get('/auth/eu')).usuario;
      } catch (erro) {
        if (erro.status !== 401) throw erro;
        usuario.value = null;
      }
      verificado = true;
      return usuario.value;
    },

    async entrar(login, senha) {
      usuario.value = (await api.post('/auth/login', { login, senha })).usuario;
      verificado = true;
    },

    async sair() {
      await api.post('/auth/logout').catch(() => {});
      usuario.value = null;
    },

    esquecer() {
      usuario.value = null;
    },
  };
}
