<script setup>
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '../api/cliente.js';
import Estado from '../componentes/Estado.vue';
import { dataEHora } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const route = useRoute();
const id = route.params.id;
const imp = useCarga(() => api.get(`/importacoes/${id}`));
const aplicando = ref(false);
const erro = ref('');

async function aplicar() {
  aplicando.value = true;
  erro.value = '';
  try {
    imp.dados.value = await api.post(`/importacoes/${id}/aplicar`, {});
  } catch (x) {
    erro.value = x.message;
  } finally {
    aplicando.value = false;
  }
}
const resumoDados = (d) => Object.entries(d ?? {}).filter(([, v]) => v !== null && typeof v !== 'object').map(([k, v]) => `${k}: ${v}`).join(' · ');
</script>

<template>
  <RouterLink :to="{ name: 'importacoes' }" class="voltar">Importações</RouterLink>
  <Estado :carregando="imp.carregando.value && !imp.dados.value" :erro="imp.erro.value" @tentar-de-novo="imp.recarregar">
    <template v-if="imp.dados.value">
      <div class="cabecalho-pagina">
        <h1>{{ imp.dados.value.arquivo_nome || `Importação ${id}` }} <span class="selo" :class="imp.dados.value.status">{{ imp.dados.value.status }}</span></h1>
        <button v-if="imp.dados.value.status === 'validada'" type="button" class="primario" :disabled="aplicando || !imp.dados.value.linhas_ok" @click="aplicar">
          {{ aplicando ? 'Aplicando...' : `Aplicar ${imp.dados.value.linhas_ok} linhas` }}
        </button>
      </div>
      <p v-if="erro" class="aviso erro" role="alert">{{ erro }}</p>
      <p v-if="imp.dados.value.status === 'aplicada'" class="aviso ok" role="status">Aplicada em {{ dataEHora(imp.dados.value.aplicado_em) }}.</p>
      <p v-else-if="imp.dados.value.linhas_erro" class="aviso atencao">
        As {{ imp.dados.value.linhas_erro }} linhas com erro ficam de fora. Para incluí-las, corrija a planilha e envie de novo.
      </p>

      <section class="bloco numero">
        <p>
          Tipo <strong>{{ imp.dados.value.origem }}</strong> · {{ imp.dados.value.total_linhas }} linhas:
          <strong>{{ imp.dados.value.linhas_ok }}</strong> ok, <strong :class="{ 'valor-negativo': imp.dados.value.linhas_erro }">{{ imp.dados.value.linhas_erro }}</strong> com erro,
          {{ imp.dados.value.linhas_ignoradas }} vazias.
        </p>
        <p class="suave">Arquivo lido como {{ imp.dados.value.codificacao }}, separado por "{{ imp.dados.value.separador }}".</p>
      </section>

      <section class="grade colunas">
        <div class="bloco">
          <h2>Colunas reconhecidas</h2>
          <ul>
            <li v-for="(campo, cabecalho) in imp.dados.value.colunas.reconhecidas" :key="cabecalho">"{{ cabecalho }}" vira <strong>{{ campo }}</strong></li>
          </ul>
        </div>
        <div class="bloco">
          <h2>Colunas ignoradas</h2>
          <p v-if="!imp.dados.value.colunas.ignoradas.length" class="suave">Nenhuma.</p>
          <ul v-else><li v-for="c in imp.dados.value.colunas.ignoradas" :key="c">"{{ c }}"</li></ul>
        </div>
      </section>

      <section v-if="imp.dados.value.erros.length">
        <h2>Linhas com erro</h2>
        <div class="tabela-rolavel">
          <table>
            <thead><tr><th>Linha</th><th>Problema</th></tr></thead>
            <tbody>
              <tr v-for="l in imp.dados.value.erros" :key="l.numero">
                <td class="numero">{{ l.numero }}</td>
                <td><span v-for="(msg, campo) in l.erros" :key="campo" class="erro-campo"><strong>{{ campo }}</strong>: {{ msg }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="imp.dados.value.amostra.length">
        <h2>Amostra do que vai entrar</h2>
        <div class="tabela-rolavel">
          <table>
            <thead><tr><th>Linha</th><th>Dados lidos</th></tr></thead>
            <tbody>
              <tr v-for="l in imp.dados.value.amostra" :key="l.numero">
                <td class="numero">{{ l.numero }}</td>
                <td>{{ resumoDados(l.dados) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </Estado>
</template>

<style scoped>
.colunas ul {
  margin: 0;
  padding-left: var(--espaco-4);
}
.erro-campo {
  display: block;
}
</style>
