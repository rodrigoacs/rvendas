<script setup>
// <dialog> nativo: fecha com Esc, prende o foco e devolve o foco para quem abriu.
import { onMounted, ref, watch } from 'vue';

// wide: ficha de um item, que traz o próprio título; o title fica só como nome acessível.
const props = defineProps({ open: Boolean, title: { type: String, required: true }, wide: Boolean });
const emit = defineEmits(['close']);
const dialog = ref(null);

watch(
  () => props.open,
  (open) => (open ? dialog.value?.showModal() : dialog.value?.close()),
  { flush: 'post' },
);
// Aberto já na montagem (link direto para ?open=): o watch só pega mudanças.
onMounted(() => props.open && dialog.value.showModal());
</script>

<template>
  <dialog ref="dialog" class="dialog" :class="{ wide }" :aria-label="title" @close="emit('close')">
    <div class="header">
      <h2 v-if="!wide">{{ title }}</h2>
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
.dialog.wide {
  width: min(60rem, calc(100vw - 2rem));
}
/* Na ficha, o Fechar fica à direita, na linha do título do item. */
.wide .header {
  float: right;
  margin-left: var(--space-3);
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
