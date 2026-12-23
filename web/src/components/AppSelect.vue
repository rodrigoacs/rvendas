<script setup>
// Lista de escolha (USelect) com o que o <select> nativo fazia: opção de valor vazio ("Todas"), o tipo
// do valor preservado (número continua número, mesmo que o atual venha da URL como texto) e os eventos
// input e change que sobem até o formulário (FilterBar conta filtros, os diálogos sabem que mudou).
import { computed, nextTick, ref } from 'vue';

defineOptions({ inheritAttrs: false });
// items: [{ value, label, disabled? }]
const props = defineProps({ items: { type: Array, required: true } });
const emit = defineEmits(['change']);
const model = defineModel({ type: [String, Number, null] });

// O USelect recusa valor "": cada opção vai pela posição.
const options = computed(() => props.items.map(({ label, disabled }, i) => ({ value: i, label, disabled })));
const selected = computed(() => {
  const i = props.items.findIndex((item) => String(item.value) === String(model.value ?? ''));
  return i < 0 ? undefined : i;
});

const select = ref(null);
const open = ref(false);
// Esc fecha só a lista: sem o preventDefault, o mesmo Esc fecharia também o diálogo em volta.
const content = {
  sideOffset: 2,
  onEscapeKeyDown(e) {
    e.preventDefault();
    open.value = false;
  },
};
async function pick(i) {
  const { value } = props.items[i];
  if (i === selected.value) return;
  model.value = value;
  emit('change', value);
  await nextTick();
  for (const type of ['input', 'change']) select.value?.triggerRef?.dispatchEvent(new Event(type, { bubbles: true }));
}
</script>

<template>
  <USelect
    ref="select"
    v-bind="$attrs"
    v-model:open="open"
    :model-value="selected"
    :items="options"
    :content="content"
    :data-value="model ?? ''"
    @update:model-value="pick"
  />
</template>
