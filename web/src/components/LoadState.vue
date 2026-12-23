<script setup>
// Os três estados de toda lista ou detalhe: carregando, erro (com o que fazer) e vazio (com o porquê).
defineProps({ loading: Boolean, error: Object, empty: Boolean, emptyMessage: String });
defineEmits(['retry']);
</script>

<template>
  <p v-if="loading" class="muted" role="status">Carregando...</p>
  <div v-else-if="error" class="notice error" role="alert">
    <p>{{ error.status === 0 ? 'Sem conexão com o servidor. Confira a rede da loja.' : error.message }}</p>
    <button type="button" @click="$emit('retry')">Tentar de novo</button>
  </div>
  <div v-else-if="empty" class="block-box muted">
    <p>{{ emptyMessage }}</p>
    <slot name="empty" />
  </div>
  <slot v-else />
</template>
