<script setup>
// Campo de texto com as opções já cadastradas (marca, unidade, cidade, bairro), com a mesma cara dos
// selects e, como eles, com as opções num diálogo. É só sugestão: um valor novo continua valendo,
// então uma falha ao carregar deixa o diálogo só com o texto digitado.
import { computed, ref } from 'vue';
import { api } from '../api/client.js';
import { useLoader } from '../composables/useLoader.js';
import PickDialog from './PickDialog.vue';

defineOptions({ inheritAttrs: false }); // id e aria-* do FormField vão para o input
const { field } = defineProps({ field: { type: String, required: true } });
const model = defineModel({ type: String });
const input = ref(null);
const values = useLoader(() => api.get(`/suggestions/${field}`));
const options = computed(() => (values.data.value ?? []).map((v) => ({ value: v, label: v })));

const open = ref(false);
const typed = ref(false);
const title = ref('');
let before = ''; // valor de antes de digitar: fechar sem escolher volta a ele
function show(byTyping) {
  if (open.value) return; // o input mandado pelo pick
  title.value = input.value.labels[0]?.textContent.trim() || 'Escolha';
  typed.value = byTyping;
  open.value = true;
}
function pick(value) {
  // Pelo evento do próprio campo: quem escuta o formulário (alterações por salvar) também fica sabendo.
  input.value.value = value;
  input.value.dispatchEvent(new Event('input', { bubbles: true }));
  open.value = false;
}
function cancel() {
  if (open.value && typed.value) pick(before);
  open.value = false;
}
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
      aria-haspopup="dialog"
      :aria-expanded="open"
      @beforeinput="before = model ?? ''"
      @input="show(true)"
      @click="show(false)"
      @keydown.down.prevent="show(false)"
    />
    <PickDialog free :open="open" :typed="typed" :title="title" :options="options" :current="model ?? ''" @pick="pick" @close="cancel" />
  </div>
</template>
