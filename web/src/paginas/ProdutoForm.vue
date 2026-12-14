<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '../api/cliente.js';
import Campo from '../componentes/Campo.vue';
import Dialogo from '../componentes/Dialogo.vue';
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

const criandoCategoria = ref(false);
const novaCategoria = ref('');
const erroCategoria = ref('');
async function criarCategoria() {
  erroCategoria.value = '';
  try {
    const c = await api.post('/categorias', { nome: novaCategoria.value });
    await categorias.recarregar();
    form.value.categoria_id = c.id;
    novaCategoria.value = '';
    criandoCategoria.value = false;
  } catch (x) {
    erroCategoria.value = x.campos?.nome ?? x.message;
  }
}
</script>

<template>
  <RouterLink :to="id ? { name: 'produto', params: { id } } : { name: 'produtos' }" class="voltar">{{ id ? 'Voltar ao produto' : 'Produtos' }}</RouterLink>
  <h1>{{ id ? `Editar ${carga.dados.value?.nome ?? 'produto'}` : 'Cadastrar produto' }}</h1>
  <Estado :carregando="carga.carregando.value" :erro="carga.erro.value" @tentar-de-novo="carga.recarregar">
    <form class="bloco formulario" novalidate @submit.prevent="salvar">
      <p v-if="erro" class="aviso erro" role="alert">{{ erro.campos ? 'Confira os campos marcados.' : erro.message }}</p>

      <fieldset class="secao">
        <legend>Identificação</legend>
        <div>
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
            <Campo v-slot="c" rotulo="Categoria" :erro="e(erro, 'categoria_id')">
              <div class="com-botao">
                <select :id="c.id" v-model="form.categoria_id">
                  <option value="">Sem categoria</option>
                  <option v-for="cat in categorias.dados.value" :key="cat.id" :value="cat.id">{{ cat.nome }}</option>
                </select>
                <button type="button" @click="(erroCategoria = ''), (criandoCategoria = true)">Nova</button>
              </div>
            </Campo>
            <Campo v-slot="c" rotulo="Marca"><input :id="c.id" v-model="form.marca" /></Campo>
            <Campo v-slot="c" rotulo="NCM" :erro="e(erro, 'ncm')"><input :id="c.id" v-model="form.ncm" inputmode="numeric" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
          </div>
          <Campo v-slot="c" rotulo="Descrição"><textarea :id="c.id" v-model="form.descricao" /></Campo>
        </div>
      </fieldset>

      <fieldset class="secao">
        <legend>Preço e estoque</legend>
        <div>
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
        </div>
      </fieldset>

      <fieldset class="secao">
        <legend>Envio (venda online)</legend>
        <div>
          <label class="marcar"><input v-model="form.vender_online" type="checkbox" /> Vender online (exige preço, peso e as três medidas)</label>
          <div class="grade">
            <Campo v-slot="c" rotulo="Peso (kg)" :erro="e(erro, 'peso_kg')"><input :id="c.id" v-model="form.peso_kg" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
            <Campo v-slot="c" rotulo="Altura (cm)" :erro="e(erro, 'altura_cm')"><input :id="c.id" v-model="form.altura_cm" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
            <Campo v-slot="c" rotulo="Largura (cm)" :erro="e(erro, 'largura_cm')"><input :id="c.id" v-model="form.largura_cm" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
            <Campo v-slot="c" rotulo="Comprimento (cm)" :erro="e(erro, 'comprimento_cm')"><input :id="c.id" v-model="form.comprimento_cm" inputmode="decimal" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
          </div>
        </div>
      </fieldset>

      <fieldset v-if="id" class="secao">
        <legend>Situação</legend>
        <label class="marcar"><input v-model="form.ativo" type="checkbox" /> Produto ativo (inativo some da venda e da contagem)</label>
      </fieldset>

      <div class="barra-acoes">
        <RouterLink :to="id ? { name: 'produto', params: { id } } : { name: 'produtos' }" class="botao">Cancelar</RouterLink>
        <button type="submit" class="primario" :disabled="salvando">{{ salvando ? 'Salvando...' : 'Salvar produto' }}</button>
      </div>
    </form>
  </Estado>

  <Dialogo :aberto="criandoCategoria" titulo="Nova categoria" @fechar="criandoCategoria = false">
    <form novalidate @submit.prevent="novaCategoria.trim() && criarCategoria()">
      <Campo v-slot="c" rotulo="Nome da categoria" :erro="erroCategoria || undefined">
        <input :id="c.id" v-model="novaCategoria" autocomplete="off" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
      </Campo>
      <div class="rodape-dialogo">
        <button type="button" @click="criandoCategoria = false">Voltar</button>
        <button type="submit" class="primario" :disabled="!novaCategoria.trim()">Criar e usar</button>
      </div>
    </form>
  </Dialogo>
</template>

<style scoped>
.formulario {
  max-width: 64rem;
}
.com-botao {
  display: flex;
  gap: var(--espaco-2);
}
</style>
