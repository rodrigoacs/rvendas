<script setup>
import { ref } from 'vue';
import { api } from '../api/cliente.js';
import Campo from '../componentes/Campo.vue';
import Estado from '../componentes/Estado.vue';
import { erroDoCampo as e } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const CAMPOS = ['nome_fantasia', 'razao_social', 'cnpj', 'endereco', 'telefone', 'whatsapp', 'rodape_notinha', 'formato_notinha'];
const form = ref({});
const loja = useCarga(async () => {
  const l = await api.get('/loja');
  form.value = Object.fromEntries(CAMPOS.map((k) => [k, l[k] ?? '']));
  return l;
});
const erro = ref(null);
const ok = ref(false);
async function salvar() {
  erro.value = null;
  ok.value = false;
  try {
    await api.patch('/loja', Object.fromEntries(Object.entries(form.value).map(([k, v]) => [k, v === '' ? null : v])));
    ok.value = true;
  } catch (x) {
    erro.value = x;
  }
}

const formas = useCarga(() => api.get('/formas-pagamento'));
const erroForma = ref({});
const salvaForma = ref('');
async function salvarForma(f) {
  erroForma.value = {};
  salvaForma.value = '';
  try {
    await api.patch(`/formas-pagamento/${f.codigo}`, { nome: f.nome, taxa_percentual: f.taxa_percentual, ativo: f.ativo });
    salvaForma.value = f.codigo;
  } catch (x) {
    erroForma.value = { [f.codigo]: x.campos ? Object.values(x.campos).join(' ') : x.message };
  }
}
</script>

<template>
  <h1>Loja e pagamentos</h1>
  <Estado :carregando="loja.carregando.value" :erro="loja.erro.value" @tentar-de-novo="loja.recarregar">
    <form class="bloco formulario" novalidate @submit.prevent="salvar">
      <h2>Dados que saem na notinha</h2>
      <p v-if="ok" class="aviso ok" role="status">Dados da loja salvos.</p>
      <p v-if="erro && !erro.campos" class="aviso erro" role="alert">{{ erro.message }}</p>
      <div class="grade">
        <Campo v-slot="c" rotulo="Nome fantasia" :erro="e(erro, 'nome_fantasia')"><input :id="c.id" v-model="form.nome_fantasia" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
        <Campo v-slot="c" rotulo="Razão social" :erro="e(erro, 'razao_social')"><input :id="c.id" v-model="form.razao_social" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
        <Campo v-slot="c" rotulo="CNPJ" :erro="e(erro, 'cnpj')"><input :id="c.id" v-model="form.cnpj" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
      </div>
      <Campo v-slot="c" rotulo="Endereço" :erro="e(erro, 'endereco')"><input :id="c.id" v-model="form.endereco" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
      <div class="grade">
        <Campo v-slot="c" rotulo="Telefone" :erro="e(erro, 'telefone')"><input :id="c.id" v-model="form.telefone" type="tel" /></Campo>
        <Campo v-slot="c" rotulo="WhatsApp" :erro="e(erro, 'whatsapp')"><input :id="c.id" v-model="form.whatsapp" type="tel" /></Campo>
        <Campo v-slot="c" rotulo="Formato padrão da notinha">
          <select :id="c.id" v-model="form.formato_notinha"><option value="80mm">Impressora térmica 80mm</option><option value="a4">Folha A4</option></select>
        </Campo>
      </div>
      <Campo v-slot="c" rotulo="Rodapé da notinha" dica="Ex.: troca em até 7 dias com a notinha." :erro="e(erro, 'rodape_notinha')">
        <textarea :id="c.id" v-model="form.rodape_notinha" :aria-describedby="c.descrito" />
      </Campo>
      <div class="barra-acoes">
        <button type="submit" class="primario">Salvar dados da loja</button>
      </div>
    </form>
  </Estado>

  <h2>Formas de pagamento</h2>
  <p class="suave">A taxa entra no cálculo da margem. Forma inativa some da tela de venda.</p>
  <Estado :carregando="formas.carregando.value" :erro="formas.erro.value" @tentar-de-novo="formas.recarregar">
    <div class="tabela-rolavel">
      <table>
        <thead><tr><th>Nome</th><th>Taxa (%)</th><th>Ativa</th><th><span class="visualmente-oculto">Salvar</span></th></tr></thead>
        <tbody>
          <tr v-for="f in formas.dados.value" :key="f.codigo">
            <td><input v-model="f.nome" :aria-label="`Nome da forma ${f.codigo}`" /></td>
            <td><input v-model="f.taxa_percentual" class="curto" inputmode="decimal" :aria-label="`Taxa de ${f.nome}`" /></td>
            <td><input v-model="f.ativo" type="checkbox" :aria-label="`${f.nome} ativa`" /></td>
            <td>
              <button type="button" @click="salvarForma(f)">Salvar</button>
              <span v-if="salvaForma === f.codigo" class="ok" role="status"> Salvo.</span>
              <span v-if="erroForma[f.codigo]" class="valor-negativo" role="alert"> {{ erroForma[f.codigo] }}</span>
            </td>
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
.curto {
  width: 6rem;
  text-align: right;
}
.ok {
  color: var(--ok);
}
</style>
