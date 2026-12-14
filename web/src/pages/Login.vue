<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import FormField from '../components/FormField.vue';
import { fieldError } from '../composables/format.js';
import { useSession } from '../composables/useSession.js';

const { login: signIn } = useSession();
const router = useRouter();
const route = useRoute();
const login = ref('');
const password = ref('');
const error = ref(null);
const sending = ref(false);

async function send() {
  sending.value = true;
  error.value = null;
  try {
    await signIn(login.value, password.value);
    router.replace(typeof route.query.back === 'string' && route.query.back.startsWith('/') ? route.query.back : { name: 'sale' });
  } catch (e) {
    error.value = e;
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <main class="login">
    <header class="banner">
      <h1>RVendas</h1>
      <p>Vendas e estoque</p>
    </header>
    <form class="block" novalidate @submit.prevent="send">
      <div v-if="error && !error.fields" class="notice error" role="alert">
        {{ error.status === 0 ? 'Sem conexão com o servidor.' : error.message }}
      </div>
      <FormField v-slot="f" label="Usuário" :error="fieldError(error, 'login')">
        <input :id="f.id" v-model="login" autocomplete="username" autocapitalize="none" spellcheck="false" required autofocus :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <FormField v-slot="f" label="Senha" :error="fieldError(error, 'password')">
        <input :id="f.id" v-model="password" type="password" autocomplete="current-password" required :aria-invalid="f.invalid" :aria-describedby="f.describedby" />
      </FormField>
      <button type="submit" class="primary full" :disabled="sending">{{ sending ? 'Entrando...' : 'Entrar' }}</button>
    </form>
  </main>
</template>

<style scoped>
/* Tela de entrada da HIG: título grande centrado, formulário num grupo logo abaixo. */
.login {
  max-width: 24rem;
  margin: 0 auto;
  padding: 12vh var(--space-3) var(--space-4);
}
.banner {
  text-align: center;
  margin-bottom: var(--space-4);
}
.banner h1 {
  margin: 0 0 var(--space-1);
}
.banner p {
  margin: 0;
  color: var(--text-muted);
}
form .primary {
  margin-top: var(--space-2);
}
.full {
  width: 100%;
}
</style>
