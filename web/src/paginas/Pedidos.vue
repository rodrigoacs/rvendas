<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import Paginacao from '../componentes/Paginacao.vue';
import { dataEHora, dinheiro } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const router = useRouter();
const filtros = reactive({ numero: '', status: '', de: '', ate: '' });
const pagina = ref(1);
const lista = useCarga(
  () => api.get(`/pedidos?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)), pagina: pagina.value })}`),
  { observar: () => [filtros, pagina.value], atraso: 250 },
);
</script>

<template>
  <div class="cabecalho-pagina">
    <h1>Vendas</h1>
    <RouterLink :to="{ name: 'venda' }" class="botao primario">Nova venda</RouterLink>
  </div>
  <form class="filtros" role="search" @submit.prevent>
    <div class="campo"><label for="f-numero">Nº da venda</label><input id="f-numero" v-model="filtros.numero" inputmode="numeric" @input="pagina = 1" /></div>
    <div class="campo">
      <label for="f-status">Situação</label>
      <select id="f-status" v-model="filtros.status" @change="pagina = 1">
        <option value="">Todas</option><option value="aberto">Em aberto</option><option value="finalizado">Finalizadas</option><option value="cancelado">Canceladas</option>
      </select>
    </div>
    <div class="campo"><label for="f-de">De</label><input id="f-de" v-model="filtros.de" type="date" @change="pagina = 1" /></div>
    <div class="campo"><label for="f-ate">Até</label><input id="f-ate" v-model="filtros.ate" type="date" @change="pagina = 1" /></div>
  </form>
  <Estado
    :carregando="lista.carregando.value && !lista.dados.value"
    :erro="lista.erro.value"
    :vazio="lista.dados.value?.total === 0"
    mensagem-vazio="Nenhuma venda com esses filtros."
    @tentar-de-novo="lista.recarregar"
  >
    <div class="tabela-rolavel">
      <table>
        <thead><tr><th>Nº</th><th>Data</th><th>Cliente</th><th class="so-largo">Vendedor</th><th>Situação</th><th class="direita">Total</th></tr></thead>
        <tbody>
          <tr v-for="p in lista.dados.value?.itens" :key="p.id" class="clicavel" @click="router.push({ name: 'pedido', params: { id: p.id } })">
            <td><RouterLink :to="{ name: 'pedido', params: { id: p.id } }" class="numero" @click.stop>{{ p.numero }}</RouterLink></td>
            <td>{{ dataEHora(p.finalizado_em ?? p.criado_em) }}</td>
            <td>{{ p.cliente ?? 'Consumidor final' }}</td>
            <td class="so-largo">{{ p.vendedor }}</td>
            <td><span class="selo" :class="p.status">{{ p.status }}</span></td>
            <td class="direita">{{ dinheiro(p.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Paginacao :pagina="lista.dados.value?.pagina" :por-pagina="lista.dados.value?.por_pagina" :total="lista.dados.value?.total" @ir="(p) => (pagina = p)" />
  </Estado>
</template>
