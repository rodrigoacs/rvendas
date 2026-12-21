<script setup>
// Combobox acessível: digita, vê sugestões, escolhe com setas + Enter ou com o dedo.
// Enter sem sugestão na tela emite `confirm` com o texto (vazio se o campo estiver vazio): é o caso
// do leitor de código de barras, que digita e dá Enter antes de a busca responder.
import { onMounted, ref, useId, watch } from 'vue';
import { api } from '../api/client.js';

const props = defineProps({
  label: { type: String, required: true },
  path: { type: String, required: true }, // ex.: '/products'
  placeholder: String,
  hint: String,
  autofocus: Boolean,
  hideLabel: Boolean, // o placeholder já diz o que é: o rótulo fica só para o leitor de tela
});
const emit = defineEmits(['select', 'confirm']);

const id = useId();
const input = ref(null);
const term = ref('');
const suggestions = ref([]);
const active = ref(-1);
const open = ref(false);
const error = ref('');
let timer;
let search = 0; // resposta de busca antiga não reabre a lista depois de um Enter ou de uma escolha

watch(term, (t) => {
  clearTimeout(timer);
  const current = ++search;
  if (t.trim().length < 2) {
    suggestions.value = [];
    open.value = false;
    return;
  }
  timer = setTimeout(async () => {
    try {
      error.value = '';
      const items = (await api.get(`${props.path}?q=${encodeURIComponent(t.trim())}&per_page=30`)).items;
      if (current !== search) return;
      suggestions.value = items;
      active.value = items.length ? 0 : -1;
      open.value = true;
    } catch (e) {
      error.value = e.message;
    }
  }, 250);
});

function clear() {
  search++;
  clearTimeout(timer);
  term.value = '';
  open.value = false;
}

const focus = () => input.value?.focus();
// Dentro de um diálogo a lista não pode flutuar: a borda do diálogo a cortaria e o rodapé a cobriria.
// Ali ela entra no fluxo, o diálogo cresce até a altura da tela e a lista rola por dentro.
const inDialog = ref(false);
onMounted(() => (inDialog.value = !!input.value?.closest('dialog')));
// O atributo autofocus só vale no carregamento da página; numa navegação do router, foca aqui.
onMounted(() => props.autofocus && focus());

defineExpose({ clear, focus, term }); // term: quem abre um cadastro aproveita o que já foi digitado

function choose(item) {
  emit('select', item);
  clear();
}

// Espera o toque na sugestão acontecer antes de fechar a lista.
const closeLater = () => setTimeout(() => (open.value = false), 150);

function onKeydown(e) {
  if (e.key === 'Enter' && !(open.value && suggestions.value[active.value])) {
    e.preventDefault();
    // Limpa já, antes da resposta: o leitor pode mandar o próximo código logo em seguida.
    const text = term.value.trim();
    clear();
    emit('confirm', text);
    return;
  }
  if (!open.value) return;
  if (e.key === 'ArrowDown') active.value = Math.min(active.value + 1, suggestions.value.length - 1);
  else if (e.key === 'ArrowUp') active.value = Math.max(active.value - 1, 0);
  else if (e.key === 'Enter' && suggestions.value[active.value]) choose(suggestions.value[active.value]);
  else if (e.key === 'Escape') open.value = false;
  else return;
  e.preventDefault();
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
      :aria-expanded="open"
      :aria-controls="`${id}-list`"
      :aria-activedescendant="active >= 0 ? `${id}-${active}` : undefined"
      :aria-describedby="hint ? `${id}-hint` : undefined"
      @keydown="onKeydown"
      @blur="closeLater"
    />
    <!-- Tecla de atalho dentro do campo, à direita (slot opcional). -->
    <span v-if="$slots.end" class="end"><slot name="end" /></span>
    </div>
    <p v-if="error" class="error">{{ error }}</p>
    <p v-else-if="hint" :id="`${id}-hint`" class="hint">{{ hint }}</p>
    <ul v-show="open" :id="`${id}-list`" role="listbox" class="suggestions" :class="{ inline: inDialog }">
      <li v-if="!suggestions.length" class="muted empty">Nada encontrado para "{{ term }}".</li>
      <li
        v-for="(item, i) in suggestions"
        :id="`${id}-${i}`"
        :key="item.id"
        role="option"
        :aria-selected="i === active"
        :class="{ active: i === active }"
        @mousedown.prevent="choose(item)"
      >
        <slot :item="item">{{ item.name }}</slot>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.search {
  position: relative;
}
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
.suggestions {
  position: absolute;
  z-index: 5;
  left: 0;
  right: 0;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow); /* elevação: a lista flutua sobre o formulário */
  max-height: 20rem;
  overflow-y: auto;
}
.suggestions.inline {
  position: static;
  margin-top: var(--space-2);
  box-shadow: none;
  max-height: max(12rem, calc(100dvh - 20rem));
}
.suggestions li {
  padding: var(--space-2) var(--space-3);
  min-height: 44px;
  cursor: pointer;
  border-bottom: 1px solid var(--border-light);
}
.suggestions li.active,
.suggestions li:hover {
  background: var(--tint-light);
}
.suggestions li.empty {
  cursor: default;
}
.error {
  color: var(--error);
}
</style>
