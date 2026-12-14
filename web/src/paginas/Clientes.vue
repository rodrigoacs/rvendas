<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import Paginacao from '../componentes/Paginacao.vue';
import { documento, telefone } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const router = useRouter();
const q = ref('');
const pagina = ref(1);
const lista = useCarga(
  () => api.get(`/clientes?${new URLSearchParams({ ...(q.value.trim() && { q: q.value.trim() }), pagina: pagina.value })}`),
  { observar: () => [q.value, pagina.value], atraso: 250 },
);
</script>

<template>
  <div class="cabecalho-pagina">
    <h1>Clientes</h1>
    <RouterLink :to="{ name: 'cliente-novo' }" class="botao primario">Cadastrar cliente</RouterLink>
  </div>
  <form class="filtros" role="search" @submit.prevent>
    <div class="campo busca">
      <label for="busca-cliente">Buscar</label>
      <input id="busca-cliente" v-model="q" type="search" placeholder="Nome, CPF/CNPJ, telefone ou e-mail" @input="pagina = 1" />
    </div>
  </form>
  <Estado
    :carregando="lista.carregando.value && !lista.dados.value"
    :erro="lista.erro.value"
    :vazio="lista.dados.value?.total === 0"
    :mensagem-vazio="q ? `Nenhum cliente encontrado para &quot;${q}&quot;.` : 'Nenhum cliente cadastrado ainda. Cadastre aqui ou na própria venda.'"
    @tentar-de-novo="lista.recarregar"
  >
    <!-- Linhas de altura única e área fixa com rolagem: a paginação não muda de lugar. -->
    <div class="tabela-rolavel tabela-clientes">
      <table>
        <thead><tr><th>Nome</th><th class="col-doc">CPF/CNPJ</th><th class="so-largo col-contato">Contato</th></tr></thead>
        <tbody>
          <tr v-for="c in lista.dados.value?.itens" :key="c.id" class="clicavel" @click="router.push({ name: 'cliente', params: { id: c.id } })">
            <td :title="c.nome_fantasia ? `${c.nome} · ${c.nome_fantasia}` : c.nome">
              <RouterLink :to="{ name: 'cliente', params: { id: c.id } }" @click.stop>{{ c.nome }}</RouterLink>
              <span v-if="!c.ativo" class="selo cancelado">inativo</span>
              <small v-if="c.nome_fantasia" class="suave"> · {{ c.nome_fantasia }}</small>
            </td>
            <td class="numero">{{ documento(c.documento) }}</td>
            <td class="so-largo" :title="c.email || undefined">
              {{ telefone(c.celular || c.telefone) }}<small v-if="c.email" class="suave"> · {{ c.email }}</small>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <Paginacao :pagina="lista.dados.value?.pagina" :por-pagina="lista.dados.value?.por_pagina" :total="lista.dados.value?.total" @ir="(p) => (pagina = p)" />
  </Estado>
</template>

<style scoped>
.tabela-clientes {
  height: min(36rem, 65dvh);
  overflow-y: auto;
}
.tabela-clientes table {
  table-layout: fixed;
}
.tabela-clientes td {
  height: 3rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.col-doc {
  width: 11rem;
}
.col-contato {
  width: 35%;
}
</style>
