<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/client.js';
import AppDialog from '../components/AppDialog.vue';
import DetailDialog from '../components/DetailDialog.vue';
import LoadState from '../components/LoadState.vue';
import ProductDetail from '../components/ProductDetail.vue';
import { INVENTORY_STATUS, dateTime, quantity as qty } from '../composables/format.js';
import { useBusy } from '../composables/useBusy.js';
import { useLoader } from '../composables/useLoader.js';
import { useSession } from '../composables/useSession.js';

const route = useRoute();
const { can } = useSession();
const id = route.params.id;
const inv = useLoader(() => api.get(`/inventories/${id}`));
const onlyDifferences = ref(true);
const rows = computed(() => (inv.data.value?.items ?? []).filter((i) => !onlyDifferences.value || i.difference !== 0));

const confirming = ref(null); // 'close' | 'cancel'
const error = ref('');
const { busy, guard } = useBusy();
const run = guard(async () => {
  error.value = '';
  try {
    await api.post(`/inventories/${id}/${confirming.value}`, {});
    confirming.value = null;
    await inv.reload();
  } catch (x) {
    error.value = x.message;
  }
});
</script>

<template>
  <RouterLink :to="{ name: 'inventories' }" class="back">Inventários</RouterLink>
  <LoadState :loading="inv.loading.value && !inv.data.value" :error="inv.error.value" @retry="inv.reload">
    <template v-if="inv.data.value">
      <div class="page-header">
        <h1>Inventário nº {{ inv.data.value.id }} <span class="badge" :class="inv.data.value.status">{{ INVENTORY_STATUS[inv.data.value.status] }}</span></h1>
        <div v-if="inv.data.value.status === 'open'" class="actions">
          <button v-if="can('manage_inventory')" type="button" class="danger" @click="(error = ''), (confirming = 'cancel')">Cancelar inventário</button>
          <RouterLink :to="{ name: 'count' }" class="button" :class="{ primary: !can('manage_inventory') }">Ir para a contagem</RouterLink>
          <button v-if="can('manage_inventory')" type="button" class="primary" :disabled="!inv.data.value.items.length" @click="(error = ''), (confirming = 'close')">Fechar e ajustar estoque</button>
        </div>
      </div>
      <p v-if="inv.data.value.description">{{ inv.data.value.description }}</p>
      <p class="muted">
        Aberto em {{ dateTime(inv.data.value.opened_at) }}.
        <template v-if="inv.data.value.closed_at">Fechado em {{ dateTime(inv.data.value.closed_at) }}.</template>
        <template v-if="inv.data.value.canceled_at">Cancelado em {{ dateTime(inv.data.value.canceled_at) }}.</template>
      </p>
      <div class="block-box summary num">
        <p><strong>{{ inv.data.value.items.length }}</strong> produtos contados</p>
        <p><strong>{{ inv.data.value.with_difference }}</strong> com diferença do sistema</p>
      </div>

      <div class="filters">
        <label class="check"><input v-model="onlyDifferences" type="checkbox" /> Mostrar só os que têm diferença</label>
      </div>
      <p v-if="!rows.length" class="block-box muted">
        {{ inv.data.value.items.length ? 'Nenhuma diferença: o contado bate com o sistema.' : 'Nada contado ainda. A equipe conta pela tela Contagem.' }}
      </p>
      <div v-else class="table-scroll">
        <table v-stack="'Produto'">
          <thead>
            <tr><th>Produto</th><th class="wide-only">Setor</th><th class="right">Sistema</th><th class="right">Contado</th><th class="right">Diferença</th><th class="wide-only">Contado por</th></tr>
          </thead>
          <tbody>
            <tr v-for="i in rows" :key="i.product_id">
              <td><RouterLink :to="{ query: { open: i.product_id } }">{{ i.name }}</RouterLink><br /><small class="muted">{{ i.sku }}</small></td>
              <td class="wide-only">{{ i.section }}</td>
              <td class="right">{{ qty(i.current_stock) }}</td>
              <td class="right">{{ qty(i.counted) }}</td>
              <td class="right" :class="{ 'negative-value': i.difference < 0 }"><strong>{{ i.difference > 0 ? '+' : '' }}{{ qty(i.difference, i.unit) }}</strong></td>
              <td class="wide-only">{{ i.counted_by }}<br /><small class="muted">{{ dateTime(i.counted_at) }}</small></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="inv.data.value.status === 'open'" class="muted">O "sistema" é o estoque de agora: vendas feitas durante a contagem já entram na conta.</p>

      <AppDialog :open="!!confirming" :title="confirming === 'close' ? 'Fechar inventário?' : 'Cancelar inventário?'" :error="error" @close="confirming = null">
        <p v-if="confirming === 'close'">
          Lança {{ inv.data.value.with_difference }} ajustes de estoque para o sistema ficar igual ao contado. Produtos não contados ficam como estão. Não dá para desfazer; para corrigir depois, lance um ajuste.
        </p>
        <p v-else>As contagens são descartadas e o estoque não muda.</p>
        <div class="dialog-footer">
          <button type="button" @click="confirming = null">Voltar</button>
          <button type="button" :class="confirming === 'close' ? 'primary' : 'danger'" :disabled="busy" @click="run">{{ confirming === 'close' ? 'Fechar e ajustar' : 'Cancelar inventário' }}</button>
        </div>
      </AppDialog>
    </template>
  </LoadState>
  <!-- A ficha do produto abre aqui mesmo, sem sair do inventário. -->
  <DetailDialog title="Produto" :component="ProductDetail" />
</template>

<style scoped>
.summary {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-5);
}
.summary p {
  margin: 0;
}
.summary strong {
  font-size: 1.3rem;
}
</style>
