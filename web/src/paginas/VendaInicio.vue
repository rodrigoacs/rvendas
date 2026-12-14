<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import { dataEHora, dinheiro } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const router = useRouter();
const abertos = useCarga(() => api.get('/pedidos?status=aberto&por_pagina=20'));
const erro = ref(null);

async function comecar() {
  try {
    const pedido = await api.post('/pedidos', {});
    router.push({ name: 'venda-pedido', params: { id: pedido.id } });
  } catch (e) {
    erro.value = e.message;
  }
}
</script>

<template>
  <div class="cabecalho-pagina">
    <h1>Nova venda</h1>
    <button type="button" class="primario" @click="comecar">Começar venda</button>
  </div>
  <p v-if="erro" class="aviso erro" role="alert">{{ erro }}</p>

  <h2>Vendas em aberto e orçamentos</h2>
  <Estado
    :carregando="abertos.carregando.value"
    :erro="abertos.erro.value"
    :vazio="abertos.dados.value?.itens.length === 0"
    mensagem-vazio="Nenhuma venda em aberto. As vendas começadas e não finalizadas aparecem aqui para continuar."
    @tentar-de-novo="abertos.recarregar"
  >
    <div class="tabela-rolavel">
      <table>
        <thead>
          <tr><th>Nº</th><th>Cliente</th><th class="so-largo">Vendedor</th><th class="so-largo">Começada em</th><th class="direita">Total</th><th><span class="visualmente-oculto">Ação</span></th></tr>
        </thead>
        <tbody>
          <tr v-for="p in abertos.dados.value?.itens" :key="p.id">
            <td class="numero">{{ p.numero }}</td>
            <td>{{ p.cliente ?? 'Consumidor final' }}</td>
            <td class="so-largo">{{ p.vendedor }}</td>
            <td class="so-largo">{{ dataEHora(p.criado_em) }}</td>
            <td class="direita">{{ dinheiro(p.total) }}</td>
            <td><RouterLink :to="{ name: 'venda-pedido', params: { id: p.id } }">Continuar</RouterLink></td>
          </tr>
        </tbody>
      </table>
    </div>
  </Estado>
</template>
