<script setup>
// Os três estados de toda lista ou detalhe: carregando, erro (com o que fazer) e vazio (com o porquê).
defineProps({ carregando: Boolean, erro: Object, vazio: Boolean, mensagemVazio: String });
defineEmits(['tentar-de-novo']);
</script>

<template>
  <p v-if="carregando" class="suave" role="status">Carregando...</p>
  <div v-else-if="erro" class="aviso erro" role="alert">
    <p>{{ erro.status === 0 ? 'Sem conexão com o servidor. Confira a rede da loja.' : erro.message }}</p>
    <button type="button" @click="$emit('tentar-de-novo')">Tentar de novo</button>
  </div>
  <div v-else-if="vazio" class="bloco suave">
    <p>{{ mensagemVazio }}</p>
    <slot name="vazio" />
  </div>
  <slot v-else />
</template>
