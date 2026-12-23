<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { pt_br } from '@nuxt/ui/locale';
import AppNotice from './components/AppNotice.vue';

// Guard ou página que falha ao carregar aborta a navegação e deixaria a tela em branco.
const failure = ref(null);
const router = useRouter();
router.onError((e) => (failure.value = e));
router.afterEach(() => (failure.value = null));

const reload = () => location.reload();
</script>

<template>
  <!-- Sem toaster: ele toma o F8, que aqui é o atalho Receber, e não deixa trocar a tecla. -->
  <UApp :locale="pt_br" :toaster="null">
    <main v-if="failure" class="block-box">
      <h1>Não deu para abrir o rvendas</h1>
      <AppNotice type="error" role="alert">
        {{ failure.status === 0 ? 'Sem conexão com o servidor.' : 'O servidor não respondeu como esperado. Veja se a API está no ar.' }}
      </AppNotice>
      <UButton color="primary" variant="solid" @click="reload">Tentar de novo</UButton>
    </main>
    <RouterView v-else />
  </UApp>
</template>
