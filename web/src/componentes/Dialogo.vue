<script setup>
// <dialog> nativo: fecha com Esc, prende o foco e devolve o foco para quem abriu.
import { ref, watch } from 'vue';

const props = defineProps({ aberto: Boolean, titulo: { type: String, required: true } });
const emit = defineEmits(['fechar']);
const dialogo = ref(null);

watch(
  () => props.aberto,
  (aberto) => (aberto ? dialogo.value?.showModal() : dialogo.value?.close()),
  { flush: 'post' },
);
</script>

<template>
  <dialog ref="dialogo" class="dialogo" :aria-label="titulo" @close="emit('fechar')">
    <div class="topo">
      <h2>{{ titulo }}</h2>
      <button type="button" class="link" @click="emit('fechar')">Fechar</button>
    </div>
    <slot v-if="aberto" />
  </dialog>
</template>

<style scoped>
.dialogo {
  border: none;
  border-radius: var(--raio);
  padding: var(--espaco-3);
  width: min(32rem, calc(100vw - 2rem));
  max-height: calc(100dvh - 2rem);
  color: var(--texto);
}
.dialogo::backdrop {
  background: rgb(14 47 86 / 0.55);
}
.topo {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--espaco-2);
}
.topo h2 {
  margin: 0;
}
</style>
