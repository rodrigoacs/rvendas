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
      <button type="button" class="close" @click="emit('close')">Fechar</button>
    </div>
    <slot v-if="open" />
  </dialog>
</template>

<style scoped>
.dialog {
  border: none;
  border-radius: var(--radius);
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
/* Fechar é neutro: sai do caminho das ações do diálogo, que levam a cor de destaque. */
.close {
  color: var(--text);
  border-color: var(--border-light);
  font-weight: 500;
}
.close:hover {
  background: var(--hover);
}

/* Celular: a ficha ocupa a tela toda, como uma página, e o Fechar fica preso no topo enquanto rola. */
@media (max-width: 600px) {
  .dialog.wide {
    width: 100vw;
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    margin: 0;
    border-radius: 0;
    padding-top: 0;
  }
  .wide .header {
    float: none;
    position: sticky;
    top: 0;
    z-index: 2;
    justify-content: flex-end;
    margin: 0 calc(-1 * var(--space-3)) var(--space-2);
    padding: var(--space-2) var(--space-3);
    background: var(--surface);
    border-bottom: 1px solid var(--border-light);
  }
}
</style>
