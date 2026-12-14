<script setup>
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import Paginacao from '../componentes/Paginacao.vue';
import { dataEHora, dinheiro, quantidade as qtd } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const route = useRoute();
const { ehAdmin } = useSessao();
const id = route.params.id;
const produto = useCarga(() => api.get(`/produtos/${id}`));
const pagina = ref(1);
const movs = useCarga(() => api.get(`/estoque/movimentacoes?produto_id=${id}&por_pagina=20&pagina=${pagina.value}`), { observar: () => pagina.value });

const TIPOS = { entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste', inventario: 'Inventário', importacao: 'Importação', venda: 'Venda', cancelamento_venda: 'Venda cancelada' };
</script>

<template>
  <Estado :carregando="produto.carregando.value && !produto.dados.value" :erro="produto.erro.value" @tentar-de-novo="produto.recarregar">
    <template v-if="produto.dados.value">
      <div class="cabecalho-pagina">
        <h1>{{ produto.dados.value.nome }} <span v-if="!produto.dados.value.ativo" class="selo cancelado">inativo</span></h1>
        <div class="acoes">
          <RouterLink :to="{ name: 'estoque', query: { produto: id } }" class="botao">Lançar entrada ou saída</RouterLink>
          <RouterLink v-if="ehAdmin" :to="{ name: 'produto-editar', params: { id } }" class="botao primario">Editar produto</RouterLink>
        </div>
      </div>

      <section class="bloco grade dados">
        <p><strong>Saldo</strong><br /><span class="destaque numero" :class="{ 'valor-negativo': produto.dados.value.saldo < 0 }">{{ qtd(produto.dados.value.saldo, produto.dados.value.unidade) }}</span></p>
        <p><strong>Preço</strong><br /><span class="destaque numero">{{ produto.dados.value.preco === null ? 'sem preço' : dinheiro(produto.dados.value.preco) }}</span></p>
        <p v-if="ehAdmin"><strong>Custo</strong><br /><span class="numero">{{ dinheiro(produto.dados.value.custo) || 'sem custo' }}</span></p>
        <p><strong>SKU</strong><br />{{ produto.dados.value.sku }}</p>
        <p><strong>Código de barras</strong><br />{{ produto.dados.value.ean || 'não tem' }}</p>
        <p v-if="produto.dados.value.legado_codigo"><strong>Código no ERP antigo</strong><br />{{ produto.dados.value.legado_codigo }}</p>
        <p><strong>Categoria</strong><br />{{ produto.dados.value.categoria || 'sem categoria' }}</p>
        <p v-if="produto.dados.value.marca"><strong>Marca</strong><br />{{ produto.dados.value.marca }}</p>
        <p v-if="produto.dados.value.ncm"><strong>NCM</strong><br />{{ produto.dados.value.ncm }}</p>
        <p><strong>Reserva do balcão</strong><br />{{ qtd(produto.dados.value.estoque_reserva_balcao, produto.dados.value.unidade) }}</p>
        <p><strong>Venda online</strong><br />
          <template v-if="produto.dados.value.vender_online">Sim, disponível {{ qtd(produto.dados.value.disponivel_online, produto.dados.value.unidade) }}</template>
          <template v-else>Não</template>
          <span v-if="produto.dados.value.falta_dado_envio" class="selo falta">falta dado de envio</span>
        </p>
      </section>

      <h2>Movimentações de estoque</h2>
      <Estado
        :carregando="movs.carregando.value && !movs.dados.value"
        :erro="movs.erro.value"
        :vazio="movs.dados.value?.total === 0"
        mensagem-vazio="Nenhuma movimentação ainda. O saldo começa na importação, numa entrada ou no inventário."
        @tentar-de-novo="movs.recarregar"
      >
        <div class="tabela-rolavel">
          <table>
            <thead><tr><th>Data</th><th>Tipo</th><th class="direita">Quantidade</th><th class="so-largo">Quem</th><th>Motivo / origem</th></tr></thead>
            <tbody>
              <tr v-for="m in movs.dados.value?.itens" :key="m.id">
                <td>{{ dataEHora(m.criado_em) }}</td>
                <td>{{ TIPOS[m.tipo] }}<span v-if="m.forcado" class="selo negativo">sem saldo</span></td>
                <td class="direita" :class="{ 'valor-negativo': m.quantidade < 0 }">{{ m.quantidade > 0 ? '+' : '' }}{{ qtd(m.quantidade) }}</td>
                <td class="so-largo">{{ m.usuario }}</td>
                <td>
                  <RouterLink v-if="m.pedido_id" :to="{ name: 'pedido', params: { id: m.pedido_id } }">Venda</RouterLink>
                  <RouterLink v-else-if="m.inventario_id" :to="{ name: 'inventario', params: { id: m.inventario_id } }">Inventário nº {{ m.inventario_id }}</RouterLink>
                  {{ m.motivo }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Paginacao :pagina="movs.dados.value?.pagina" :por-pagina="movs.dados.value?.por_pagina" :total="movs.dados.value?.total" @ir="(p) => (pagina = p)" />
      </Estado>
    </template>
  </Estado>
</template>

<style scoped>
.dados p {
  margin: 0 0 var(--espaco-2);
}
.destaque {
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--azul);
}
.destaque.valor-negativo {
  color: var(--erro);
}
td .selo {
  margin-left: var(--espaco-1);
}
</style>
