<script setup>
// Botão só com ícone (lixeira, câmera, fechar): alvo de 44px, nome para leitor de tela obrigatório, cor
// neutra. A lixeira não é vermelha: o vermelho fica para a confirmação de algo que não volta.
const ICONS = { trash: 'i-lucide-trash-2', camera: 'i-lucide-scan-barcode', close: 'i-lucide-x' };
defineProps({ label: { type: String, required: true }, icon: { type: String, required: true } });
</script>

<template>
  <UButton class="icon-button" :icon="ICONS[icon]" :aria-label="label" :title="label" />
</template>

<style scoped>
.icon-button {
  min-width: var(--target);
  padding: 0;
  border-color: transparent;
  background: none;
}
</style>
