<script setup>
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/cliente.js';
import Campo from '../componentes/Campo.vue';
import Dialogo from '../componentes/Dialogo.vue';
import Estado from '../componentes/Estado.vue';
import { dataEHora, dinheiro, documento, quantidade as qtd } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const route = useRoute();
const { ehAdmin } = useSessao();
const id = route.params.id;
const pedido = useCarga(() => api.get(`/pedidos/${id}`));

const podeCancelar = computed(() => {
  const s = pedido.dados.value?.status;
  return s === 'aberto' || (s === 'finalizado' && ehAdmin.value);
});
const cancelando = ref(false);
const motivo = ref('');
const erro = ref(null);

async function cancelar() {
  erro.value = null;
  try {
    pedido.dados.value = await api.post(`/pedidos/${id}/cancelar`, { motivo: motivo.value || undefined });
    cancelando.value = false;
  } catch (e) {
    erro.value = e.campos?.motivo ?? e.message;
  }
}

const margemDoItem = (item) => pedido.dados.value.margem?.itens.find((m) => m.item_id === item.id);
</script>

<template>
  <Estado :carregando="pedido.carregando.value && !pedido.dados.value" :erro="pedido.erro.value" @tentar-de-novo="pedido.recarregar">
    <template v-if="pedido.dados.value">
      <div v-if="route.query.finalizado && pedido.dados.value.status === 'finalizado'" class="aviso ok" role="status">
        Venda finalizada. O estoque já foi baixado.
      </div>
      <div class="cabecalho-pagina">
        <h1>Venda nº {{ pedido.dados.value.numero }} <span class="selo" :class="pedido.dados.value.status">{{ pedido.dados.value.status }}</span></h1>
        <div class="acoes">
          <RouterLink v-if="pedido.dados.value.status === 'aberto'" :to="{ name: 'venda-pedido', params: { id } }" class="botao primario">Continuar a venda</RouterLink>
          <RouterLink :to="{ name: 'notinha', params: { id }, query: { formato: '80mm' } }" class="botao" :class="{ primario: route.query.finalizado }" target="_blank">Notinha 80mm</RouterLink>
          <RouterLink :to="{ name: 'notinha', params: { id }, query: { formato: 'a4' } }" class="botao" target="_blank">Notinha A4</RouterLink>
          <button v-if="podeCancelar" type="button" class="perigo" @click="cancelando = true">Cancelar venda</button>
        </div>
      </div>

      <div class="bloco grade">
        <p><strong>Cliente</strong><br />{{ pedido.dados.value.cliente?.nome ?? 'Consumidor final' }}<br /><span class="suave">{{ documento(pedido.dados.value.cliente?.documento) }}</span></p>
        <p><strong>Vendedor</strong><br />{{ pedido.dados.value.vendedor }}</p>
        <p><strong>Começada</strong><br />{{ dataEHora(pedido.dados.value.criado_em) }}</p>
        <p v-if="pedido.dados.value.finalizado_em"><strong>Finalizada</strong><br />{{ dataEHora(pedido.dados.value.finalizado_em) }}</p>
        <p v-if="pedido.dados.value.status === 'cancelado'"><strong>Cancelada</strong><br />{{ dataEHora(pedido.dados.value.cancelado_em) }} por {{ pedido.dados.value.cancelado_por_nome }}<br /><span class="suave">{{ pedido.dados.value.motivo_cancelamento }}</span></p>
        <p v-if="pedido.dados.value.forcado"><strong>Vendida sem saldo</strong><br />{{ pedido.dados.value.motivo_forcado }}</p>
      </div>

      <div class="tabela-rolavel">
        <table>
          <thead>
            <tr>
              <th>Produto</th><th class="direita">Qtd.</th><th class="direita so-largo">Preço</th><th class="direita">Desconto</th><th class="direita">Total</th>
              <template v-if="pedido.dados.value.margem"><th class="direita so-largo">Custo</th><th class="direita">Margem</th></template>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in pedido.dados.value.itens" :key="item.id">
              <td>{{ item.nome }}<br /><small class="suave">{{ item.sku }}</small></td>
              <td class="direita">{{ qtd(item.quantidade, item.unidade) }}</td>
              <td class="direita so-largo">{{ dinheiro(item.preco_unitario) }}</td>
              <td class="direita">{{ item.desconto ? dinheiro(item.desconto) : '' }}</td>
              <td class="direita">{{ dinheiro(item.total) }}</td>
              <template v-if="pedido.dados.value.margem">
                <td class="direita so-largo">{{ margemDoItem(item)?.sem_custo ? 'sem custo' : dinheiro(margemDoItem(item)?.custo) }}</td>
                <td class="direita" :class="{ 'valor-negativo': margemDoItem(item)?.margem < 0 }">{{ dinheiro(margemDoItem(item)?.margem) }}</td>
              </template>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="grade">
        <section class="bloco">
          <h2>Totais</h2>
          <dl class="numero lista-valores">
            <dt>Subtotal</dt><dd>{{ dinheiro(pedido.dados.value.subtotal) }}</dd>
            <dt>Desconto na venda</dt><dd>{{ dinheiro(pedido.dados.value.desconto) }}</dd>
            <dt><strong>Total</strong></dt><dd><strong>{{ dinheiro(pedido.dados.value.total) }}</strong></dd>
          </dl>
        </section>
        <section v-if="pedido.dados.value.pagamentos.length" class="bloco">
          <h2>Pagamentos</h2>
          <dl class="numero lista-valores">
            <template v-for="p in pedido.dados.value.pagamentos" :key="p.id">
              <dt>{{ p.forma_nome }}<template v-if="p.troco"> (recebido {{ dinheiro(p.valor_recebido) }}, troco {{ dinheiro(p.troco) }})</template></dt>
              <dd>{{ dinheiro(p.valor) }}</dd>
            </template>
          </dl>
        </section>
        <section v-if="pedido.dados.value.margem" class="bloco">
          <h2>Margem</h2>
          <dl class="numero lista-valores">
            <dt>Receita</dt><dd>{{ dinheiro(pedido.dados.value.margem.receita) }}</dd>
            <dt>Custo</dt><dd>{{ dinheiro(pedido.dados.value.margem.custo) }}</dd>
            <dt>Taxas de cartão</dt><dd>{{ dinheiro(pedido.dados.value.margem.taxa) }}</dd>
            <dt><strong>Margem</strong></dt>
            <dd :class="{ 'valor-negativo': pedido.dados.value.margem.margem < 0 }">
              <strong>{{ dinheiro(pedido.dados.value.margem.margem) }}</strong>
              <template v-if="pedido.dados.value.margem.margem_percentual !== null"> ({{ pedido.dados.value.margem.margem_percentual.toLocaleString('pt-BR') }}%)</template>
            </dd>
          </dl>
          <p v-if="pedido.dados.value.margem.sem_custo" class="aviso atencao">Há item sem custo cadastrado: a margem real é menor do que a mostrada.</p>
        </section>
      </div>

      <Dialogo :aberto="cancelando" titulo="Cancelar esta venda?" @fechar="cancelando = false">
        <form @submit.prevent="cancelar">
          <p v-if="pedido.dados.value.status === 'finalizado'">Os produtos voltam para o estoque. O cancelamento fica registrado com o seu nome.</p>
          <p v-else>A venda ainda não foi finalizada, então o estoque não muda.</p>
          <Campo v-slot="c" :rotulo="pedido.dados.value.status === 'finalizado' ? 'Motivo' : 'Motivo (opcional)'" :erro="erro">
            <input :id="c.id" v-model="motivo" :required="pedido.dados.value.status === 'finalizado'" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <button type="submit" class="perigo">Cancelar a venda</button>
        </form>
      </Dialogo>
    </template>
  </Estado>
</template>

<style scoped>
.grade p {
  margin: 0 0 var(--espaco-2);
}
.lista-valores {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: var(--espaco-1) var(--espaco-3);
  margin: 0;
}
.lista-valores dd {
  margin: 0;
  text-align: right;
}
h1 .selo {
  vertical-align: middle;
  font-size: 0.9rem;
}
</style>
