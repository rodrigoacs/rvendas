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
    <UButton class="step" :disabled="current() <= 1" :aria-label="`Menos 1 de ${label}`" icon="i-lucide-minus" @click="step(-1)" />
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
    <UButton class="step" :aria-label="`Mais 1 de ${label}`" icon="i-lucide-plus" @click="step(1)" />
  </div>
</template>

<style scoped>
/* Três alvos colados: menos, o número (que abre para digitar) e mais. */
.stepper {
  display: inline-flex;
  align-items: center;
}
.step,
.value {
  background: var(--surface);
  border-radius: 0;
}
.step:hover,
.value:hover {
  background: var(--hover);
}
.step {
  min-width: var(--target);
  padding: 0;
}
.step:first-child {
  border-radius: var(--radius-control) 0 0 var(--radius-control);
}
.step:last-child {
  border-radius: 0 var(--radius-control) var(--radius-control) 0;
}
.value {
  min-width: 4.5rem;
  margin-inline: -1px;
  padding: 0 var(--space-1);
}
.value-input {
  width: 4.5rem;
}
.value-input :deep(input) {
  border-radius: 0;
  text-align: center;
}
</style>
