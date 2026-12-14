<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';

// Guard ou página que falha ao carregar aborta a navegação e deixaria a tela em branco.
const falha = ref(null);
const router = useRouter();
router.onError((e) => (falha.value = e));
router.afterEach(() => (falha.value = null));

const recarregar = () => location.reload();
</script>

<template>
  <main v-if="falha" class="bloco">
    <h1>Não deu para abrir o rvendas</h1>
    <p class="aviso erro" role="alert">
      {{ falha.status === 0 ? 'Sem conexão com o servidor.' : 'O servidor não respondeu como esperado. Veja se a API está no ar.' }}
    </p>
    <button type="button" class="botao primario" @click="recarregar">Tentar de novo</button>
  </main>
  <RouterView v-else />
</template>
