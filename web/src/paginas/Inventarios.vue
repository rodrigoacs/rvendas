<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import Dialogo from '../componentes/Dialogo.vue';
import Estado from '../componentes/Estado.vue';
import Paginacao from '../componentes/Paginacao.vue';
import { dataEHora } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const router = useRouter();
const { ehAdmin } = useSessao();
const pagina = ref(1);
const lista = useCarga(() => api.get(`/inventarios?pagina=${pagina.value}`), { observar: () => pagina.value });
const abrindo = ref(false);
const descricao = ref('');
const erro = ref('');

async function abrir() {
  erro.value = '';
  try {
    const inv = await api.post('/inventarios', { descricao: descricao.value || null });
    router.push({ name: 'inventario', params: { id: inv.id } });
  } catch (x) {
    erro.value = x.message;
  }
}
const temAberto = () => lista.dados.value?.itens.some((i) => i.status === 'aberto');
</script>

<template>
  <div class="cabecalho-pagina">
    <h1>Inventários</h1>
    <button v-if="ehAdmin && lista.dados.value && !temAberto()" type="button" class="primario" @click="(erro = ''), (abrindo = true)">Abrir inventário</button>
  </div>
  <Estado
    :carregando="lista.carregando.value && !lista.dados.value"
    :erro="lista.erro.value"
    :vazio="lista.dados.value?.total === 0"
    :mensagem-vazio="ehAdmin ? 'Nenhum inventário ainda. Use Abrir inventário; a equipe conta pela tela Contagem.' : 'Nenhum inventário ainda. O administrador abre e a equipe conta pela tela Contagem.'"
    @tentar-de-novo="lista.recarregar"
  >
    <div class="tabela-rolavel">
      <table>
        <thead><tr><th>Nº</th><th>Descrição</th><th>Situação</th><th class="direita">Itens contados</th><th class="so-largo">Aberto em</th></tr></thead>
        <tbody>
          <tr v-for="i in lista.dados.value?.itens" :key="i.id" class="clicavel" @click="router.push({ name: 'inventario', params: { id: i.id } })">
            <td><RouterLink :to="{ name: 'inventario', params: { id: i.id } }" @click.stop>{{ i.id }}</RouterLink></td>
            <td>{{ i.descricao }}</td>
            <td><span class="selo" :class="i.status">{{ i.status }}</span></td>
            <td class="direita">{{ i.itens }}</td>
            <td class="so-largo">{{ dataEHora(i.aberto_em) }} por {{ i.aberto_por_nome }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Paginacao :pagina="lista.dados.value?.pagina" :por-pagina="lista.dados.value?.por_pagina" :total="lista.dados.value?.total" @ir="(p) => (pagina = p)" />
  </Estado>

  <Dialogo :aberto="abrindo" titulo="Abrir inventário" @fechar="abrindo = false">
    <form @submit.prevent="abrir">
      <p v-if="erro" class="aviso erro" role="alert">{{ erro }}</p>
      <p>A equipe conta pela tela Contagem. O estoque só muda quando você fechar o inventário.</p>
      <div class="campo">
        <label for="inv-desc">Descrição (opcional)</label>
        <input id="inv-desc" v-model="descricao" placeholder="Ex.: Inventário geral de dezembro" autocomplete="off" />
      </div>
      <div class="rodape-dialogo">
        <button type="button" @click="abrindo = false">Cancelar</button>
        <button type="submit" class="primario">Abrir inventário</button>
      </div>
    </form>
  </Dialogo>
</template>
