<script setup>
// Os três estados de toda lista ou detalhe: carregando, erro (com o que fazer) e vazio (com o porquê).
import AppNotice from './AppNotice.vue';

defineProps({ loading: Boolean, error: Object, empty: Boolean, emptyMessage: String });
defineEmits(['retry']);
</script>

<template>
  <p v-if="loading" class="muted" role="status">Carregando...</p>
  <AppNotice v-else-if="error" type="error" role="alert">
    <p>{{ error.status === 0 ? 'Sem conexão com o servidor. Confira a rede da loja.' : error.message }}</p>
    <UButton @click="$emit('retry')">Tentar de novo</UButton>
  </AppNotice>
  <div v-else-if="empty" class="block-box muted">
    <p>{{ emptyMessage }}</p>
    <slot name="empty" />
  </div>
  <slot v-else />
</template>
