<script setup>
// As opções de um campo num diálogo (AppSelect e SuggestInput): setas e Enter, ou o toque, escolhem.
// Lista longa ganha busca. `free`: vale também um texto que não está na lista (marca nova, cidade nova).
import { computed, nextTick, ref, useId, watch } from 'vue';
import AppDialog from './AppDialog.vue';
import { plain } from '../composables/format.js';
import { useListbox } from '../composables/useListbox.js';

const LONG = 10;
// options: [{ value, label, disabled? }]; typed: abriu porque a pessoa digitou, então já filtra.
const props = defineProps({ open: Boolean, title: { type: String, required: true }, options: { type: Array, required: true }, current: [String, Number], free: Boolean, typed: Boolean });
const emit = defineEmits(['pick', 'close']);
const id = useId();
const list = ref(null);
const term = ref('');
const filtering = ref(false); // sem digitar, mostra tudo, e não só o que parece com o valor atual
const searchable = computed(() => props.free || props.options.length > LONG);

const shown = computed(() => {
  if (!filtering.value) return props.options;
  const text = term.value.trim();
  const found = props.options.filter((o) => plain(o.label).includes(plain(text)));
  if (!props.free || props.options.some((o) => o.value === text)) return found;
  return [{ value: text, label: text ? `Usar "${text}"` : 'Deixar em branco' }, ...found];
});
const { open: listening, active, onKeydown } = useListbox(id, shown, choose);

function choose(option) {
  if (!option.disabled) emit('pick', option.value);
}
const indexOf = (value) => shown.value.findIndex((o) => o.value === value);
function onInput() {
  filtering.value = true;
  active.value = Math.max(0, indexOf(term.value.trim()));
}
watch(
  () => props.open,
  async (open) => {
    listening.value = open;
    if (!open) return;
    term.value = props.free ? String(props.current ?? '') : '';
    filtering.value = props.typed;
    active.value = Math.max(0, indexOf(props.current));
    await nextTick();
    if (!searchable.value) list.value.focus();
  },
);
</script>

<template>
  <!-- O que se digita aqui é busca: não conta como mudança no formulário em volta. -->
  <AppDialog :open="open" :title="title" :search="searchable" @close="emit('close')" @input.stop @change.stop>
    <input
      v-if="searchable"
      v-model="term"
      type="search"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      :aria-label="title"
      :placeholder="free ? 'Busque ou digite um valor novo' : 'Buscar'"
      aria-expanded="true"
      :aria-controls="`${id}-list`"
      :aria-activedescendant="shown[active] ? `${id}-${active}` : undefined"
      @input="onInput"
      @keydown="onKeydown"
      @keydown.enter.prevent
    />
    <ul
      :id="`${id}-list`"
      ref="list"
      role="listbox"
      class="suggestions"
      :aria-label="title"
      :tabindex="searchable ? undefined : 0"
      :aria-activedescendant="searchable ? undefined : `${id}-${active}`"
      @keydown="onKeydown"
      @mousedown.prevent
    >
      <li v-if="!shown.length" class="muted empty">{{ term ? `Nada encontrado para "${term}".` : 'Nenhuma opção cadastrada.' }}</li>
      <li
        v-for="(o, i) in shown"
        :id="`${id}-${i}`"
        :key="o.value"
        role="option"
        class="choice-line"
        :aria-selected="o.value === current"
        :aria-disabled="o.disabled || undefined"
        :class="{ active: i === active }"
        @click="choose(o)"
      >
        {{ o.label }}
        <UIcon v-if="o.value === current" name="i-lucide-check" class="check" />
      </li>
    </ul>
  </AppDialog>
</template>

<style scoped>
.choice-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
.choice-line[aria-disabled] {
  color: var(--text-muted);
  cursor: not-allowed;
}
.check {
  flex: none;
  width: 1.1rem;
  height: 1.1rem;
}
/* O foco da lista aparece na opção destacada (.active). */
.suggestions:focus {
  outline: none;
}
</style>
