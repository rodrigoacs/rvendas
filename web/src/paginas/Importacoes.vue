<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import Paginacao from '../componentes/Paginacao.vue';
import { dataEHora } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const router = useRouter();
const ORIGENS = {
  produtos: 'Produtos do ERP (cadastro, preço, custo e saldo)',
  contagem: 'Contagem de inventário (planilha da equipe)',
  clientes: 'Clientes do ERP',
};
const origem = ref('produtos');
const arquivo = ref(null);
const enviando = ref(false);
const erro = ref(null);
const pagina = ref(1);
const lista = useCarga(() => api.get(`/importacoes?pagina=${pagina.value}`), { observar: () => pagina.value });

async function enviar() {
  enviando.value = true;
  erro.value = null;
  try {
    const imp = await api.enviarArquivo(`/importacoes?origem=${origem.value}&arquivo=${encodeURIComponent(arquivo.value.name)}`, arquivo.value);
    router.push({ name: 'importacao', params: { id: imp.id } });
  } catch (x) {
    erro.value = x;
  } finally {
    enviando.value = false;
  }
}
</script>

<template>
  <h1>Importações</h1>
  <form class="bloco formulario" @submit.prevent="enviar">
    <p>Envie um CSV (separado por ponto e vírgula ou vírgula, em UTF-8 ou no formato do Excel). Nada muda no sistema até você conferir e aplicar.</p>
    <p v-if="erro" class="aviso erro" role="alert">{{ erro.campos ? Object.values(erro.campos).join(' ') : erro.message }}</p>
    <fieldset class="origens">
      <legend>O que tem no arquivo</legend>
      <label v-for="(texto, valor) in ORIGENS" :key="valor" class="marcar"><input v-model="origem" type="radio" :value="valor" /> {{ texto }}</label>
    </fieldset>
    <div class="campo">
      <label for="arquivo">Arquivo CSV</label>
      <input id="arquivo" type="file" accept=".csv,text/csv,text/plain" @change="arquivo = $event.target.files[0] ?? null" />
    </div>
    <button type="submit" class="primario" :disabled="!arquivo || enviando">{{ enviando ? 'Conferindo o arquivo...' : 'Enviar e conferir' }}</button>
  </form>

  <h2>Importações anteriores</h2>
  <Estado
    :carregando="lista.carregando.value && !lista.dados.value"
    :erro="lista.erro.value"
    :vazio="lista.dados.value?.total === 0"
    mensagem-vazio="Nenhum arquivo enviado ainda."
    @tentar-de-novo="lista.recarregar"
  >
    <div class="tabela-rolavel">
      <table>
        <thead><tr><th>Arquivo</th><th>Tipo</th><th>Situação</th><th class="direita">Linhas ok</th><th class="direita">Com erro</th><th class="so-largo">Enviado em</th></tr></thead>
        <tbody>
          <tr v-for="i in lista.dados.value?.itens" :key="i.id" class="clicavel" @click="router.push({ name: 'importacao', params: { id: i.id } })">
            <td><RouterLink :to="{ name: 'importacao', params: { id: i.id } }" @click.stop>{{ i.arquivo_nome || `Importação ${i.id}` }}</RouterLink></td>
            <td>{{ i.origem }}</td>
            <td><span class="selo" :class="i.status">{{ i.status }}</span></td>
            <td class="direita">{{ i.linhas_ok }}</td>
            <td class="direita" :class="{ 'valor-negativo': i.linhas_erro }">{{ i.linhas_erro }}</td>
            <td class="so-largo">{{ dataEHora(i.criado_em) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Paginacao :pagina="lista.dados.value?.pagina" :por-pagina="lista.dados.value?.por_pagina" :total="lista.dados.value?.total" @ir="(p) => (pagina = p)" />
  </Estado>
</template>

<style scoped>
.formulario {
  max-width: 48rem;
}
.origens {
  border: none;
  padding: 0;
  margin: 0 0 var(--espaco-3);
}
.origens legend {
  font-weight: 600;
}
input[type='radio'] {
  width: 1.25rem;
  height: 1.25rem;
  min-height: 0;
  margin: 0;
  accent-color: var(--azul);
}
input[type='file'] {
  padding: var(--espaco-2);
}
</style>
