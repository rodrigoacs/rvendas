<script setup>
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/cliente.js';
import Campo from '../componentes/Campo.vue';
import Dialogo from '../componentes/Dialogo.vue';
import Estado from '../componentes/Estado.vue';
import { cep, dataEHora, dinheiro, documento, erroDoCampo as e, telefone } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const route = useRoute();
const { ehAdmin } = useSessao();
const id = route.params.id;
const cliente = useCarga(() => api.get(`/clientes/${id}`));

const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
const CAMPOS_END = ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'referencia', 'principal'];
const endereco = ref(null); // em edição: { id?, ...campos }
const erroEnd = ref(null);

function editarEndereco(atual) {
  erroEnd.value = null;
  endereco.value = atual
    ? Object.fromEntries([['id', atual.id], ...CAMPOS_END.map((k) => [k, atual[k] ?? ''])])
    : { cidade: 'Congonhas', uf: 'MG', principal: !cliente.dados.value.enderecos.length };
}

async function salvarEndereco() {
  erroEnd.value = null;
  const { id: endId, ...campos } = endereco.value;
  const corpo = Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, v === '' ? null : v]));
  try {
    if (endId) await api.patch(`/clientes/${id}/enderecos/${endId}`, corpo);
    else await api.post(`/clientes/${id}/enderecos`, corpo);
    endereco.value = null;
    await cliente.recarregar();
  } catch (x) {
    erroEnd.value = x;
  }
}

const aviso = ref(null);
async function removerEndereco(end) {
  try {
    await api.delete(`/clientes/${id}/enderecos/${end.id}`);
    await cliente.recarregar();
  } catch (x) {
    aviso.value = x.message;
  }
}

const anonimizando = ref(false);
const confirmacao = ref('');
async function anonimizar() {
  try {
    await api.post(`/clientes/${id}/anonimizar`, {});
    anonimizando.value = false;
    await cliente.recarregar();
  } catch (x) {
    aviso.value = x.message;
  }
}
</script>

<template>
  <Estado :carregando="cliente.carregando.value && !cliente.dados.value" :erro="cliente.erro.value" @tentar-de-novo="cliente.recarregar">
    <template v-if="cliente.dados.value">
      <div class="cabecalho-pagina">
        <h1>{{ cliente.dados.value.nome }} <span v-if="!cliente.dados.value.ativo" class="selo cancelado">inativo</span></h1>
        <div v-if="!cliente.dados.value.anonimizado_em" class="acoes">
          <RouterLink :to="{ name: 'cliente-editar', params: { id } }" class="botao primario">Editar dados</RouterLink>
          <a v-if="ehAdmin" :href="`/api/clientes/${id}/exportar`" class="botao" download>Exportar dados (LGPD)</a>
          <button v-if="ehAdmin" type="button" class="perigo" @click="(confirmacao = ''), (anonimizando = true)">Anonimizar</button>
        </div>
      </div>
      <p v-if="aviso" class="aviso erro" role="alert">{{ aviso }}</p>
      <p v-if="cliente.dados.value.anonimizado_em" class="aviso atencao">
        Cliente anonimizado em {{ dataEHora(cliente.dados.value.anonimizado_em) }}. Os dados pessoais foram apagados; as vendas continuam no histórico.
      </p>

      <section class="bloco grade dados">
        <p><strong>{{ cliente.dados.value.tipo === 'PF' ? 'CPF' : 'CNPJ' }}</strong><br />{{ documento(cliente.dados.value.documento) || 'não informado' }}</p>
        <p v-if="cliente.dados.value.nome_fantasia"><strong>Nome fantasia</strong><br />{{ cliente.dados.value.nome_fantasia }}</p>
        <p v-if="cliente.dados.value.inscricao_estadual"><strong>Inscrição estadual</strong><br />{{ cliente.dados.value.inscricao_estadual }}</p>
        <p><strong>Celular</strong><br />{{ telefone(cliente.dados.value.celular) || 'não informado' }}</p>
        <p v-if="cliente.dados.value.telefone"><strong>Telefone</strong><br />{{ telefone(cliente.dados.value.telefone) }}</p>
        <p><strong>E-mail</strong><br />{{ cliente.dados.value.email || 'não informado' }}</p>
        <p><strong>Ofertas</strong><br />{{ cliente.dados.value.aceita_marketing ? `Autorizou em ${dataEHora(cliente.dados.value.aceita_marketing_em)}` : 'Não autorizou' }}</p>
        <p v-if="cliente.dados.value.observacoes" class="largo"><strong>Observações</strong><br />{{ cliente.dados.value.observacoes }}</p>
      </section>

      <section>
        <div class="cabecalho-pagina">
          <h2>Endereços</h2>
          <button v-if="!cliente.dados.value.anonimizado_em" type="button" @click="editarEndereco()">Adicionar endereço</button>
        </div>
        <p v-if="!cliente.dados.value.enderecos.length" class="suave">Nenhum endereço. Adicione um para sair na notinha de entrega.</p>
        <div v-for="end in cliente.dados.value.enderecos" :key="end.id" class="bloco endereco">
          <p>
            <span v-if="end.principal" class="selo aberto">principal</span>
            {{ end.logradouro }}<template v-if="end.numero">, {{ end.numero }}</template><template v-if="end.complemento"> ({{ end.complemento }})</template><br />
            {{ [end.bairro, `${end.cidade}/${end.uf}`, cep(end.cep)].filter(Boolean).join(' · ') }}
            <template v-if="end.referencia"><br /><span class="suave">Referência: {{ end.referencia }}</span></template>
          </p>
          <div class="acoes">
            <button type="button" class="link" @click="editarEndereco(end)">Editar</button>
            <button type="button" class="link" @click="removerEndereco(end)">Remover</button>
          </div>
        </div>
      </section>

      <section>
        <h2>Últimas compras</h2>
        <p v-if="!cliente.dados.value.ultimos_pedidos.length" class="suave">Este cliente ainda não comprou.</p>
        <div v-else class="tabela-rolavel">
          <table>
            <thead><tr><th>Nº</th><th>Data</th><th>Situação</th><th class="direita">Total</th></tr></thead>
            <tbody>
              <tr v-for="p in cliente.dados.value.ultimos_pedidos" :key="p.id">
                <td><RouterLink :to="{ name: 'pedido', params: { id: p.id } }">{{ p.numero }}</RouterLink></td>
                <td>{{ dataEHora(p.finalizado_em ?? p.criado_em) }}</td>
                <td><span class="selo" :class="p.status">{{ p.status }}</span></td>
                <td class="direita">{{ dinheiro(p.total) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <Dialogo :aberto="!!endereco" :titulo="endereco?.id ? 'Editar endereço' : 'Adicionar endereço'" @fechar="endereco = null">
        <form v-if="endereco" novalidate @submit.prevent="salvarEndereco">
          <p v-if="erroEnd && !erroEnd.campos" class="aviso erro" role="alert">{{ erroEnd.message }}</p>
          <Campo v-slot="c" rotulo="Rua / avenida" :erro="e(erroEnd, 'logradouro')">
            <input :id="c.id" v-model="endereco.logradouro" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <div class="grade">
            <Campo v-slot="c" rotulo="Número" :erro="e(erroEnd, 'numero')"><input :id="c.id" v-model="endereco.numero" /></Campo>
            <Campo v-slot="c" rotulo="Complemento"><input :id="c.id" v-model="endereco.complemento" /></Campo>
          </div>
          <div class="grade">
            <Campo v-slot="c" rotulo="Bairro"><input :id="c.id" v-model="endereco.bairro" /></Campo>
            <Campo v-slot="c" rotulo="CEP" :erro="e(erroEnd, 'cep')"><input :id="c.id" v-model="endereco.cep" inputmode="numeric" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
          </div>
          <div class="grade">
            <Campo v-slot="c" rotulo="Cidade" :erro="e(erroEnd, 'cidade')"><input :id="c.id" v-model="endereco.cidade" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
            <Campo v-slot="c" rotulo="UF" :erro="e(erroEnd, 'uf')">
              <select :id="c.id" v-model="endereco.uf"><option v-for="uf in UFS" :key="uf">{{ uf }}</option></select>
            </Campo>
          </div>
          <Campo v-slot="c" rotulo="Ponto de referência"><input :id="c.id" v-model="endereco.referencia" /></Campo>
          <label class="marcar"><input v-model="endereco.principal" type="checkbox" /> Endereço principal</label>
          <button type="submit" class="primario">Salvar endereço</button>
        </form>
      </Dialogo>

      <Dialogo :aberto="anonimizando" titulo="Anonimizar cliente" @fechar="anonimizando = false">
        <form @submit.prevent="anonimizar">
          <p>Apaga nome, documento, contatos e endereços de forma definitiva. As vendas continuam no histórico, sem os dados pessoais. Use quando o cliente pedir a exclusão (LGPD).</p>
          <Campo v-slot="c" :rotulo="`Para confirmar, digite o nome: ${cliente.dados.value.nome}`">
            <input :id="c.id" v-model="confirmacao" autocomplete="off" />
          </Campo>
          <button type="submit" class="perigo" :disabled="confirmacao.trim() !== cliente.dados.value.nome.trim()">Anonimizar para sempre</button>
        </form>
      </Dialogo>
    </template>
  </Estado>
</template>

<style scoped>
.dados p {
  margin: 0 0 var(--espaco-2);
}
.dados .largo {
  grid-column: 1 / -1;
}
.endereco {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--espaco-2);
}
.endereco p {
  margin: 0;
}
</style>
