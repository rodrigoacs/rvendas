<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';

// Guard ou página que falha ao carregar aborta a navegação e deixaria a tela em branco.
const failure = ref(null);
const router = useRouter();
router.onError((e) => (failure.value = e));
router.afterEach(() => (failure.value = null));

const reload = () => location.reload();
</script>

<template>
  <main v-if="failure" class="block">
    <h1>Não deu para abrir o rvendas</h1>
    <p class="notice error" role="alert">
      {{ failure.status === 0 ? 'Sem conexão com o servidor.' : 'O servidor não respondeu como esperado. Veja se a API está no ar.' }}
    </p>
    <button type="button" class="button primary" @click="reload">Tentar de novo</button>
  </main>
  <RouterView v-else />
</template>
