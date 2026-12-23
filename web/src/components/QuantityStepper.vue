<script setup>
// − quantidade +. Tocar no número abre o campo para digitar (aceita 1,5 e 2*12). O − para em 1:
// tirar o item é pela lixeira, que tem Desfazer.
import { nextTick, ref } from 'vue';
import { parseQuantityInput, quantity as qty } from '../composables/format.js';

const props = defineProps({
  value: { type: [Number, String], required: true },
  unit: String,
  label: { type: String, required: true }, // nome do produto, para o leitor de tela
});
const emit = defineEmits(['change']);

const editing = ref(false);
const text = ref('');
const invalid = ref(false);
const input = ref(null);
const current = () => Number(props.value);

async function edit() {
  text.value = String(props.value).replace('.', ',');
  invalid.value = false;
  editing.value = true;
  await nextTick();
  input.value?.inputRef.select();
}
function commit() {
  if (!editing.value) return;
  const n = parseQuantityInput(text.value);
  if (Number.isNaN(n)) {
    invalid.value = true;
    return;
  }
  editing.value = false;
  if (n !== current()) emit('change', n);
}
const step = (delta) => emit('change', Math.max(1, Math.round((current() + delta) * 1000) / 1000));
</script>

<template>
  <div class="stepper" role="group" :aria-label="`Quantidade de ${label}`">
    <UButton class="step" :disabled="current() <= 1" :aria-label="`Menos 1 de ${label}`" @click="step(-1)">−</UButton>
    <UInput
      v-if="editing"
      ref="input"
      v-model="text"
      class="value-input num"
      inputmode="decimal"
      enterkeyhint="done"
      :aria-label="`Quantidade de ${label} (${unit})`"
      :aria-invalid="invalid ? 'true' : undefined"
      @keydown.enter.prevent="commit"
      @keydown.esc.prevent.stop="editing = false"
      @blur="commit"
    />
    <UButton v-else class="value num" :aria-label="`${qty(value, unit)}. Tocar para digitar a quantidade`" @click="edit">
      {{ qty(value, unit) }}
    </UButton>
    <UButton class="step" :aria-label="`Mais 1 de ${label}`" @click="step(1)">+</UButton>
  </div>
</template>

<style scoped>
/* Um bloco cinza com os três alvos: no celular 44px cada; no computador, 40px de altura. */
.stepper {
  display: inline-flex;
  align-items: center;
  border-radius: var(--radius-control);
  background: var(--tint-light);
}
.step,
.value {
  min-height: var(--target);
  background: none;
}
.step {
  min-width: var(--target);
  padding: 0;
  font-size: 1.2rem;
}
.value {
  min-width: 4.5rem;
  padding: 0 var(--space-1);
  color: var(--text);
}
.value-input {
  width: 4.5rem;
}
.value-input :deep(input) {
  min-height: var(--target);
  text-align: center;
}
@media (min-width: 900px) and (hover: hover) {
  .step,
  .value,
  .value-input :deep(input) {
    min-height: 40px;
  }
  .step {
    min-width: 40px;
  }
}
</style>
