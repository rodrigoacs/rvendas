<script setup>
// Combobox acessível: digita, vê sugestões, escolhe com setas + Enter ou com o dedo.
import { ref, useId, watch } from 'vue';
import { api } from '../api/cliente.js';

const props = defineProps({
  rotulo: { type: String, required: true },
  caminho: { type: String, required: true }, // ex.: '/produtos'
  placeholder: String,
});
const emit = defineEmits(['selecionar']);

const id = useId();
const termo = ref('');
const sugestoes = ref([]);
const ativa = ref(-1);
const aberta = ref(false);
const erro = ref('');
let temporizador;

watch(termo, (t) => {
  clearTimeout(temporizador);
  if (t.trim().length < 2) {
    sugestoes.value = [];
    aberta.value = false;
    return;
  }
  temporizador = setTimeout(async () => {
    try {
      erro.value = '';
      sugestoes.value = (await api.get(`${props.caminho}?q=${encodeURIComponent(t.trim())}&por_pagina=8`)).itens;
      ativa.value = sugestoes.value.length ? 0 : -1;
      aberta.value = true;
    } catch (e) {
      erro.value = e.message;
    }
  }, 250);
});

function escolher(item) {
  emit('selecionar', item);
  termo.value = '';
  aberta.value = false;
}

// Espera o toque na sugestão acontecer antes de fechar a lista.
const fecharDepois = () => setTimeout(() => (aberta.value = false), 150);

function teclar(e) {
  if (!aberta.value) return;
  if (e.key === 'ArrowDown') ativa.value = Math.min(ativa.value + 1, sugestoes.value.length - 1);
  else if (e.key === 'ArrowUp') ativa.value = Math.max(ativa.value - 1, 0);
  else if (e.key === 'Enter' && sugestoes.value[ativa.value]) escolher(sugestoes.value[ativa.value]);
  else if (e.key === 'Escape') aberta.value = false;
  else return;
  e.preventDefault();
}
</script>

<template>
  <div class="campo busca">
    <label :for="id">{{ rotulo }}</label>
    <input
      :id="id"
      v-model="termo"
      type="search"
      role="combobox"
      autocomplete="off"
      :placeholder="placeholder"
      :aria-expanded="aberta"
      :aria-controls="`${id}-lista`"
      :aria-activedescendant="ativa >= 0 ? `${id}-${ativa}` : undefined"
      @keydown="teclar"
      @blur="fecharDepois"
    />
    <p v-if="erro" class="erro">{{ erro }}</p>
    <ul v-show="aberta" :id="`${id}-lista`" role="listbox" class="sugestoes">
      <li v-if="!sugestoes.length" class="suave vazio">Nada encontrado para "{{ termo }}".</li>
      <li
        v-for="(item, i) in sugestoes"
        :id="`${id}-${i}`"
        :key="item.id"
        role="option"
        :aria-selected="i === ativa"
        :class="{ ativa: i === ativa }"
        @mousedown.prevent="escolher(item)"
      >
        <slot :item="item">{{ item.nome }}</slot>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.busca {
  position: relative;
}
.sugestoes {
  position: absolute;
  z-index: 5;
  left: 0;
  right: 0;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
  background: var(--superficie);
  border: 1px solid var(--borda);
  border-radius: var(--raio);
  box-shadow: 0 6px 16px rgb(14 47 86 / 0.18); /* elevação: a lista flutua sobre o formulário */
  max-height: 20rem;
  overflow-y: auto;
}
.sugestoes li {
  padding: var(--espaco-2) var(--espaco-3);
  min-height: 44px;
  cursor: pointer;
  border-bottom: 1px solid var(--borda-leve);
}
.sugestoes li.ativa,
.sugestoes li:hover {
  background: var(--amarelo-claro);
}
.sugestoes li.vazio {
  cursor: default;
}
.erro {
  color: var(--erro);
}
</style>
