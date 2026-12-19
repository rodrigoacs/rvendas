<script setup>
// Botão só com ícone (lixeira, câmera, fechar): alvo de 44px, nome para leitor de tela obrigatório, cor
// neutra. A lixeira não é vermelha: o vermelho fica para a confirmação de algo que não volta.
const ICONS = {
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
  camera: 'M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3M7 8v8M10 8v8M13 8v8M16 8v8',
  close: 'M6 6l12 12M18 6L6 18',
};
defineProps({ label: { type: String, required: true }, icon: { type: String, required: true } });
</script>

<template>
  <button type="button" class="icon-button" :aria-label="label" :title="label">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="ICONS[icon]" /></svg>
  </button>
</template>

<style scoped>
.icon-button {
  min-width: var(--target);
  padding: 0;
  background: none;
}
.icon-button svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
