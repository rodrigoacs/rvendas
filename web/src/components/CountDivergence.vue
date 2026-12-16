<script setup>
// Diferença entre o contado e o sistema no último inventário fechado, a custo: perdas e erros
// de lançamento. O carregamento vem de fora (o resumo do topo do painel usa as perdas).
import { computed } from 'vue';
import { money, quantity as qty, withBrand } from '../composables/format.js';
import LoadState from './LoadState.vue';

const props = defineProps({ state: { type: Object, required: true } });
const c = computed(() => props.state.data.value);
const int = new Intl.NumberFormat('pt-BR');
const pct = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const signed = (v, unit) => `${Number(v) > 0 ? '+' : ''}${qty(v, unit)}`;
</script>

<template>
  <LoadState :loading="state.loading.value" :error="state.error.value" @retry="state.reload">
    <div v-if="!c" class="muted">
      <p>Nenhum inventário fechado ainda. Quando uma contagem for fechada em
        <RouterLink :to="{ name: 'inventories' }">Inventários</RouterLink>, as diferenças aparecem aqui.</p>
    </div>
    <template v-else>
      <p class="when muted">
        {{ c.description || 'Inventário' }}, fechado em {{ new Date(c.closed_at).toLocaleDateString('pt-BR') }}.
        <RouterLink :to="{ name: 'inventory', params: { id: c.id } }">Ver a contagem</RouterLink>
      </p>
      <dl class="figures">
        <div><dt>Itens contados</dt><dd class="num">{{ int.format(c.counted_items) }}</dd></div>
        <div>
          <dt>Com diferença</dt>
          <dd class="num">{{ int.format(c.divergent_items) }} <small>{{ c.counted_items ? pct.format(c.divergent_items / c.counted_items) : '' }}</small></dd>
        </div>
        <div><dt>Faltou (a custo)</dt><dd class="num">{{ money(-c.losses) }}</dd></div>
        <div><dt>Sobrou (a custo)</dt><dd class="num">{{ money(c.surplus) }}</dd></div>
      </dl>
      <p v-if="c.without_cost" class="muted note">{{ int.format(c.without_cost) }} produtos com diferença não têm custo e ficam fora dos valores.</p>
      <p v-if="!c.items.length" class="muted">Tudo o que foi contado bateu com o sistema.</p>
      <div v-else class="table-scroll">
        <table v-stack="'Produto'">
          <thead><tr><th>Produto</th><th class="right">Sistema</th><th class="right">Contado</th><th class="right">Diferença</th><th class="right">A custo</th></tr></thead>
          <tbody>
            <tr v-for="i in c.items" :key="i.id">
              <td><RouterLink :to="{ name: 'product', params: { id: i.id } }">{{ withBrand(i) }}</RouterLink></td>
              <td class="right num">{{ qty(i.expected, i.unit) }}</td>
              <td class="right num">{{ qty(i.counted, i.unit) }}</td>
              <td class="right num">{{ signed(i.difference, i.unit) }}</td>
              <td class="right num">{{ i.value == null ? 'sem custo' : money(i.value) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </LoadState>
</template>

<style scoped>
.when {
  margin-bottom: var(--space-3);
}
.figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
  gap: var(--space-3);
  margin: 0 0 var(--space-3);
}
.figures dt {
  color: var(--text-muted);
  font-size: 0.9rem;
}
.figures dd {
  margin: 0;
  font-size: 1.4rem;
  font-weight: 700;
}
.figures small {
  font-size: 0.9rem;
  font-weight: 400;
  color: var(--text-muted);
}
.note {
  font-size: 0.9rem;
}
</style>
