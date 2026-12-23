<script setup>
// Caixa de marcar (UCheckbox) com o que a nativa fazia: v-model booleano ou lista (com `value`) e os
// eventos input e change que sobem até o formulário (FilterBar conta filtros, os diálogos sabem que mudou).
import { computed, nextTick, ref } from 'vue';

const props = defineProps({ value: [String, Number] });
const emit = defineEmits(['change']);
const model = defineModel({ type: [Boolean, Array] });
const checked = computed(() => (Array.isArray(model.value) ? model.value.includes(props.value) : !!model.value));

const box = ref(null);
async function toggle(on) {
  if (Array.isArray(model.value)) model.value = on ? [...model.value, props.value] : model.value.filter((v) => v !== props.value);
  else model.value = on;
  emit('change', on);
  await nextTick();
  for (const type of ['input', 'change']) box.value?.$el.dispatchEvent(new Event(type, { bubbles: true }));
}
</script>

<template>
  <UCheckbox ref="box" :model-value="checked" :data-value="checked ? 'on' : ''" @update:model-value="toggle">
    <template v-if="$slots.default" #label><span><slot /></span></template>
  </UCheckbox>
</template>
