<script setup>
// Busca de produto ou cliente num diálogo: digita, vê sugestões, escolhe com setas + Enter ou com o dedo.
// Enter sem sugestão do texto atual chama `@confirm` com o texto (vazio se o campo estiver vazio): é o
// caso do leitor de código de barras, que digita e dá Enter antes de a busca responder. Quem não usa
// `@confirm` não perde o que digitou: o Enter só abre a busca.
import { computed, onMounted, ref, useId, watch } from 'vue';
import { api } from '../api/client.js';
import { useListbox } from '../composables/useListbox.js';
import AppDialog from './AppDialog.vue';

const props = defineProps({
  label: { type: String, required: true },
  path: { type: String, required: true }, // ex.: '/products'
  placeholder: String,
  hint: String,
  autofocus: Boolean,
  initial: { type: String, default: '' }, // o que já foi digitado na página, quando abre no diálogo
  hideLabel: Boolean, // o placeholder já diz o que é: o rótulo fica só para o leitor de tela
  onConfirm: Function, // o @confirm, como prop para saber se quem usa o campo aceita código
});
const emit = defineEmits(['select']);

const id = useId();
const input = ref(null);
const term = ref(props.initial);
const suggestions = ref([]);
const { open, active, onKeydown: listKeydown } = useListbox(id, suggestions, choose);
const error = ref('');
// Do primeiro caractere novo até a resposta chegar, a lista na tela é do texto anterior: fica apagada e
// nem Enter nem toque escolhem nela. Sem isso, um Enter rápido punha na venda o produto da busca antiga.
const searching = ref(false);
const MIN = 2;
const status = computed(() => {
  if (searching.value) return 'Buscando...';
  if (term.value.trim().length < MIN) return ['Digite ao menos 2 letras ou números.', props.hint].filter(Boolean).join(' ');
  return open.value && !suggestions.value.length ? `Nada encontrado para "${term.value.trim()}".` : '';
});
let timer;
let search = 0; // resposta de busca antiga não reabre a lista depois de um Enter ou de uma escolha

// Dentro de um diálogo a lista aparece ali mesmo, embaixo do campo. Na página, o campo abre um diálogo
// com este mesmo componente dentro: ao tocar nele ou quando a pessoa para de digitar. O leitor dá Enter
// antes disso, então o código lido entra direto, sem o diálogo piscar na tela.
const inDialog = ref(false);
const picking = ref(false);
onMounted(() => {
  inDialog.value = !!input.value?.closest('dialog');
  if (term.value.trim().length >= MIN) lookup(term.value);
});

watch(term, (t) => {
  clearTimeout(timer);
  search++;
  error.value = '';
  searching.value = t.trim().length >= MIN;
  if (!searching.value) {
    suggestions.value = [];
    open.value = false;
    return;
  }
  timer = setTimeout(() => (inDialog.value ? lookup(t) : (picking.value = true)), 250);
});
async function lookup(t) {
  const current = ++search;
  error.value = '';
  searching.value = true;
  try {
    const items = (await api.get(`${props.path}?q=${encodeURIComponent(t.trim())}&per_page=30`)).items;
    if (current !== search) return;
    suggestions.value = items;
    active.value = items.length ? 0 : -1;
    open.value = true;
  } catch (e) {
    if (current !== search) return;
    error.value = e.message;
    suggestions.value = [];
    open.value = false;
  }
  searching.value = false;
}
function retry() {
  focus(); // o botão some com o erro
  lookup(term.value);
}

function clear() {
  search++;
  clearTimeout(timer);
  term.value = '';
  open.value = false;
  searching.value = false;
}

const focus = () => input.value?.focus();
// O atributo autofocus só vale no carregamento da página; numa navegação do router, foca aqui.
onMounted(() => props.autofocus && focus());

defineExpose({ clear, focus, term }); // term: quem abre um cadastro aproveita o que já foi digitado

function choose(item) {
  emit('select', item);
  clear();
}

function openDialog() {
  if (inDialog.value) return;
  clearTimeout(timer);
  picking.value = true;
}
// O aviso de fechado do navegador chega depois, quando o leitor já pode estar no próximo código:
// só a primeira chamada limpa o campo.
function closeDialog() {
  if (!picking.value) return;
  picking.value = false;
  clear();
}
function pickInDialog(item) {
  closeDialog();
  emit('select', item);
}
function confirmInDialog(text) {
  closeDialog();
  props.onConfirm(text);
}

function onKeydown(e) {
  if (e.key === 'Enter' && (searching.value || !(open.value && suggestions.value[active.value]))) {
    e.preventDefault();
    if (!props.onConfirm) return openDialog();
    // Limpa já, antes da resposta: o leitor pode mandar o próximo código logo em seguida.
    const text = term.value.trim();
    clear();
    props.onConfirm(text);
    return;
  }
  if (e.key === 'ArrowDown' && !inDialog.value) {
    e.preventDefault();
    return openDialog();
  }
  if (!searching.value) listKeydown(e);
}
</script>

<template>
  <div class="field search">
    <label :for="id" :class="{ 'visually-hidden': hideLabel }">{{ label }}</label>
    <div class="input-wrap">
    <input
      :id="id"
      ref="input"
      v-model="term"
      :autofocus="autofocus"
      type="search"
      role="combobox"
      autocomplete="off"
      :placeholder="placeholder"
      :aria-haspopup="inDialog ? 'listbox' : 'dialog'"
      :aria-expanded="inDialog ? open : picking"
      :aria-controls="inDialog ? `${id}-list` : undefined"
      :aria-activedescendant="active >= 0 ? `${id}-${active}` : undefined"
      :aria-describedby="inDialog || hint ? `${id}-hint` : undefined"
      @keydown="onKeydown"
      @click="openDialog"
    />
    <!-- Tecla de atalho dentro do campo, à direita (slot opcional). -->
    <span v-if="$slots.end" class="end"><slot name="end" /></span>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}. <UButton variant="link" @click="retry">Tentar de novo</UButton></p>
    <p v-if="inDialog" v-show="!error" :id="`${id}-hint`" class="hint status" role="status">{{ status }}</p>
    <p v-else-if="hint" :id="`${id}-hint`" class="hint">{{ hint }}</p>
    <ul v-if="inDialog" v-show="open && suggestions.length" :id="`${id}-list`" role="listbox" class="suggestions" :class="{ stale: searching }" :aria-label="label" @mousedown.prevent>
      <li
        v-for="(item, i) in suggestions"
        :id="`${id}-${i}`"
        :key="item.id"
        role="option"
        :aria-selected="i === active"
        :class="{ active: i === active }"
        @click="choose(item)"
      >
        <slot :item="item">{{ item.name }}</slot>
      </li>
    </ul>
    <AppDialog v-else search :open="picking" :title="label" @close="closeDialog">
      <Autocomplete hide-label :label="label" :path="path" :placeholder="placeholder" :hint="hint" :initial="term" :on-confirm="onConfirm && confirmInDialog" @select="pickInDialog">
        <template #default="{ item }"><slot :item="item">{{ item.name }}</slot></template>
      </Autocomplete>
    </AppDialog>
  </div>
</template>

<style scoped>
.input-wrap {
  position: relative;
}
.end {
  position: absolute;
  right: var(--space-3);
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
  color: var(--text-muted);
}
.error {
  color: var(--error);
}
/* A linha do aviso fica reservada: a lista não pula quando ele aparece e some. */
.status {
  min-height: 1lh;
}
.stale {
  opacity: 0.5;
  pointer-events: none;
}
</style>
