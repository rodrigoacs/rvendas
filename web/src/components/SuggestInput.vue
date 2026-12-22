<script setup>
// Campo de texto com as opções já cadastradas (marca, unidade, cidade, bairro), com a mesma cara e as
// mesmas teclas dos selects. É só sugestão: digitar um valor novo continua valendo, então uma falha
// ao carregar deixa o campo como estava, sem lista.
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import { api } from '../api/client.js';
import { plain } from '../composables/format.js';
import { useListbox } from '../composables/useListbox.js';
import { useLoader } from '../composables/useLoader.js';

defineOptions({ inheritAttrs: false }); // id e aria-* do FormField vão para o input
const { field } = defineProps({ field: { type: String, required: true } });
const model = defineModel({ type: String });
const id = useId();
const input = ref(null);
const list = ref(null);
const values = useLoader(() => api.get(`/suggestions/${field}`));

const typed = ref(false); // abriu sem digitar: mostra tudo, e não só o que parece com o valor atual
const options = computed(() => {
  const term = plain(model.value ?? '');
  return (values.data.value ?? []).filter((v) => !typed.value || plain(v).includes(term));
});
const { open, active, onKeydown } = useListbox(id, options, choose);
const visible = computed(() => open.value && options.value.length > 0);

function show() {
  typed.value = false;
  active.value = options.value.indexOf(model.value);
  open.value = true;
}
function onInput() {
  typed.value = true;
  active.value = -1; // Enter vale o que foi digitado, até uma seta escolher
  open.value = true;
}
function choose(value) {
  // Pelo evento do próprio campo: quem escuta o formulário (alterações por salvar) também fica sabendo.
  input.value.value = value;
  input.value.dispatchEvent(new Event('input', { bubbles: true }));
  open.value = false;
}
function keydown(e) {
  if (visible.value) return onKeydown(e);
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  show();
}

// A lista fica na camada de cima do navegador (popover): a borda do modal não a corta.
function place() {
  const box = input.value.getBoundingClientRect();
  const below = innerHeight - box.bottom;
  const up = below < 220 && box.top > below;
  Object.assign(list.value.style, {
    left: `${box.left}px`,
    width: `${box.width}px`,
    top: up ? 'auto' : `${box.bottom + 2}px`,
    bottom: up ? `${innerHeight - box.top + 2}px` : 'auto',
    maxHeight: `min(20rem, ${(up ? box.top : below) - 10}px)`,
  });
}
function follow(on) {
  const change = on ? 'addEventListener' : 'removeEventListener';
  window[change]('scroll', place, true);
  window[change]('resize', place);
}
watch(visible, async (on) => {
  await nextTick();
  if (!list.value) return;
  list.value.togglePopover(on);
  if (on) {
    place();
    list.value.children[active.value]?.scrollIntoView({ block: 'nearest' }); // abre no valor atual
  }
  follow(on);
});
onBeforeUnmount(() => follow(false));
</script>

<template>
  <div>
    <input
      ref="input"
      v-model="model"
      v-bind="$attrs"
      class="choice"
      role="combobox"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      :aria-expanded="visible"
      :aria-controls="`${id}-list`"
      :aria-activedescendant="visible && active >= 0 ? `${id}-${active}` : undefined"
      @input="onInput"
      @click="show"
      @keydown="keydown"
      @blur="open = false"
    />
    <ul :id="`${id}-list`" ref="list" popover="manual" role="listbox" class="suggestions floating" @mousedown.prevent>
      <li v-for="(v, i) in options" :id="`${id}-${i}`" :key="v" role="option" :aria-selected="i === active" :class="{ active: i === active }" @click="choose(v)">{{ v }}</li>
    </ul>
  </div>
</template>

<style scoped>
.floating {
  position: fixed;
  inset: auto;
  margin: 0;
  color: var(--text);
}
</style>
