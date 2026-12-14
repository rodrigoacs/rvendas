<script setup>
import { reactive } from 'vue';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import { dataEHora, dinheiro } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const hoje = new Date().toLocaleDateString('sv-SE');
const periodo = reactive({ de: `${hoje.slice(0, 8)}01`, ate: hoje });
const rel = useCarga(() => api.get(`/relatorios/margem?de=${periodo.de}&ate=${periodo.ate}`), { observar: () => ({ ...periodo }), atraso: 300 });
const pct = (p) => (p === null || p === undefined ? '' : `${p.toLocaleString('pt-BR')}%`);
</script>

<template>
  <h1>Margem das vendas</h1>
  <form class="filtros" @submit.prevent>
    <div class="campo"><label for="m-de">De</label><input id="m-de" v-model="periodo.de" type="date" /></div>
    <div class="campo"><label for="m-ate">Até</label><input id="m-ate" v-model="periodo.ate" type="date" /></div>
  </form>
  <Estado :carregando="rel.carregando.value && !rel.dados.value" :erro="rel.erro.value" @tentar-de-novo="rel.recarregar">
    <template v-if="rel.dados.value">
      <section class="bloco total numero" aria-label="Total do período">
        <p class="principal">
          Margem de {{ dinheiro(rel.dados.value.total.margem) }}
          <span v-if="rel.dados.value.total.margem_percentual !== null">({{ pct(rel.dados.value.total.margem_percentual) }} da receita)</span>
        </p>
        <p class="suave">
          {{ rel.dados.value.total.pedidos }} vendas finalizadas · receita {{ dinheiro(rel.dados.value.total.receita) }} ·
          custo {{ dinheiro(rel.dados.value.total.custo) }} · taxas de cartão {{ dinheiro(rel.dados.value.total.taxa) }}
        </p>
      </section>
      <p v-if="rel.dados.value.pedidos.some((p) => p.sem_custo)" class="aviso atencao">
        Vendas marcadas "sem custo" têm produto sem custo cadastrado: a margem delas aparece maior do que é. Cadastre o custo no produto.
      </p>
      <p v-if="!rel.dados.value.pedidos.length" class="bloco suave">Nenhuma venda finalizada nesse período.</p>
      <div v-else class="tabela-rolavel">
        <table>
          <thead><tr><th>Nº</th><th>Data</th><th class="so-largo">Cliente</th><th class="direita">Receita</th><th class="direita so-largo">Custo</th><th class="direita so-largo">Taxas</th><th class="direita">Margem</th><th class="direita">%</th></tr></thead>
          <tbody>
            <tr v-for="p in rel.dados.value.pedidos" :key="p.id">
              <td><RouterLink :to="{ name: 'pedido', params: { id: p.id } }">{{ p.numero }}</RouterLink></td>
              <td>{{ dataEHora(p.finalizado_em) }}</td>
              <td class="so-largo">{{ p.cliente ?? 'Consumidor final' }}</td>
              <td class="direita">{{ dinheiro(p.receita) }}</td>
              <td class="direita so-largo">{{ dinheiro(p.custo) }}<span v-if="p.sem_custo" class="selo falta">sem custo</span></td>
              <td class="direita so-largo">{{ dinheiro(p.taxa) }}</td>
              <td class="direita" :class="{ 'valor-negativo': p.margem < 0 }">{{ dinheiro(p.margem) }}</td>
              <td class="direita" :class="{ 'valor-negativo': p.margem < 0 }">{{ pct(p.margem_percentual) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </Estado>
</template>

<style scoped>
.total p {
  margin: 0;
}
.total .principal {
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--azul);
}
td .selo {
  margin-left: var(--espaco-1);
}
</style>
