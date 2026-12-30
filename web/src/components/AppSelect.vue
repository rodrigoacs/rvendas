<script setup>
// Lista de escolha: o campo é o USelect fechado, e as opções abrem num diálogo (PickDialog), não numa
// lista suspensa. Aceita opção de valor vazio ("Todas"), preserva o tipo do valor (número continua
// número, mesmo que o atual venha da URL como texto) e manda os eventos input e change, que sobem até
// o formulário (FilterBar conta filtros, os diálogos sabem que mudou).
import { computed, nextTick, ref } from 'vue';
import PickDialog from './PickDialog.vue';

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
const title = ref('');
function show() {
  const trigger = select.value.triggerRef;
  trigger.focus(); // é para onde o foco volta quando o diálogo fecha
  title.value = trigger.labels[0]?.textContent.trim() || 'Escolha';
  open.value = true;
}
async function pick(i) {
  open.value = false;
  const { value } = props.items[i];
  if (i === selected.value) return;
  model.value = value;
  emit('change', value);
  await nextTick();
  for (const type of ['input', 'change']) select.value?.triggerRef?.dispatchEvent(new Event(type, { bubbles: true }));
}
</script>

<template>
  <div :class="$attrs.class">
    <USelect
      ref="select"
      v-bind="{ ...$attrs, class: undefined }"
      :open="false"
      :model-value="selected"
      :items="options"
      :data-value="model ?? ''"
      aria-haspopup="dialog"
      @update:open="(wants) => wants && show()"
    />
    <PickDialog :open="open" :title="title" :options="options" :current="selected" @pick="pick" @close="open = false" />
  </div>
</template>
