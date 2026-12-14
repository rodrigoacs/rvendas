<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import Paginacao from '../componentes/Paginacao.vue';
import { dinheiro, quantidade as qtd } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const router = useRouter();
const { ehAdmin } = useSessao();
const categorias = useCarga(() => api.get('/categorias'));
const filtros = reactive({ q: '', categoria_id: '', abaixo_de: '', sem_dados_envio: false, inativos: false });
const pagina = ref(1);

function consulta() {
  const p = new URLSearchParams({ pagina: pagina.value });
  if (filtros.q.trim()) p.set('q', filtros.q.trim());
  if (filtros.categoria_id) p.set('categoria_id', filtros.categoria_id);
  if (filtros.abaixo_de !== '') p.set('abaixo_de', filtros.abaixo_de);
  if (filtros.sem_dados_envio) p.set('sem_dados_envio', 'true');
  if (filtros.inativos) p.set('ativo', 'false');
  return p;
}
const lista = useCarga(() => api.get(`/produtos?${consulta()}`), { observar: () => [filtros, pagina.value], atraso: 250 });
</script>

<template>
  <div class="cabecalho-pagina">
    <h1>Produtos</h1>
    <RouterLink v-if="ehAdmin" :to="{ name: 'produto-novo' }" class="botao primario">Cadastrar produto</RouterLink>
  </div>
  <form class="filtros" role="search" @submit.prevent @input="pagina = 1" @change="pagina = 1">
    <div class="campo"><label for="p-q">Buscar</label><input id="p-q" v-model="filtros.q" type="search" placeholder="Nome, SKU ou código de barras" /></div>
    <div class="campo">
      <label for="p-cat">Categoria</label>
      <select id="p-cat" v-model="filtros.categoria_id">
        <option value="">Todas</option>
        <option v-for="c in categorias.dados.value" :key="c.id" :value="c.id">{{ c.nome }}</option>
      </select>
    </div>
    <div class="campo"><label for="p-abaixo">Saldo abaixo de</label><input id="p-abaixo" v-model="filtros.abaixo_de" inputmode="decimal" placeholder="Ex.: 5" /></div>
    <label class="marcar"><input v-model="filtros.sem_dados_envio" type="checkbox" /> Falta dado de envio</label>
    <label class="marcar"><input v-model="filtros.inativos" type="checkbox" /> Só inativos</label>
  </form>
  <Estado
    :carregando="lista.carregando.value && !lista.dados.value"
    :erro="lista.erro.value"
    :vazio="lista.dados.value?.total === 0"
    mensagem-vazio="Nenhum produto com esses filtros. Os produtos do ERP antigo entram pela Importação."
    @tentar-de-novo="lista.recarregar"
  >
    <div class="tabela-rolavel">
      <table>
        <thead>
          <tr><th>Produto</th><th class="so-largo">Categoria</th><th class="direita">Saldo</th><th class="direita">Preço</th><th v-if="ehAdmin" class="direita so-largo">Custo</th></tr>
        </thead>
        <tbody>
          <tr v-for="p in lista.dados.value?.itens" :key="p.id" class="clicavel" @click="router.push({ name: 'produto', params: { id: p.id } })">
            <td>
              <RouterLink :to="{ name: 'produto', params: { id: p.id } }" @click.stop>{{ p.nome }}</RouterLink><br />
              <small class="suave">{{ p.sku }}<template v-if="p.ean"> · {{ p.ean }}</template></small>
              <span v-if="p.falta_dado_envio" class="selo falta">falta dado de envio</span>
              <span v-if="!p.ativo" class="selo cancelado">inativo</span>
            </td>
            <td class="so-largo">{{ p.categoria }}</td>
            <td class="direita" :class="{ 'valor-negativo': p.saldo < 0 }">{{ qtd(p.saldo, p.unidade) }}</td>
            <td class="direita">{{ p.preco === null ? 'sem preço' : dinheiro(p.preco) }}</td>
            <td v-if="ehAdmin" class="direita so-largo">{{ dinheiro(p.custo) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Paginacao :pagina="lista.dados.value?.pagina" :por-pagina="lista.dados.value?.por_pagina" :total="lista.dados.value?.total" @ir="(p) => (pagina = p)" />
  </Estado>
</template>

<style scoped>
td .selo {
  margin-left: var(--espaco-1);
}
</style>
