<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/cliente.js';
import Dialogo from '../componentes/Dialogo.vue';
import Estado from '../componentes/Estado.vue';
import { dataEHora, quantidade as qtd } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const route = useRoute();
const { ehAdmin } = useSessao();
const id = route.params.id;
const inv = useCarga(() => api.get(`/inventarios/${id}`));
const soDiferencas = ref(true);
const linhas = computed(() => (inv.dados.value?.itens ?? []).filter((i) => !soDiferencas.value || i.diferenca !== 0));

const confirmar = ref(null); // 'fechar' | 'cancelar'
const erro = ref('');
async function executar() {
  erro.value = '';
  try {
    await api.post(`/inventarios/${id}/${confirmar.value}`, {});
    confirmar.value = null;
    await inv.recarregar();
  } catch (x) {
    erro.value = x.message;
  }
}
</script>

<template>
  <RouterLink :to="{ name: 'inventarios' }" class="voltar">Inventários</RouterLink>
  <Estado :carregando="inv.carregando.value && !inv.dados.value" :erro="inv.erro.value" @tentar-de-novo="inv.recarregar">
    <template v-if="inv.dados.value">
      <div class="cabecalho-pagina">
        <h1>Inventário nº {{ inv.dados.value.id }} <span class="selo" :class="inv.dados.value.status">{{ inv.dados.value.status }}</span></h1>
        <div v-if="inv.dados.value.status === 'aberto'" class="acoes">
          <button v-if="ehAdmin" type="button" class="perigo" @click="confirmar = 'cancelar'">Cancelar inventário</button>
          <RouterLink :to="{ name: 'contagem' }" class="botao" :class="{ primario: !ehAdmin }">Ir para a contagem</RouterLink>
          <button v-if="ehAdmin" type="button" class="primario" :disabled="!inv.dados.value.itens.length" @click="confirmar = 'fechar'">Fechar e ajustar estoque</button>
        </div>
      </div>
      <p v-if="inv.dados.value.descricao">{{ inv.dados.value.descricao }}</p>
      <p class="suave">
        Aberto em {{ dataEHora(inv.dados.value.aberto_em) }}.
        <template v-if="inv.dados.value.fechado_em">Fechado em {{ dataEHora(inv.dados.value.fechado_em) }}.</template>
        <template v-if="inv.dados.value.cancelado_em">Cancelado em {{ dataEHora(inv.dados.value.cancelado_em) }}.</template>
      </p>
      <p v-if="erro" class="aviso erro" role="alert">{{ erro }}</p>

      <div class="bloco resumo numero">
        <p><strong>{{ inv.dados.value.itens.length }}</strong> produtos contados</p>
        <p><strong>{{ inv.dados.value.com_diferenca }}</strong> com diferença do sistema</p>
      </div>

      <div class="filtros">
        <label class="marcar"><input v-model="soDiferencas" type="checkbox" /> Mostrar só os que têm diferença</label>
      </div>
      <p v-if="!linhas.length" class="bloco suave">
        {{ inv.dados.value.itens.length ? 'Nenhuma diferença: o contado bate com o sistema.' : 'Nada contado ainda. A equipe conta pela tela Contagem ou pela importação de planilha.' }}
      </p>
      <div v-else class="tabela-rolavel">
        <table>
          <thead>
            <tr><th>Produto</th><th class="so-largo">Setor</th><th class="direita">Sistema</th><th class="direita">Contado</th><th class="direita">Diferença</th><th class="so-largo">Contado por</th></tr>
          </thead>
          <tbody>
            <tr v-for="i in linhas" :key="i.produto_id">
              <td><RouterLink :to="{ name: 'produto', params: { id: i.produto_id } }">{{ i.nome }}</RouterLink><br /><small class="suave">{{ i.sku }}</small></td>
              <td class="so-largo">{{ i.setor }}</td>
              <td class="direita">{{ qtd(i.saldo_atual) }}</td>
              <td class="direita">{{ qtd(i.contado) }}</td>
              <td class="direita" :class="{ 'valor-negativo': i.diferenca < 0 }"><strong>{{ i.diferenca > 0 ? '+' : '' }}{{ qtd(i.diferenca, i.unidade) }}</strong></td>
              <td class="so-largo">{{ i.contado_por }}<br /><small class="suave">{{ dataEHora(i.contado_em) }}</small></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="inv.dados.value.status === 'aberto'" class="suave">O "sistema" é o saldo de agora: vendas feitas durante a contagem já entram na conta.</p>

      <Dialogo :aberto="!!confirmar" :titulo="confirmar === 'fechar' ? 'Fechar inventário?' : 'Cancelar inventário?'" @fechar="confirmar = null">
        <p v-if="confirmar === 'fechar'">
          Lança {{ inv.dados.value.com_diferenca }} ajustes de estoque para o saldo ficar igual ao contado. Produtos não contados ficam como estão. Não dá para desfazer; para corrigir depois, lance um ajuste.
        </p>
        <p v-else>As contagens são descartadas e o estoque não muda.</p>
        <div class="rodape-dialogo">
          <button type="button" @click="confirmar = null">Voltar</button>
          <button type="button" :class="confirmar === 'fechar' ? 'primario' : 'perigo'" @click="executar">{{ confirmar === 'fechar' ? 'Fechar e ajustar' : 'Cancelar inventário' }}</button>
        </div>
      </Dialogo>
    </template>
  </Estado>
</template>

<style scoped>
.resumo {
  display: flex;
  flex-wrap: wrap;
  gap: var(--espaco-2) var(--espaco-5);
}
.resumo p {
  margin: 0;
}
.resumo strong {
  font-size: 1.3rem;
}
</style>
