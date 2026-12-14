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
  <RouterLink :to="{ name: 'pedidos' }" class="voltar">Vendas</RouterLink>
  <Estado :carregando="pedido.carregando.value && !pedido.dados.value" :erro="pedido.erro.value" @tentar-de-novo="pedido.recarregar">
    <template v-if="pedido.dados.value">
      <div v-if="route.query.finalizado && pedido.dados.value.status === 'finalizado'" class="aviso ok" role="status">
        Venda finalizada. O estoque já foi baixado.
      </div>
      <div class="cabecalho-pagina">
        <h1>Venda nº {{ pedido.dados.value.numero }} <span class="selo" :class="pedido.dados.value.status">{{ pedido.dados.value.status }}</span></h1>
        <div class="acoes">
          <button v-if="podeCancelar" type="button" class="perigo" @click="cancelando = true">Cancelar venda</button>
          <RouterLink :to="{ name: 'notinha', params: { id }, query: { formato: 'a4' } }" class="botao" target="_blank">Notinha A4</RouterLink>
          <RouterLink
            :to="{ name: 'notinha', params: { id }, query: { formato: '80mm' } }"
            class="botao"
            :class="{ primario: pedido.dados.value.status !== 'aberto' }"
            target="_blank"
          >Notinha 80mm</RouterLink>
          <RouterLink v-if="pedido.dados.value.status === 'aberto'" :to="{ name: 'venda-pedido', params: { id } }" class="botao primario">Continuar a venda</RouterLink>
        </div>
      </div>

      <section class="bloco">
        <dl class="ficha">
          <div>
            <dt>Cliente</dt>
            <dd>
              <RouterLink v-if="pedido.dados.value.cliente?.id" :to="{ name: 'cliente', params: { id: pedido.dados.value.cliente.id } }">{{ pedido.dados.value.cliente.nome }}</RouterLink>
              <template v-else>{{ pedido.dados.value.cliente?.nome ?? 'Consumidor final' }}</template>
              <br v-if="pedido.dados.value.cliente?.documento" /><small class="suave">{{ documento(pedido.dados.value.cliente?.documento) }}</small>
            </dd>
          </div>
          <div><dt>Vendedor</dt><dd>{{ pedido.dados.value.vendedor }}</dd></div>
          <div><dt>Começada</dt><dd>{{ dataEHora(pedido.dados.value.criado_em) }}</dd></div>
          <div v-if="pedido.dados.value.finalizado_em"><dt>Finalizada</dt><dd>{{ dataEHora(pedido.dados.value.finalizado_em) }}</dd></div>
          <div v-if="pedido.dados.value.status === 'cancelado'">
            <dt>Cancelada</dt>
            <dd>{{ dataEHora(pedido.dados.value.cancelado_em) }} por {{ pedido.dados.value.cancelado_por_nome }}<br /><small class="suave">{{ pedido.dados.value.motivo_cancelamento }}</small></dd>
          </div>
          <div v-if="pedido.dados.value.forcado"><dt>Vendida sem saldo</dt><dd>{{ pedido.dados.value.motivo_forcado }}</dd></div>
        </dl>
      </section>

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

      <div class="grade resumo">
        <section class="bloco">
          <h2>Totais</h2>
          <dl class="valores">
            <dt>Subtotal</dt><dd>{{ dinheiro(pedido.dados.value.subtotal) }}</dd>
            <dt>Desconto na venda</dt><dd>{{ dinheiro(pedido.dados.value.desconto) }}</dd>
            <dt class="total">Total</dt><dd class="total">{{ dinheiro(pedido.dados.value.total) }}</dd>
          </dl>
        </section>
        <section v-if="pedido.dados.value.pagamentos.length" class="bloco">
          <h2>Pagamentos</h2>
          <dl class="valores">
            <template v-for="p in pedido.dados.value.pagamentos" :key="p.id">
              <dt>{{ p.forma_nome }}<template v-if="p.troco"> (recebido {{ dinheiro(p.valor_recebido) }}, troco {{ dinheiro(p.troco) }})</template></dt>
              <dd>{{ dinheiro(p.valor) }}</dd>
            </template>
          </dl>
        </section>
        <section v-if="pedido.dados.value.margem" class="bloco">
          <h2>Margem</h2>
          <dl class="valores">
            <dt>Receita</dt><dd>{{ dinheiro(pedido.dados.value.margem.receita) }}</dd>
            <dt>Custo</dt><dd>{{ dinheiro(pedido.dados.value.margem.custo) }}</dd>
            <dt>Taxas de cartão</dt><dd>{{ dinheiro(pedido.dados.value.margem.taxa) }}</dd>
            <dt class="total">Margem</dt>
            <dd class="total" :class="{ 'valor-negativo': pedido.dados.value.margem.margem < 0 }">
              {{ dinheiro(pedido.dados.value.margem.margem) }}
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
          <div class="rodape-dialogo">
            <button type="button" @click="cancelando = false">Voltar</button>
            <button type="submit" class="perigo">Cancelar a venda</button>
          </div>
        </form>
      </Dialogo>
    </template>
  </Estado>
</template>

<style scoped>
.resumo {
  align-items: start;
}
.resumo h2 {
  font-size: 1rem;
}
</style>
