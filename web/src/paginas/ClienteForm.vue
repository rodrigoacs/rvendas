<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import Campo from '../componentes/Campo.vue';
import Estado from '../componentes/Estado.vue';
import { erroDoCampo as e } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';

const route = useRoute();
const router = useRouter();
const id = route.params.id;
const CAMPOS = ['tipo', 'nome', 'nome_fantasia', 'documento', 'inscricao_estadual', 'email', 'telefone', 'celular', 'observacoes', 'aceita_marketing', 'ativo'];

const form = ref({ tipo: 'PF', aceita_marketing: false, ativo: true });
const carga = useCarga(async () => {
  const c = await api.get(`/clientes/${id}`);
  form.value = Object.fromEntries(CAMPOS.map((k) => [k, c[k] ?? (typeof form.value[k] === 'boolean' ? false : '')]));
  return c;
}, { imediato: !!id });
const erro = ref(null);
const salvando = ref(false);

async function salvar() {
  salvando.value = true;
  erro.value = null;
  try {
    const corpo = Object.fromEntries(Object.entries(form.value).map(([k, v]) => [k, v === '' ? null : v]));
    const c = id ? await api.patch(`/clientes/${id}`, corpo) : await api.post('/clientes', corpo);
    router.push({ name: 'cliente', params: { id: c.id } });
  } catch (x) {
    erro.value = x;
  } finally {
    salvando.value = false;
  }
}
</script>

<template>
  <h1>{{ id ? 'Editar cliente' : 'Cadastrar cliente' }}</h1>
  <Estado :carregando="carga.carregando.value" :erro="carga.erro.value" @tentar-de-novo="carga.recarregar">
    <form class="bloco formulario" novalidate @submit.prevent="salvar">
      <p v-if="erro && !erro.campos" class="aviso erro" role="alert">{{ erro.message }}</p>
      <p v-else-if="erro" class="aviso erro" role="alert">Confira os campos marcados.</p>
      <div class="grade">
        <Campo v-slot="c" rotulo="Tipo">
          <select :id="c.id" v-model="form.tipo"><option value="PF">Pessoa física</option><option value="PJ">Pessoa jurídica</option></select>
        </Campo>
        <Campo v-slot="c" :rotulo="form.tipo === 'PF' ? 'CPF' : 'CNPJ'" :erro="e(erro, 'documento')" :dica="form.tipo === 'PJ' ? 'Aceita o CNPJ com letras (novo formato).' : 'Opcional.'">
          <input :id="c.id" v-model="form.documento" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
        </Campo>
      </div>
      <Campo v-slot="c" :rotulo="form.tipo === 'PF' ? 'Nome' : 'Razão social'" :erro="e(erro, 'nome')">
        <input :id="c.id" v-model="form.nome" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
      </Campo>
      <div v-if="form.tipo === 'PJ'" class="grade">
        <Campo v-slot="c" rotulo="Nome fantasia" :erro="e(erro, 'nome_fantasia')">
          <input :id="c.id" v-model="form.nome_fantasia" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
        </Campo>
        <Campo v-slot="c" rotulo="Inscrição estadual" :erro="e(erro, 'inscricao_estadual')" dica="Números ou ISENTO.">
          <input :id="c.id" v-model="form.inscricao_estadual" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
        </Campo>
      </div>
      <div class="grade">
        <Campo v-slot="c" rotulo="Celular" :erro="e(erro, 'celular')">
          <input :id="c.id" v-model="form.celular" type="tel" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
        </Campo>
        <Campo v-slot="c" rotulo="Telefone fixo" :erro="e(erro, 'telefone')">
          <input :id="c.id" v-model="form.telefone" type="tel" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
        </Campo>
        <Campo v-slot="c" rotulo="E-mail" :erro="e(erro, 'email')">
          <input :id="c.id" v-model="form.email" type="email" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
        </Campo>
      </div>
      <Campo v-slot="c" rotulo="Observações" :erro="e(erro, 'observacoes')">
        <textarea :id="c.id" v-model="form.observacoes" />
      </Campo>
      <label class="marcar"><input v-model="form.aceita_marketing" type="checkbox" /> O cliente autorizou receber ofertas por WhatsApp ou e-mail</label>
      <label v-if="id" class="marcar"><input v-model="form.ativo" type="checkbox" /> Cliente ativo</label>
      <p class="suave">Endereços ficam na página do cliente, depois de salvar.</p>
      <div class="acoes">
        <button type="submit" class="primario" :disabled="salvando">{{ salvando ? 'Salvando...' : 'Salvar cliente' }}</button>
        <RouterLink :to="id ? { name: 'cliente', params: { id } } : { name: 'clientes' }" class="botao">Voltar sem salvar</RouterLink>
      </div>
    </form>
  </Estado>
</template>

<style scoped>
.formulario {
  max-width: 48rem;
}
</style>
