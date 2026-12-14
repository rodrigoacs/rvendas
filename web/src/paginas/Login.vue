<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Campo from '../componentes/Campo.vue';
import { erroDoCampo } from '../composables/formatar.js';
import { useSessao } from '../composables/useSessao.js';

const { entrar } = useSessao();
const router = useRouter();
const route = useRoute();
const login = ref('');
const senha = ref('');
const erro = ref(null);
const enviando = ref(false);

async function enviar() {
  enviando.value = true;
  erro.value = null;
  try {
    await entrar(login.value, senha.value);
    router.replace(typeof route.query.voltar === 'string' && route.query.voltar.startsWith('/') ? route.query.voltar : { name: 'venda' });
  } catch (e) {
    erro.value = e;
  } finally {
    enviando.value = false;
  }
}
</script>

<template>
  <main class="login">
    <header class="faixa">
      <h1>Real Material</h1>
      <p>Vendas e estoque</p>
    </header>
    <form class="bloco" novalidate @submit.prevent="enviar">
      <div v-if="erro && !erro.campos" class="aviso erro" role="alert">
        {{ erro.status === 0 ? 'Sem conexão com o servidor.' : erro.message }}
      </div>
      <Campo v-slot="c" rotulo="Usuário" :erro="erroDoCampo(erro, 'login')">
        <input :id="c.id" v-model="login" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
      </Campo>
      <Campo v-slot="c" rotulo="Senha" :erro="erroDoCampo(erro, 'senha')">
        <input :id="c.id" v-model="senha" type="password" autocomplete="current-password" required :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
      </Campo>
      <button type="submit" class="primario largo" :disabled="enviando">{{ enviando ? 'Entrando...' : 'Entrar' }}</button>
    </form>
  </main>
</template>

<style scoped>
.login {
  max-width: 24rem;
  margin: 0 auto;
  padding: var(--espaco-4) var(--espaco-3);
}
.faixa {
  background: var(--azul);
  border-bottom: 4px solid var(--amarelo);
  color: #fff;
  border-radius: var(--raio) var(--raio) 0 0;
  padding: var(--espaco-4) var(--espaco-3) var(--espaco-3);
}
.faixa h1 {
  margin: 0;
  font-weight: 800;
}
.faixa p {
  margin: 0;
}
form {
  border-radius: 0 0 var(--raio) var(--raio);
}
.largo {
  width: 100%;
}
</style>
