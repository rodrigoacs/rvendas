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
    <div class="campo">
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
    <div class="tabela-rolavel">
      <table>
        <thead><tr><th>Nome</th><th>CPF/CNPJ</th><th class="so-largo">Contato</th></tr></thead>
        <tbody>
          <tr v-for="c in lista.dados.value?.itens" :key="c.id" class="clicavel" @click="router.push({ name: 'cliente', params: { id: c.id } })">
            <td>
              <RouterLink :to="{ name: 'cliente', params: { id: c.id } }" @click.stop>{{ c.nome }}</RouterLink>
              <span v-if="!c.ativo" class="selo cancelado">inativo</span>
              <br v-if="c.nome_fantasia" /><small v-if="c.nome_fantasia" class="suave">{{ c.nome_fantasia }}</small>
            </td>
            <td class="numero">{{ documento(c.documento) }}</td>
            <td class="so-largo">{{ telefone(c.celular || c.telefone) }}<br v-if="c.email" /><small class="suave">{{ c.email }}</small></td>
          </tr>
        </tbody>
      </table>
    </div>
    <Paginacao :pagina="lista.dados.value?.pagina" :por-pagina="lista.dados.value?.por_pagina" :total="lista.dados.value?.total" @ir="(p) => (pagina = p)" />
  </Estado>
</template>
