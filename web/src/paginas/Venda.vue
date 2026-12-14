<script setup>
// Venda no balcão. Toda mudança vai para a API, que recalcula e devolve o pedido inteiro:
// a tela nunca calcula total por conta própria, só o troco e o quanto falta pagar.
import { computed, nextTick, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import BuscaAutocompletar from '../componentes/BuscaAutocompletar.vue';
import Campo from '../componentes/Campo.vue';
import Dialogo from '../componentes/Dialogo.vue';
import Estado from '../componentes/Estado.vue';
import { dinheiro, documento, erroDoCampo, lerNumero, quantidade as qtd } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const route = useRoute();
const router = useRouter();
const { ehAdmin } = useSessao();
const id = route.params.id;

const pedido = useCarga(() => api.get(`/pedidos/${id}`));
const formas = useCarga(async () => (await api.get('/formas-pagamento')).filter((f) => f.ativo));

const aviso = ref(null);
const codigo = ref('');
const quantidadeNova = ref('1');
const campoCodigo = ref(null);

async function executar(fn, { erroEm } = {}) {
  aviso.value = null;
  try {
    pedido.dados.value = await fn();
    return true;
  } catch (e) {
    aviso.value = { tipo: 'erro', texto: e.campos ? Object.values(e.campos).join(' ') : e.message, erro: e, erroEm };
    return false;
  }
}

async function adicionar(produtoId) {
  const ok = await executar(() => api.post(`/pedidos/${id}/itens`, { produto_id: produtoId, quantidade: quantidadeNova.value || 1 }));
  if (ok) {
    codigo.value = '';
    quantidadeNova.value = '1';
  }
  await nextTick();
  campoCodigo.value?.focus();
}

async function adicionarPorCodigo() {
  const c = codigo.value.trim();
  if (!c) return;
  try {
    const produto = await api.get(`/produtos/codigo/${encodeURIComponent(c)}`);
    await adicionar(produto.id);
  } catch (e) {
    aviso.value = { tipo: 'erro', texto: e.status === 404 ? `Código ${c} não encontrado. Busque pelo nome.` : e.message };
    campoCodigo.value?.select();
  }
}

const alterarItem = (item, campo, valor) => executar(() => api.patch(`/pedidos/${id}/itens/${item.id}`, { [campo]: valor }));
const removerItem = (item) => executar(() => api.delete(`/pedidos/${id}/itens/${item.id}`));
const alterarPedido = (corpo) => executar(() => api.patch(`/pedidos/${id}`, corpo));

// ---------- Cliente ----------
const cadastroAberto = ref(false);
const novoCliente = ref({ tipo: 'PF', nome: '', documento: '', celular: '' });
const erroCliente = ref(null);

async function cadastrarCliente() {
  erroCliente.value = null;
  try {
    const cliente = await api.post('/clientes', novoCliente.value);
    await alterarPedido({ cliente_id: cliente.id });
    cadastroAberto.value = false;
    novoCliente.value = { tipo: 'PF', nome: '', documento: '', celular: '' };
  } catch (e) {
    erroCliente.value = e;
  }
}

// ---------- Pagamento ----------
const pagamentos = ref([]);
const total = computed(() => pedido.dados.value?.total ?? 0);
const pago = computed(() => pagamentos.value.reduce((t, p) => t + Math.round((lerNumero(p.valor) || 0) * 100), 0) / 100);
const falta = computed(() => Math.round((total.value - pago.value) * 100) / 100);
const troco = (p) => {
  const r = lerNumero(p.valor_recebido) - lerNumero(p.valor);
  return Number.isFinite(r) && r > 0 ? r : 0;
};

function adicionarPagamento() {
  pagamentos.value.push({ forma: 'dinheiro', valor: falta.value > 0 ? falta.value.toFixed(2).replace('.', ',') : '', valor_recebido: '' });
}

const forcarAberto = ref(false);
const motivoForcar = ref('');
const finalizando = ref(false);

async function finalizar({ forcar = false } = {}) {
  finalizando.value = true;
  const corpo = {
    pagamentos: pagamentos.value.map((p) => ({ forma: p.forma, valor: p.valor, ...(p.forma === 'dinheiro' && p.valor_recebido ? { valor_recebido: p.valor_recebido } : {}) })),
    ...(forcar && { forcar: true, motivo: motivoForcar.value }),
  };
  const ok = await executar(() => api.post(`/pedidos/${id}/finalizar`, corpo), { erroEm: 'finalizar' });
  finalizando.value = false;
  if (ok) router.push({ name: 'pedido', params: { id }, query: { finalizado: 1 } });
  else forcarAberto.value = false;
}

const semSaldo = computed(() => aviso.value?.erroEm === 'finalizar' && aviso.value.erro?.status === 409);

const cancelarAberto = ref(false);
async function cancelar() {
  if (await executar(() => api.post(`/pedidos/${id}/cancelar`, {}))) router.push({ name: 'venda' });
}
</script>

<template>
  <RouterLink :to="{ name: 'venda' }" class="voltar">Vendas em aberto</RouterLink>
  <Estado :carregando="pedido.carregando.value && !pedido.dados.value" :erro="!pedido.dados.value ? pedido.erro.value : null" @tentar-de-novo="pedido.recarregar">
    <template v-if="pedido.dados.value">
      <div class="cabecalho-pagina">
        <h1>Venda nº {{ pedido.dados.value.numero }}</h1>
        <div v-if="pedido.dados.value.status === 'aberto'" class="acoes">
          <button type="button" class="perigo" @click="cancelarAberto = true">Cancelar venda</button>
          <RouterLink :to="{ name: 'notinha', params: { id } }" class="botao" target="_blank">Imprimir orçamento</RouterLink>
        </div>
      </div>

      <div v-if="pedido.dados.value.status !== 'aberto'" class="aviso atencao">
        Esta venda está {{ pedido.dados.value.status }} e não pode mais mudar.
        <RouterLink :to="{ name: 'pedido', params: { id } }">Ver a venda</RouterLink>
      </div>

      <template v-else>
        <div v-if="aviso" class="aviso" :class="aviso.tipo" role="alert">{{ aviso.texto }}</div>

        <div class="colunas">
          <div>
            <!-- Itens -->
            <form class="bloco" @submit.prevent="adicionarPorCodigo">
              <h2>Adicionar produto</h2>
              <div class="linha-item">
                <div class="campo codigo">
                  <label for="codigo">Código de barras ou SKU</label>
                  <input id="codigo" ref="campoCodigo" v-model="codigo" autofocus autocomplete="off" autocapitalize="characters" enterkeyhint="send" />
                </div>
                <div class="campo qtd">
                  <label for="qtd-nova">Qtd.</label>
                  <input id="qtd-nova" v-model="quantidadeNova" inputmode="decimal" autocomplete="off" />
                </div>
                <button type="submit" class="botao-adicionar">Adicionar</button>
              </div>
              <BuscaAutocompletar rotulo="Ou busque pelo nome" caminho="/produtos" @selecionar="(p) => adicionar(p.id)">
                <template #default="{ item }">
                  {{ item.nome }}
                  <span class="suave"> · {{ dinheiro(item.preco) }} · saldo {{ qtd(item.saldo, item.unidade) }}</span>
                </template>
              </BuscaAutocompletar>
            </form>

            <div class="tabela-rolavel">
              <table>
                <thead>
                  <tr><th>Produto</th><th>Qtd.</th><th class="direita so-largo">Preço</th><th>Desconto</th><th class="direita">Total</th><th><span class="visualmente-oculto">Remover</span></th></tr>
                </thead>
                <tbody>
                  <tr v-if="!pedido.dados.value.itens.length">
                    <td colspan="6" class="suave">Nenhum produto ainda. Leia o código de barras ou busque pelo nome.</td>
                  </tr>
                  <tr v-for="item in pedido.dados.value.itens" :key="item.id">
                    <td>{{ item.nome }}<br /><small class="suave">{{ item.sku }}</small></td>
                    <td>
                      <input class="curto" :value="item.quantidade" inputmode="decimal" :aria-label="`Quantidade de ${item.nome} (${item.unidade})`" @change="alterarItem(item, 'quantidade', $event.target.value)" />
                    </td>
                    <td class="direita so-largo">{{ dinheiro(item.preco_unitario) }}</td>
                    <td>
                      <input class="curto" :value="item.desconto || ''" inputmode="decimal" placeholder="0,00" :aria-label="`Desconto em reais de ${item.nome}`" @change="alterarItem(item, 'desconto', $event.target.value || 0)" />
                    </td>
                    <td class="direita">{{ dinheiro(item.total) }}</td>
                    <td><button type="button" class="link" :aria-label="`Remover ${item.nome}`" @click="removerItem(item)">Remover</button></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="bloco observacoes">
              <Campo v-slot="c" rotulo="Observações (saem na notinha)">
                <textarea :id="c.id" :value="pedido.dados.value.observacoes ?? ''" @change="alterarPedido({ observacoes: $event.target.value })" />
              </Campo>
            </div>
          </div>

          <div>
            <!-- Cliente -->
            <section class="bloco">
              <h2>Cliente</h2>
              <template v-if="pedido.dados.value.cliente">
                <p>
                  <strong>{{ pedido.dados.value.cliente.nome }}</strong><br />
                  <span class="suave">{{ documento(pedido.dados.value.cliente.documento) || 'sem documento' }}</span>
                </p>
                <button type="button" class="link" @click="alterarPedido({ cliente_id: null })">Trocar para consumidor final</button>
              </template>
              <template v-else>
                <p class="suave">Consumidor final. Escolha um cliente se a venda precisar de nome na notinha.</p>
                <BuscaAutocompletar rotulo="Buscar cliente" caminho="/clientes" placeholder="Nome, CPF/CNPJ ou telefone" @selecionar="(c) => alterarPedido({ cliente_id: c.id })">
                  <template #default="{ item }">{{ item.nome }} <span class="suave">{{ documento(item.documento) }}</span></template>
                </BuscaAutocompletar>
                <button type="button" class="link" @click="cadastroAberto = true">Cliente novo? Cadastrar</button>
              </template>
            </section>

            <!-- Totais e pagamento -->
            <section class="bloco">
              <h2>Pagamento</h2>
              <dl class="valores totais">
                <dt>Subtotal</dt><dd>{{ dinheiro(pedido.dados.value.subtotal) }}</dd>
                <dt><label for="desconto-pedido">Desconto na venda</label></dt>
                <dd><input id="desconto-pedido" class="curto" :value="pedido.dados.value.desconto || ''" inputmode="decimal" placeholder="0,00" @change="alterarPedido({ desconto: $event.target.value || 0 })" /></dd>
                <dt class="total">Total</dt><dd class="total grande">{{ dinheiro(total) }}</dd>
              </dl>

              <fieldset v-for="(p, i) in pagamentos" :key="i" class="pagamento">
                <legend class="visualmente-oculto">Pagamento {{ i + 1 }}</legend>
                <div class="grade">
                  <Campo v-slot="c" rotulo="Forma">
                    <select :id="c.id" v-model="p.forma">
                      <option v-for="f in formas.dados.value" :key="f.codigo" :value="f.codigo">{{ f.nome }}</option>
                    </select>
                  </Campo>
                  <Campo v-slot="c" rotulo="Valor">
                    <input :id="c.id" v-model="p.valor" inputmode="decimal" />
                  </Campo>
                  <Campo v-if="p.forma === 'dinheiro'" v-slot="c" rotulo="Recebido" :dica="troco(p) ? `Troco: ${dinheiro(troco(p))}` : undefined">
                    <input :id="c.id" v-model="p.valor_recebido" inputmode="decimal" :aria-describedby="c.descrito" />
                  </Campo>
                </div>
                <button type="button" class="link" @click="pagamentos.splice(i, 1)">Tirar este pagamento</button>
              </fieldset>

              <p v-if="pagamentos.length" class="numero" :class="{ 'valor-negativo': falta < 0 }" aria-live="polite">
                {{ falta > 0 ? `Falta pagar ${dinheiro(falta)}` : falta < 0 ? `Pagamentos passam do total em ${dinheiro(-falta)}` : 'Pagamento completo' }}
              </p>
              <button type="button" class="largo" :disabled="!pedido.dados.value.itens.length" @click="adicionarPagamento">
                {{ pagamentos.length ? 'Adicionar outra forma de pagamento' : 'Lançar pagamento' }}
              </button>
              <button
                type="button"
                class="primario largo finalizar"
                :disabled="finalizando || !pedido.dados.value.itens.length || falta !== 0 || !pagamentos.length"
                @click="finalizar()"
              >
                {{ finalizando ? 'Finalizando...' : 'Finalizar venda' }}
              </button>
              <button v-if="semSaldo && ehAdmin" type="button" class="perigo largo forcar" @click="forcarAberto = true">Vender mesmo sem saldo</button>

            </section>
          </div>
        </div>
      </template>

      <Dialogo :aberto="cadastroAberto" titulo="Cadastrar cliente" @fechar="cadastroAberto = false">
        <form @submit.prevent="cadastrarCliente">
          <p v-if="erroCliente && !erroCliente.campos" class="aviso erro" role="alert">{{ erroCliente.message }}</p>
          <Campo v-slot="c" rotulo="Tipo">
            <select :id="c.id" v-model="novoCliente.tipo">
              <option value="PF">Pessoa física</option>
              <option value="PJ">Pessoa jurídica</option>
            </select>
          </Campo>
          <Campo v-slot="c" rotulo="Nome" :erro="erroDoCampo(erroCliente, 'nome')">
            <input :id="c.id" v-model="novoCliente.nome" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <Campo v-slot="c" :rotulo="novoCliente.tipo === 'PF' ? 'CPF (opcional)' : 'CNPJ'" :erro="erroDoCampo(erroCliente, 'documento')">
            <input :id="c.id" v-model="novoCliente.documento" inputmode="text" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <Campo v-slot="c" rotulo="Celular (opcional)" :erro="erroDoCampo(erroCliente, 'celular')">
            <input :id="c.id" v-model="novoCliente.celular" type="tel" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <div class="rodape-dialogo">
            <button type="button" @click="cadastroAberto = false">Cancelar</button>
            <button type="submit" class="primario">Cadastrar e usar na venda</button>
          </div>
        </form>
      </Dialogo>

      <Dialogo :aberto="forcarAberto" titulo="Vender sem saldo" @fechar="forcarAberto = false">
        <form @submit.prevent="finalizar({ forcar: true })">
          <p>O estoque desses itens vai ficar negativo. Diga o motivo, ele fica registrado na movimentação.</p>
          <Campo v-slot="c" rotulo="Motivo">
            <input :id="c.id" v-model="motivoForcar" required />
          </Campo>
          <div class="rodape-dialogo">
            <button type="button" @click="forcarAberto = false">Voltar</button>
            <button type="submit" class="perigo" :disabled="!motivoForcar.trim()">Finalizar sem saldo</button>
          </div>
        </form>
      </Dialogo>

      <Dialogo :aberto="cancelarAberto" titulo="Cancelar esta venda?" @fechar="cancelarAberto = false">
        <p>A venda nº {{ pedido.dados.value.numero }} ainda não foi finalizada, então o estoque não muda.</p>
        <div class="rodape-dialogo">
          <button type="button" @click="cancelarAberto = false">Voltar</button>
          <button type="button" class="perigo" @click="cancelar">Cancelar a venda</button>
        </div>
      </Dialogo>
    </template>
  </Estado>
</template>

<style scoped>
.colunas {
  display: grid;
  gap: var(--espaco-3);
}
@media (min-width: 1100px) {
  .colunas {
    grid-template-columns: minmax(0, 1fr) 24rem;
    align-items: start;
  }
}
.linha-item {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--espaco-2);
  align-items: flex-end;
}
.linha-item .codigo {
  flex: 1 1 12rem;
}
.linha-item .qtd {
  flex: 0 0 5.5rem;
}
.botao-adicionar {
  margin-bottom: var(--espaco-3);
}
/* Balcão: o campo do leitor de código e o total ficam grandes de propósito. */
#codigo {
  font-size: 1.25rem;
  min-height: 48px;
}
.curto {
  width: 6.5rem;
  text-align: right;
}
.totais {
  margin-bottom: var(--espaco-3);
}
.totais .grande {
  font-size: 1.5rem;
}
.totais dt label {
  font-weight: 400;
  margin: 0;
}
.pagamento {
  border: 1px solid var(--borda-leve);
  border-radius: var(--raio);
  padding: var(--espaco-2) var(--espaco-3) 0;
  margin: 0 0 var(--espaco-2);
}
.largo {
  width: 100%;
}
.observacoes .campo {
  margin: 0;
}
.finalizar {
  margin-top: var(--espaco-2);
  min-height: 48px;
  font-size: 1.1rem;
}
.forcar {
  margin-top: var(--espaco-2);
}
</style>
