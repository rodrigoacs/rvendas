<script setup>
import { computed, ref, watch } from 'vue';
import { api } from '../api/client.js';
import AppCheckbox from '../components/AppCheckbox.vue';
import AppDialog from '../components/AppDialog.vue';
import AppNotice from '../components/AppNotice.vue';
import LoadState from '../components/LoadState.vue';
import Pagination from '../components/Pagination.vue';
import { plain } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';

const PER_PAGE = 50;
const list = useLoader(() => api.get('/products/brands'));
const q = ref('');
const page = ref(1);
watch(q, () => (page.value = 1));
const found = computed(() => (list.data.value ?? []).filter((b) => plain(b.name).includes(plain(q.value))));
const visible = computed(() => found.value.slice((page.value - 1) * PER_PAGE, page.value * PER_PAGE));

// A seleção guarda os nomes e atravessa buscas e páginas: "Durin" e "Durín" podem não aparecer juntas.
const selected = ref([]);
const merging = ref(false);
const keep = ref('');
const error = ref(null);
const done = ref('');
const options = computed(() => (list.data.value ?? []).filter((b) => selected.value.includes(b.name)));
const amount = (n) => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'produto' : 'produtos'}`;

function start() {
  // Sugere a mais usada; a pessoa troca se quiser.
  keep.value = options.value.reduce((a, b) => (b.products > a.products ? b : a)).name;
  error.value = null;
  merging.value = true;
}
const { busy, guard } = useBusy();
const merge = guard(async () => {
  error.value = null;
  try {
    const { products } = await api.post('/products/brands/merge', { brands: selected.value, keep: keep.value });
    done.value = `Marcas unidas em ${keep.value}: ${amount(products)} ${products === 1 ? 'mudou' : 'mudaram'} de marca.`;
    selected.value = [];
    merging.value = false;
    await list.reload();
    page.value = 1;
  } catch (e) {
    error.value = e;
  }
});
</script>

<template>
  <div class="page-header"><h1>Marcas</h1></div>
  <p class="muted">Marque as grafias da mesma marca para unir numa só.</p>
  <AppNotice v-if="done" type="ok" role="status">{{ done }}</AppNotice>
  <form class="filters" role="search" @submit.prevent>
    <div class="field search">
      <label for="b-q" class="visually-hidden">Buscar marca</label>
      <UInput id="b-q" icon="i-lucide-search" v-model="q" type="search" placeholder="Nome da marca" />
    </div>
  </form>
  <LoadState
    :loading="list.loading.value && !list.data.value"
    :error="list.error.value"
    :empty="!found.length"
    :empty-message="q ? 'Nenhuma marca com esse nome.' : 'Nenhuma marca ainda. Ela aparece aqui quando um produto ativo tem marca no cadastro.'"
    @retry="list.reload"
  >
    <div class="table-scroll">
      <table v-stack="'Marca'">
        <thead><tr><th>Marca</th><th class="right">Produtos ativos</th></tr></thead>
        <tbody>
          <tr v-for="b in visible" :key="b.name">
            <td><AppCheckbox v-model="selected" :value="b.name">{{ b.name }}</AppCheckbox></td>
            <td class="right"><RouterLink :to="{ name: 'products', query: { brand: b.name } }" :aria-label="`Ver ${amount(b.products)} de ${b.name}`">{{ amount(b.products) }}</RouterLink></td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination :page="page" :per-page="PER_PAGE" :total="found.length" @go="(p) => (page = p)" />
  </LoadState>
  <div v-if="selected.length" class="action-bar selection">
    <span class="names">{{ selected.length === 1 ? 'Marque mais uma para unir a' : 'Marcadas:' }} {{ selected.join(', ') }}</span>
    <UButton @click="selected = []">Limpar</UButton>
    <UButton color="primary" variant="solid" :disabled="selected.length < 2" @click="start">Unir marcas</UButton>
  </div>

  <AppDialog :open="merging" title="Unir marcas" :error="error" @close="merging = false">
    <form @submit.prevent="merge">
      <URadioGroup v-model="keep" legend="Qual nome fica?" :items="options" value-key="name" label-key="name" class="names-list">
        <template #label="{ item }"><span>{{ item.name }} <span class="muted">{{ amount(item.products) }}</span></span></template>
      </URadioGroup>
      <p>Os produtos das outras marcas passam para {{ keep }}, inclusive os inativos. Preço, estoque e vendas não mudam. Não dá para desfazer.</p>
      <div class="dialog-footer">
        <UButton @click="merging = false">Cancelar</UButton>
        <UButton type="submit" color="primary" variant="solid" :disabled="busy">Unir marcas</UButton>
      </div>
    </form>
  </AppDialog>
</template>

<style scoped>
.selection {
  align-items: center;
  margin-inline: 0;
}
@media (max-width: 899px) {
  .selection {
    bottom: calc(var(--tabbar-height) + env(safe-area-inset-bottom)); /* acima da barra de abas */
  }
}
.names {
  flex: 1 1 12rem;
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .names {
    flex-basis: 100%; /* os dois botões ficam juntos na linha de baixo */
  }
}
.names-list {
  margin-bottom: var(--space-3);
}
</style>
