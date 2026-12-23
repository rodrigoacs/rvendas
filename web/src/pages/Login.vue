<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import AppNotice from '../components/AppNotice.vue';
import FormField from '../components/FormField.vue';
import { fieldError } from '../composables/format.js';
import { forget, pruneRemembered, readRemembered } from '../composables/rememberedUsers.js';
import { useBrand } from '../composables/useBrand.js';
import { useSession } from '../composables/useSession.js';

const { login: signIn } = useSession();
const brand = useBrand();
const router = useRouter();
const route = useRoute();
const login = ref('');
const password = ref('');
const error = ref(null);
const sending = ref(false);

// Quem já entrou neste aparelho aparece como botão: toca no nome e digita só a senha.
const known = ref(readRemembered());
const chosen = ref(known.value[0] ?? null); // null: "Outro usuário", com o campo de usuário
const loginInput = ref(null);
const passwordInput = ref(null);
if (chosen.value) login.value = chosen.value.login;

onMounted(async () => {
  brand.load();
  known.value = await pruneRemembered();
  if (chosen.value && !known.value.some((u) => u.login === chosen.value.login)) choose(known.value[0] ?? null);
});

async function choose(u) {
  chosen.value = u;
  login.value = u?.login ?? '';
  password.value = '';
  error.value = null;
  await nextTick();
  (u ? passwordInput : loginInput).value?.inputRef.focus();
}

function forgetDevice() {
  forget();
  known.value = [];
  choose(null);
}

const passwordLabel = computed(() => (chosen.value ? `Senha de ${chosen.value.name}` : 'Senha'));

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
      <img v-if="brand.logo.value" :src="brand.logo.value" alt="" height="72" class="logo" />
      <h1 v-if="brand.name.value">{{ brand.name.value }}</h1>
      <h1 v-else><img src="/rvendas-horizontal.svg" alt="RVendas" width="208" height="50" class="system-logo" /></h1>
      <p class="system">
        <img v-if="brand.name.value" src="/rvendas-horizontal.svg" alt="RVendas" width="75" height="18" />
        <span>{{ brand.name.value ? 'vendas e estoque' : 'Vendas e estoque' }}</span>
      </p>
    </header>

    <form novalidate @submit.prevent="send">
      <AppNotice v-if="error && !error.fields" type="error" role="alert">
        {{ error.status === 0 ? 'Sem conexão com o servidor.' : error.message }}
      </AppNotice>

      <fieldset v-if="known.length" class="people">
        <legend>Quem vai vender?</legend>
        <div class="people-grid">
          <UButton
            v-for="u in known"
            :key="u.login"
            class="person"
            :aria-pressed="chosen?.login === u.login"
            @click="choose(u)"
          >
            <span class="person-name">{{ u.name }}</span>
            <small>Loja {{ u.branch_name }}</small>
          </UButton>
          <UButton class="person" :aria-pressed="!chosen" @click="choose(null)">
            <span class="person-name">Outro usuário</span>
          </UButton>
        </div>
      </fieldset>

      <div class="block-box credentials">
      <FormField v-if="!chosen" v-slot="f" label="Usuário" :error="fieldError(error, 'login')">
        <UInput
          :id="f.id"
          ref="loginInput"
          v-model="login"
          autocomplete="username"
          autocapitalize="none"
          spellcheck="false"
          required
          autofocus
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </FormField>
      <!-- Com nome escolhido, o login vai escondido: o gerenciador de senhas do navegador continua achando o usuário. -->
      <input v-else type="hidden" name="username" autocomplete="username" :value="login" />
      <FormField v-slot="f" :label="passwordLabel" :error="fieldError(error, 'password')">
        <UInput
          :id="f.id"
          ref="passwordInput"
          v-model="password"
          type="password"
          autocomplete="current-password"
          required
          :autofocus="!!chosen"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </FormField>
      <UButton type="submit" class="full" color="finish" variant="solid" :disabled="sending">{{ sending ? 'Entrando...' : 'Entrar e vender' }}</UButton>
      </div>
    </form>
    <p class="after muted">Depois de entrar, a tela já abre na Nova venda.</p>

    <p v-if="known.length" class="forget">
      <UButton variant="link" @click="forgetDevice">Esquecer este aparelho</UButton>
    </p>
  </main>
</template>

<style scoped>
/* Tela de entrada da HIG: a marca da loja centrada, formulário num grupo logo abaixo. */
.login {
  max-width: 24rem;
  margin: 0 auto;
  padding: 10vh var(--space-3) var(--space-4);
}
.banner {
  text-align: center;
  margin-bottom: var(--space-4);
}
.logo {
  width: auto;
  max-width: 12rem;
  object-fit: contain;
  margin-bottom: var(--space-2);
}
.banner h1 {
  margin: 0 0 var(--space-1);
}
.banner p {
  margin: 0;
  color: var(--text-muted);
}
.system-logo {
  display: block;
  margin: 0 auto;
}
/* A marca do sistema, menor, abaixo da loja: o logo na linha do texto. */
.system {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: var(--space-2);
}
.people {
  border: 0;
  padding: 0;
  margin: 0 0 var(--space-3);
}
.people legend {
  font-size: 0.9rem;
  color: var(--text-muted);
  margin-bottom: var(--space-2);
}
.people-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
  gap: var(--space-2);
}
/* Nome escolhido: preenchido em preto, como o item atual do menu, e não só pela cor (aria-pressed). */
.person {
  background: var(--surface);
  color: var(--text);
  flex-direction: column;
  gap: 0;
  min-height: 3.5rem;
  padding: var(--space-1) var(--space-2);
  white-space: normal;
  line-height: 1.2;
}
.person-name {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.person small {
  font-weight: 400;
  font-size: 0.765rem;
}
.person[aria-pressed='true'] {
  background: var(--menu-current-bg);
  color: var(--menu-current-text);
}
.credentials {
  margin: 0;
}
.after {
  text-align: center;
  font-size: 0.85rem;
  margin: var(--space-3) 0 0;
}
.full {
  width: 100%;
  margin-top: var(--space-2);
}
.forget {
  text-align: center;
  margin-top: var(--space-3);
}
</style>
