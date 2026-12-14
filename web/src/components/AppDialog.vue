<script setup>
// <dialog> nativo: fecha com Esc, prende o foco e devolve o foco para quem abriu.
import { ref, watch } from 'vue';

const props = defineProps({ open: Boolean, title: { type: String, required: true } });
const emit = defineEmits(['close']);
const dialog = ref(null);

watch(
  () => props.open,
  (open) => (open ? dialog.value?.showModal() : dialog.value?.close()),
  { flush: 'post' },
);
</script>

<template>
  <dialog ref="dialog" class="dialog" :aria-label="title" @close="emit('close')">
    <div class="header">
      <h2>{{ title }}</h2>
      <button type="button" class="link" @click="emit('close')">Fechar</button>
    </div>
    <slot v-if="open" />
  </dialog>
</template>

<style scoped>
.dialog {
  border: none;
  border-radius: 14px;
  padding: var(--space-3);
  width: min(32rem, calc(100vw - 2rem));
  max-height: calc(100dvh - 2rem);
  color: var(--text);
  background: var(--surface);
  box-shadow: var(--shadow); /* elevação: a folha fica acima da tela escurecida */
}
.dialog::backdrop {
  background: var(--scrim);
}
.header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
.header h2 {
  margin: 0;
}
</style>
