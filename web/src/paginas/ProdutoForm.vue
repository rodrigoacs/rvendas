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
const CAMPOS = ['nome', 'sku', 'ean', 'marca', 'categoria_id', 'unidade', 'ncm', 'preco', 'custo', 'descricao',
  'peso_kg', 'altura_cm', 'largura_cm', 'comprimento_cm', 'estoque_reserva_balcao', 'vender_online', 'ativo'];

const form = ref({ unidade: 'UN', vender_online: false, ativo: true });
const categorias = useCarga(() => api.get('/categorias'));
const carga = useCarga(async () => {
  const p = await api.get(`/produtos/${id}`);
  form.value = Object.fromEntries(CAMPOS.map((k) => [k, p[k] ?? '']));
  return p;
}, { imediato: !!id });

const erro = ref(null);
const salvando = ref(false);
async function salvar() {
  salvando.value = true;
  erro.value = null;
  try {
    const corpo = Object.fromEntries(Object.entries(form.value).map(([k, v]) => [k, v === '' ? null : v]));
    const p = id ? await api.patch(`/produtos/${id}`, corpo) : await api.post('/produtos', corpo);
    router.push({ name: 'produto', params: { id: p.id } });
  } catch (x) {
    erro.value = x;
  } finally {
    salvando.value = false;
  }
}

const novaCategoria = ref('');
const erroCategoria = ref('');
async function criarCategoria() {
  erroCategoria.value = '';
  try {
    const c = await api.post('/categorias', { nome: novaCategoria.value });
    await categorias.recarregar();
    form.value.categoria_id = c.id;
    novaCategoria.value = '';
  } catch (x) {
    erroCategoria.value = x.campos?.nome ?? x.message;
  }
}
</script>

<template>
  <h1>{{ id ? 'Editar produto' : 'Cadastrar produto' }}</h1>
  <Estado :carregando="carga.carregando.value" :erro="carga.erro.value" @tentar-de-novo="carga.recarregar">
    <form class="formulario" novalidate @submit.prevent="salvar">
      <p v-if="erro" class="aviso erro" role="alert">{{ erro.campos ? 'Confira os campos marcados.' : erro.message }}</p>

      <fieldset class="bloco">
        <legend>Identificação</legend>
        <Campo v-slot="c" rotulo="Nome" :erro="e(erro, 'nome')">
          <input :id="c.id" v-model="form.nome" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
        </Campo>
        <div class="grade">
          <Campo v-slot="c" rotulo="SKU" :erro="e(erro, 'sku')" dica="Código interno da loja.">
            <input :id="c.id" v-model="form.sku" autocapitalize="characters" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <Campo v-slot="c" rotulo="Código de barras (EAN)" :erro="e(erro, 'ean')">
            <input :id="c.id" v-model="form.ean" inputmode="numeric" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <Campo v-slot="c" rotulo="Unidade" :erro="e(erro, 'unidade')" dica="UN, KG, M, M2, SC...">
            <input :id="c.id" v-model="form.unidade" autocapitalize="characters" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
        </div>
        <div class="grade">
          <Campo v-slot="c" rotulo="Marca"><input :id="c.id" v-model="form.marca" /></Campo>
          <Campo v-slot="c" rotulo="NCM" :erro="e(erro, 'ncm')"><input :id="c.id" v-model="form.ncm" inputmode="numeric" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
          <Campo v-slot="c" rotulo="Categoria" :erro="e(erro, 'categoria_id')">
            <select :id="c.id" v-model="form.categoria_id">
              <option value="">Sem categoria</option>
              <option v-for="cat in categorias.dados.value" :key="cat.id" :value="cat.id">{{ cat.nome }}</option>
            </select>
          </Campo>
        </div>
        <div class="nova-categoria">
          <div class="campo">
            <label for="nova-cat">Nova categoria</label>
            <input id="nova-cat" v-model="novaCategoria" @keydown.enter.prevent="novaCategoria.trim() && criarCategoria()" />
            <p v-if="erroCategoria" class="erro">{{ erroCategoria }}</p>
          </div>
          <button type="button" :disabled="!novaCategoria.trim()" @click="criarCategoria">Criar e usar</button>
        </div>
        <Campo v-slot="c" rotulo="Descrição"><textarea :id="c.id" v-model="form.descricao" /></Campo>
      </fieldset>

      <fieldset class="bloco">
        <legend>Preço e estoque</legend>
        <div class="grade">
          <Campo v-slot="c" rotulo="Preço de venda (R$)" :erro="e(erro, 'preco')" dica="Sem preço, o produto não entra na venda.">
            <input :id="c.id" v-model="form.preco" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <Campo v-slot="c" rotulo="Custo (R$)" :erro="e(erro, 'custo')" dica="Só o administrador vê. Usado na margem.">
            <input :id="c.id" v-model="form.custo" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
          <Campo v-slot="c" rotulo="Reserva do balcão" :erro="e(erro, 'estoque_reserva_balcao')" dica="Quantidade que nunca vai para a venda online.">
            <input :id="c.id" v-model="form.estoque_reserva_balcao" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
          </Campo>
        </div>
        <p class="suave">O saldo não muda aqui: use Entrada e saída ou o inventário.</p>
      </fieldset>

      <fieldset class="bloco">
        <legend>Envio (para vender online)</legend>
        <div class="grade">
          <Campo v-slot="c" rotulo="Peso (kg)" :erro="e(erro, 'peso_kg')"><input :id="c.id" v-model="form.peso_kg" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
          <Campo v-slot="c" rotulo="Altura (cm)" :erro="e(erro, 'altura_cm')"><input :id="c.id" v-model="form.altura_cm" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
          <Campo v-slot="c" rotulo="Largura (cm)" :erro="e(erro, 'largura_cm')"><input :id="c.id" v-model="form.largura_cm" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
          <Campo v-slot="c" rotulo="Comprimento (cm)" :erro="e(erro, 'comprimento_cm')"><input :id="c.id" v-model="form.comprimento_cm" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
        </div>
        <label class="marcar"><input v-model="form.vender_online" type="checkbox" /> Vender online (exige preço, peso e as três medidas)</label>
      </fieldset>

      <label v-if="id" class="marcar"><input v-model="form.ativo" type="checkbox" /> Produto ativo (inativo some da venda e da contagem)</label>
      <div class="acoes">
        <button type="submit" class="primario" :disabled="salvando">{{ salvando ? 'Salvando...' : 'Salvar produto' }}</button>
        <RouterLink :to="id ? { name: 'produto', params: { id } } : { name: 'produtos' }" class="botao">Voltar sem salvar</RouterLink>
      </div>
    </form>
  </Estado>
</template>

<style scoped>
.formulario {
  max-width: 56rem;
}
legend {
  font-weight: 700;
  padding: 0 var(--espaco-1);
}
.nova-categoria {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--espaco-2);
  align-items: flex-end;
}
.nova-categoria .campo {
  flex: 1 1 12rem;
}
.nova-categoria button {
  margin-bottom: var(--espaco-3);
}
.erro {
  color: var(--erro);
  font-size: 0.9rem;
  margin: var(--espaco-1) 0 0;
}
</style>
