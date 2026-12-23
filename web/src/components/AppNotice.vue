<script setup>
// Aviso em faixa: erro, sucesso (ok) ou atenção (warning). O role (alert ou status) vem de quem usa.
const COLORS = { error: 'error', ok: 'success', warning: 'warning' };
defineProps({ type: String });
</script>

<template>
  <UAlert :color="COLORS[type] ?? 'neutral'" class="notice"><template #description><slot /></template></UAlert>
</template>

<style scoped>
.notice :slotted(p:last-child) {
  margin-bottom: 0;
}
</style>
