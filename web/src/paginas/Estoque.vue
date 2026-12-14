<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/cliente.js';
import BuscaAutocompletar from '../componentes/BuscaAutocompletar.vue';
import Campo from '../componentes/Campo.vue';
import Estado from '../componentes/Estado.vue';
import { dataEHora, erroDoCampo as e, quantidade as qtd } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const route = useRoute();
const { ehAdmin } = useSessao();
const produto = ref(null);
if (route.query.produto) api.get(`/produtos/${route.query.produto}`).then((p) => (produto.value = p)).catch(() => {});

const form = ref({ tipo: 'entrada', quantidade: '', motivo: '', forcar: false });
const erro = ref(null);
const ok = ref('');
const recentes = useCarga(() => api.get('/estoque/movimentacoes?por_pagina=15'));
const precisaMotivo = computed(() => form.value.tipo === 'ajuste' || form.value.forcar);

async function lancar() {
  erro.value = null;
  ok.value = '';
  try {
    const { saldo } = await api.post('/estoque/movimentacoes', { produto_id: produto.value.id, ...form.value, motivo: form.value.motivo || null });
    ok.value = `${produto.value.nome}: saldo agora é ${qtd(saldo, produto.value.unidade)}.`;
    produto.value = { ...produto.value, saldo };
    form.value = { ...form.value, quantidade: '', motivo: '', forcar: false };
    recentes.recarregar();
  } catch (x) {
    erro.value = x;
  }
}

const TIPOS = { entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste', inventario: 'Inventário', importacao: 'Importação', venda: 'Venda', cancelamento_venda: 'Venda cancelada' };
</script>

<template>
  <h1>Entrada e saída de estoque</h1>

  <form class="bloco formulario" novalidate @submit.prevent="lancar">
    <p class="suave">Chegada de mercadoria, perda, quebra ou uso interno. Venda baixa o estoque sozinha; não lance aqui.</p>
    <p v-if="ok" class="aviso ok" role="status">{{ ok }}</p>
    <p v-if="erro && !erro.campos" class="aviso erro" role="alert">{{ erro.message }}</p>

    <div v-if="produto" class="escolhido">
      <p><strong>{{ produto.nome }}</strong><br /><span class="suave">{{ produto.sku }} · saldo atual {{ qtd(produto.saldo, produto.unidade) }}</span></p>
      <button type="button" class="link" @click="produto = null">Trocar produto</button>
    </div>
    <BuscaAutocompletar v-else rotulo="Produto" caminho="/produtos" placeholder="Nome, SKU ou código de barras" @selecionar="(p) => ((produto = p), (ok = ''))">
      <template #default="{ item }">{{ item.nome }} <span class="suave">{{ item.sku }} · saldo {{ qtd(item.saldo, item.unidade) }}</span></template>
    </BuscaAutocompletar>

    <fieldset class="tipos">
      <legend>Tipo</legend>
      <label class="marcar"><input v-model="form.tipo" type="radio" value="entrada" /> Entrada (chegou mercadoria)</label>
      <label class="marcar"><input v-model="form.tipo" type="radio" value="saida" /> Saída (perda, quebra, uso)</label>
      <label v-if="ehAdmin" class="marcar"><input v-model="form.tipo" type="radio" value="ajuste" /> Ajuste (corrige um lançamento errado)</label>
    </fieldset>

    <div class="grade">
      <Campo v-slot="c" :rotulo="form.tipo === 'ajuste' ? 'Quantidade (negativa para tirar)' : 'Quantidade'" :erro="e(erro, 'quantidade')">
        <input :id="c.id" v-model="form.quantidade" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
      </Campo>
      <Campo v-slot="c" :rotulo="precisaMotivo ? 'Motivo' : 'Motivo (opcional)'" :erro="e(erro, 'motivo')">
        <input :id="c.id" v-model="form.motivo" :placeholder="form.tipo === 'entrada' ? 'Ex.: nota 1234 do fornecedor' : ''" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
      </Campo>
    </div>
    <label v-if="ehAdmin && form.tipo === 'saida'" class="marcar"><input v-model="form.forcar" type="checkbox" /> Permitir saldo negativo (exige motivo)</label>
    <p v-if="e(erro, 'produto_id')" class="aviso erro">Escolha o produto.</p>
    <div class="barra-acoes">
      <button type="submit" class="primario" :disabled="!produto || form.quantidade === ''">Lançar {{ TIPOS[form.tipo].toLowerCase() }}</button>
    </div>
  </form>

  <h2>Últimos lançamentos da loja</h2>
  <Estado
    :carregando="recentes.carregando.value && !recentes.dados.value"
    :erro="recentes.erro.value"
    :vazio="recentes.dados.value?.total === 0"
    mensagem-vazio="Nenhuma movimentação ainda."
    @tentar-de-novo="recentes.recarregar"
  >
    <div class="tabela-rolavel">
      <table>
        <thead><tr><th>Data</th><th>Produto</th><th>Tipo</th><th class="direita">Qtd.</th><th class="so-largo">Quem</th><th class="so-largo">Motivo</th></tr></thead>
        <tbody>
          <tr v-for="m in recentes.dados.value?.itens" :key="m.id">
            <td>{{ dataEHora(m.criado_em) }}</td>
            <td><RouterLink :to="{ name: 'produto', params: { id: m.produto_id } }">{{ m.produto }}</RouterLink></td>
            <td>{{ TIPOS[m.tipo] }}</td>
            <td class="direita" :class="{ 'valor-negativo': m.quantidade < 0 }">{{ m.quantidade > 0 ? '+' : '' }}{{ qtd(m.quantidade) }}</td>
            <td class="so-largo">{{ m.usuario }}</td>
            <td class="so-largo">{{ m.motivo }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </Estado>
</template>

<style scoped>
.formulario {
  max-width: 56rem;
}
.escolhido {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: var(--espaco-2);
  margin-bottom: var(--espaco-3);
  padding: var(--espaco-2) var(--espaco-3);
  background: var(--fundo);
  border-radius: var(--raio);
}
.escolhido p {
  margin: 0;
}
.tipos {
  border: none;
  padding: 0;
  margin: 0 0 var(--espaco-3);
}
.tipos {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--espaco-4);
}
.tipos legend {
  font-weight: 600;
  margin-bottom: var(--espaco-1);
}
</style>
