<script setup>
// Notinha de balcão: não é documento fiscal. Mostra só o que o cliente pode ver (nunca custo ou margem).
import { computed, onBeforeUnmount, watchEffect } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import { cep, dataEHora, dinheiro, documento, quantidade as qtd } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const route = useRoute();
const carga = useCarga(async () => {
  const [pedido, loja] = await Promise.all([api.get(`/pedidos/${route.params.id}`), api.get('/loja')]);
  return { pedido, loja };
});

const formato = computed(() => (['80mm', 'a4'].includes(route.query.formato) ? route.query.formato : carga.dados.value?.loja.formato_notinha ?? '80mm'));
const imprimir = () => window.print();
const TITULOS = { aberto: 'ORÇAMENTO', finalizado: 'COMPROVANTE DE VENDA', cancelado: 'CANCELADO' };

// O tamanho do papel só pode ir num @page global; troca junto com o formato.
const estiloPagina = document.createElement('style');
document.head.append(estiloPagina);
watchEffect(() => {
  estiloPagina.textContent = formato.value === 'a4' ? '@page { size: A4; margin: 15mm; }' : '@page { size: 80mm auto; margin: 3mm; }';
});
onBeforeUnmount(() => estiloPagina.remove());

const endereco = computed(() => {
  const e = carga.dados.value?.pedido.cliente?.endereco;
  if (!e) return '';
  return [[e.logradouro, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, `${e.cidade}/${e.uf}`, cep(e.cep)].filter(Boolean).join(' · ');
});
</script>

<template>
  <div class="barra-impressao">
    <button type="button" class="primario" @click="imprimir">Imprimir</button>
    <RouterLink :to="{ name: 'notinha', query: { formato: formato === 'a4' ? '80mm' : 'a4' } }" class="botao" replace>
      Trocar para {{ formato === 'a4' ? 'térmica 80mm' : 'folha A4' }}
    </RouterLink>
    <RouterLink v-if="carga.dados.value" :to="{ name: 'pedido', params: { id: route.params.id } }" class="botao">Voltar para a venda</RouterLink>
  </div>

  <Estado :carregando="carga.carregando.value" :erro="carga.erro.value" @tentar-de-novo="carga.recarregar">
    <article v-if="carga.dados.value" class="notinha" :class="`f-${formato}`">
      <p class="nao-fiscal">NÃO É DOCUMENTO FISCAL</p>

      <header class="loja">
        <h1>{{ carga.dados.value.loja.nome_fantasia }}</h1>
        <p v-if="carga.dados.value.loja.razao_social">{{ carga.dados.value.loja.razao_social }}</p>
        <p v-if="carga.dados.value.loja.cnpj">CNPJ {{ documento(carga.dados.value.loja.cnpj) }}</p>
        <p v-if="carga.dados.value.loja.endereco">{{ carga.dados.value.loja.endereco }}</p>
        <p v-if="carga.dados.value.loja.telefone || carga.dados.value.loja.whatsapp">
          {{ [carga.dados.value.loja.telefone, carga.dados.value.loja.whatsapp && `WhatsApp ${carga.dados.value.loja.whatsapp}`].filter(Boolean).join(' · ') }}
        </p>
      </header>

      <h2 class="titulo">{{ TITULOS[carga.dados.value.pedido.status] }} Nº {{ carga.dados.value.pedido.numero }}</h2>
      <p class="meta">
        {{ dataEHora(carga.dados.value.pedido.finalizado_em ?? carga.dados.value.pedido.criado_em) }} · Vendedor: {{ carga.dados.value.pedido.vendedor }}
      </p>
      <p v-if="carga.dados.value.pedido.status === 'aberto'" class="meta">Valores sujeitos a alteração até a finalização da venda.</p>

      <section v-if="carga.dados.value.pedido.cliente" class="cliente">
        <p><strong>Cliente:</strong> {{ carga.dados.value.pedido.cliente.nome }}</p>
        <p v-if="carga.dados.value.pedido.cliente.documento">{{ carga.dados.value.pedido.cliente.tipo === 'PF' ? 'CPF' : 'CNPJ' }} {{ documento(carga.dados.value.pedido.cliente.documento) }}</p>
        <p v-if="endereco">{{ endereco }}</p>
        <p v-if="carga.dados.value.pedido.cliente.celular || carga.dados.value.pedido.cliente.telefone">Tel. {{ carga.dados.value.pedido.cliente.celular || carga.dados.value.pedido.cliente.telefone }}</p>
      </section>

      <table class="itens">
        <thead>
          <tr><th>Produto</th><th class="d">Qtd.</th><th class="d">Unit.</th><th class="d">Total</th></tr>
        </thead>
        <tbody>
          <template v-for="item in carga.dados.value.pedido.itens" :key="item.id">
            <tr>
              <td>{{ item.nome }}<span class="sku">{{ item.sku }}</span></td>
              <td class="d">{{ qtd(item.quantidade, item.unidade) }}</td>
              <td class="d">{{ dinheiro(item.preco_unitario) }}</td>
              <td class="d">{{ dinheiro(item.total) }}</td>
            </tr>
            <tr v-if="item.desconto" class="desconto-item"><td colspan="4">Desconto no item: -{{ dinheiro(item.desconto) }}</td></tr>
          </template>
        </tbody>
      </table>

      <dl class="totais">
        <dt>Subtotal</dt><dd>{{ dinheiro(carga.dados.value.pedido.subtotal) }}</dd>
        <template v-if="carga.dados.value.pedido.desconto"><dt>Desconto</dt><dd>-{{ dinheiro(carga.dados.value.pedido.desconto) }}</dd></template>
        <dt class="total">TOTAL</dt><dd class="total">{{ dinheiro(carga.dados.value.pedido.total) }}</dd>
        <template v-for="p in carga.dados.value.pedido.pagamentos" :key="p.id">
          <dt>{{ p.forma_nome }}</dt><dd>{{ dinheiro(p.valor) }}</dd>
          <template v-if="p.troco"><dt>Recebido / troco</dt><dd>{{ dinheiro(p.valor_recebido) }} / {{ dinheiro(p.troco) }}</dd></template>
        </template>
      </dl>

      <p v-if="carga.dados.value.pedido.observacoes" class="obs">{{ carga.dados.value.pedido.observacoes }}</p>
      <p v-if="carga.dados.value.pedido.status === 'cancelado'" class="obs">Venda cancelada em {{ dataEHora(carga.dados.value.pedido.cancelado_em) }}.</p>
      <p v-if="carga.dados.value.loja.rodape_notinha" class="rodape">{{ carga.dados.value.loja.rodape_notinha }}</p>

      <p class="nao-fiscal">NÃO É DOCUMENTO FISCAL</p>
    </article>
  </Estado>
</template>

<style scoped>
/* Papel: preto no branco, sem cor da marca. Térmica imprime só preto e a A4 sai em impressora comum. */
.barra-impressao {
  display: flex;
  flex-wrap: wrap;
  gap: var(--espaco-2);
  padding: var(--espaco-3);
  background: var(--azul);
  border-bottom: 4px solid var(--amarelo);
}
.barra-impressao .botao:not(.primario) {
  background: var(--superficie);
}
.notinha {
  background: #fff;
  color: #000;
  margin: var(--espaco-3) auto;
  padding: var(--espaco-3);
  border: 1px solid var(--borda-leve);
}
.notinha p {
  margin: 0;
}
.f-80mm {
  width: 80mm;
  max-width: 100%;
  font-size: 12px;
  line-height: 1.3;
  padding: 3mm;
}
.f-a4 {
  width: 210mm;
  max-width: 100%;
  font-size: 13px;
  padding: 15mm;
}
.nao-fiscal {
  text-align: center;
  font-weight: 800;
  border: 2px solid #000;
  padding: 2px;
  margin: 0 0 8px !important;
}
.notinha > .nao-fiscal:last-child {
  margin: 10px 0 0 !important;
}
.loja {
  text-align: center;
  margin-bottom: 8px;
}
.loja h1 {
  font-size: 1.35em;
  margin: 0;
}
.titulo {
  font-size: 1.15em;
  text-align: center;
  border-top: 1px dashed #000;
  border-bottom: 1px dashed #000;
  padding: 4px 0;
  margin: 8px 0 4px;
}
.meta {
  text-align: center;
  font-size: 0.92em;
}
.cliente {
  margin: 8px 0;
  padding-bottom: 6px;
  border-bottom: 1px dashed #000;
}
.itens {
  width: 100%;
  border-collapse: collapse;
  margin: 6px 0;
  font-size: 1em;
}
.itens th,
.itens td {
  padding: 2px 0;
  border: none;
  color: #000;
  vertical-align: top;
}
.itens th {
  border-bottom: 1px solid #000;
  font-size: 0.9em;
}
.itens .d {
  text-align: right;
  padding-left: 6px;
  white-space: nowrap;
}
.sku {
  display: block;
  font-size: 0.85em;
}
.desconto-item td {
  font-size: 0.9em;
  padding-top: 0;
}
.totais {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 1px 8px;
  border-top: 1px dashed #000;
  padding-top: 4px;
  margin: 0;
}
.totais dd {
  margin: 0;
  text-align: right;
}
.totais .total {
  font-weight: 800;
  font-size: 1.25em;
}
.obs,
.rodape {
  margin-top: 8px !important;
  white-space: pre-line;
}
.rodape {
  text-align: center;
}
@media print {
  .barra-impressao {
    display: none;
  }
  .notinha {
    margin: 0;
    border: none;
    padding: 0;
    width: auto;
  }
}
</style>

<style>
@media print {
  body {
    background: #fff;
  }
}
</style>
