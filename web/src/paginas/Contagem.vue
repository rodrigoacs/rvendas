<script setup>
// Contagem cega no celular: lê o código, digita a quantidade, Enter, próximo.
// O saldo do sistema não aparece aqui para não influenciar quem conta.
import { computed, nextTick, ref, watch } from 'vue';
import { api } from '../api/cliente.js';
import BuscaAutocompletar from '../componentes/BuscaAutocompletar.vue';
import Estado from '../componentes/Estado.vue';
import { dataEHora, quantidade as qtd } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const { ehAdmin } = useSessao();
const inventario = useCarga(async () => {
  const aberto = (await api.get('/inventarios?status=aberto')).itens[0];
  return aberto ? api.get(`/inventarios/${aberto.id}`) : null;
});

const setor = ref(localStorage.getItem('rv_setor') ?? '');
watch(setor, (s) => localStorage.setItem('rv_setor', s));

const codigo = ref('');
const produto = ref(null);
const quantidade = ref('');
const mensagem = ref(null);
const ocupado = ref(false);
const campoCodigo = ref(null);
const campoQuantidade = ref(null);

const recentes = computed(() => inventario.dados.value?.itens.slice(0, 10) ?? []);
const jaContado = computed(() => inventario.dados.value?.itens.find((i) => i.produto_id === produto.value?.id));

async function focar(campo) {
  await nextTick();
  campo.value?.focus();
  campo.value?.select();
}

function mostrar(p) {
  produto.value = p;
  quantidade.value = '';
  mensagem.value = null;
  focar(campoQuantidade);
}

async function buscarCodigo() {
  const c = codigo.value.trim();
  if (!c) return;
  ocupado.value = true;
  try {
    mostrar(await api.get(`/produtos/codigo/${encodeURIComponent(c)}`));
  } catch (e) {
    produto.value = null;
    mensagem.value = { tipo: 'erro', texto: e.status === 404 ? `Código ${c} não encontrado. Confira ou busque pelo nome.` : e.message };
    focar(campoCodigo);
  } finally {
    ocupado.value = false;
  }
}

async function salvar() {
  if (!produto.value || quantidade.value === '') return;
  ocupado.value = true;
  try {
    await api.put(`/inventarios/${inventario.dados.value.id}/itens/${produto.value.id}`, {
      quantidade: quantidade.value,
      setor: setor.value || null,
    });
    mensagem.value = { tipo: 'ok', texto: `${produto.value.nome}: ${qtd(Number(String(quantidade.value).replace(',', '.')), produto.value.unidade)} contado.` };
    produto.value = null;
    codigo.value = '';
    await inventario.recarregar();
    focar(campoCodigo);
  } catch (e) {
    mensagem.value = { tipo: 'erro', texto: e.campos?.quantidade ? `Quantidade: ${e.campos.quantidade}` : e.message };
    focar(campoQuantidade);
  } finally {
    ocupado.value = false;
  }
}

function cancelarProduto() {
  produto.value = null;
  codigo.value = '';
  focar(campoCodigo);
}

async function abrirInventario() {
  await api.post('/inventarios', { descricao: `Contagem de ${new Date().toLocaleDateString('pt-BR')}` });
  await inventario.recarregar();
  focar(campoCodigo);
}

watch(() => inventario.dados.value, (inv) => inv && !produto.value && focar(campoCodigo), { once: true });
</script>

<template>
  <h1 class="visualmente-oculto">Contagem</h1>
  <Estado :carregando="inventario.carregando.value && !inventario.dados.value" :erro="inventario.erro.value" @tentar-de-novo="inventario.recarregar">
    <div v-if="!inventario.dados.value" class="bloco">
      <h2>Nenhum inventário aberto</h2>
      <p>A contagem entra num inventário. Abra um para começar; as diferenças só mexem no estoque quando o admin fechar.</p>
      <button v-if="ehAdmin" type="button" class="primario" @click="abrirInventario">Abrir inventário agora</button>
      <p v-else class="suave">Peça ao administrador para abrir o inventário.</p>
    </div>

    <template v-else>
      <div class="setor">
        <label for="setor">Setor</label>
        <input id="setor" v-model="setor" placeholder="Ex.: Corredor 3, Pátio" autocomplete="off" />
      </div>

      <div v-if="mensagem" class="aviso" :class="mensagem.tipo" role="status" aria-live="polite">{{ mensagem.texto }}</div>

      <form v-if="!produto" class="bloco" @submit.prevent="buscarCodigo">
        <label for="codigo">Código de barras ou SKU</label>
        <div class="linha-codigo">
          <input
            id="codigo"
            ref="campoCodigo"
            v-model="codigo"
            class="grande"
            inputmode="text"
            autocomplete="off"
            autocapitalize="characters"
            enterkeyhint="search"
          />
          <button type="submit" class="primario" :disabled="ocupado">Buscar</button>
        </div>
        <BuscaAutocompletar rotulo="Sem código? Busque pelo nome" caminho="/produtos" @selecionar="mostrar">
          <template #default="{ item }">{{ item.nome }} <span class="suave">{{ item.sku }}</span></template>
        </BuscaAutocompletar>
      </form>

      <form v-else class="bloco" @submit.prevent="salvar">
        <p class="produto">{{ produto.nome }}</p>
        <p class="suave">SKU {{ produto.sku }}<template v-if="produto.ean"> · EAN {{ produto.ean }}</template></p>
        <p v-if="jaContado" class="aviso atencao">Já contado: {{ qtd(jaContado.contado, produto.unidade) }}<template v-if="jaContado.setor"> em {{ jaContado.setor }}</template>. Salvar substitui a contagem anterior.</p>
        <label for="quantidade">Quantidade contada ({{ produto.unidade }})</label>
        <input id="quantidade" ref="campoQuantidade" v-model="quantidade" class="grande" inputmode="decimal" autocomplete="off" enterkeyhint="done" />
        <div class="acoes">
          <button type="button" @click="cancelarProduto">Outro produto</button>
          <button type="submit" class="primario" :disabled="ocupado || quantidade === ''">Salvar contagem</button>
        </div>
      </form>

      <section>
        <h2>Últimos contados <span class="suave">({{ inventario.dados.value.itens.length }} no inventário nº {{ inventario.dados.value.id }})</span></h2>
        <p v-if="!recentes.length" class="suave">Nada contado ainda neste inventário.</p>
        <ul v-else class="recentes">
          <li v-for="item in recentes" :key="item.produto_id">
            <span>{{ item.nome }}<br /><small class="suave">{{ item.setor || 'sem setor' }} · {{ dataEHora(item.contado_em) }}</small></span>
            <strong class="numero">{{ qtd(item.contado, item.unidade) }}</strong>
          </li>
        </ul>
      </section>
    </template>
  </Estado>
</template>

<style scoped>
/* O setor fica preso no alto: quem conta muda de corredor e precisa ver onde está lançando. */
.setor {
  position: sticky;
  top: calc(3.25rem + 3px);
  z-index: 4;
  display: flex;
  align-items: center;
  gap: var(--espaco-2);
  background: var(--fundo);
  padding: var(--espaco-2) 0;
  margin-bottom: var(--espaco-2);
}
.setor label {
  margin: 0;
}
.grande {
  font-size: 1.5rem;
  min-height: 56px;
  font-variant-numeric: tabular-nums;
}
.linha-codigo {
  display: flex;
  gap: var(--espaco-2);
  margin-bottom: var(--espaco-3);
}
.linha-codigo button {
  min-height: 56px;
}
.produto {
  font-size: 1.25rem;
  font-weight: 700;
  margin: 0;
}
form .acoes {
  margin-top: var(--espaco-3);
}
.recentes {
  list-style: none;
  padding: 0;
  margin: 0;
  background: var(--superficie);
  border: 1px solid var(--borda-leve);
  border-radius: var(--raio);
}
.recentes li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--espaco-2);
  padding: var(--espaco-2) var(--espaco-3);
  border-bottom: 1px solid var(--borda-leve);
}
.recentes li:last-child {
  border-bottom: none;
}
</style>
