<script setup>
import { ref } from 'vue';
import { api } from '../api/cliente.js';
import Campo from '../componentes/Campo.vue';
import Dialogo from '../componentes/Dialogo.vue';
import Estado from '../componentes/Estado.vue';
import { dataEHora, erroDoCampo as e } from '../composables/formatar.js';
import { useCarga } from '../composables/useCarga.js';
import { useSessao } from '../composables/useSessao.js';

const { usuario: eu } = useSessao();
const lista = useCarga(() => api.get('/usuarios?por_pagina=200'));
const editando = ref(null); // { id?, nome, login, papel, ativo, senha }
const erro = ref(null);

function editar(u) {
  erro.value = null;
  editando.value = u ? { id: u.id, nome: u.nome, login: u.login, papel: u.papel, ativo: u.ativo, senha: '' } : { nome: '', login: '', papel: 'operador', senha: '' };
}

async function salvar() {
  erro.value = null;
  const { id, senha, ...dados } = editando.value;
  try {
    if (id) await api.patch(`/usuarios/${id}`, { ...dados, ...(senha && { senha }) });
    else await api.post('/usuarios', { ...dados, senha });
    editando.value = null;
    lista.recarregar();
  } catch (x) {
    erro.value = x;
  }
}
</script>

<template>
  <div class="cabecalho-pagina">
    <h1>Usuários</h1>
    <button type="button" class="primario" @click="editar()">Cadastrar usuário</button>
  </div>
  <Estado :carregando="lista.carregando.value && !lista.dados.value" :erro="lista.erro.value" @tentar-de-novo="lista.recarregar">
    <div class="tabela-rolavel">
      <table>
        <thead><tr><th>Nome</th><th>Usuário</th><th>Papel</th><th class="so-largo">Desde</th><th><span class="visualmente-oculto">Editar</span></th></tr></thead>
        <tbody>
          <tr v-for="u in lista.dados.value?.itens" :key="u.id">
            <td>{{ u.nome }} <span v-if="!u.ativo" class="selo cancelado">inativo</span><span v-if="u.id === eu?.id" class="suave"> (você)</span></td>
            <td>{{ u.login }}</td>
            <td>{{ u.papel === 'admin' ? 'Administrador' : 'Operador' }}</td>
            <td class="so-largo">{{ dataEHora(u.criado_em) }}</td>
            <td><button type="button" class="link" :aria-label="`Editar ${u.nome}`" @click="editar(u)">Editar</button></td>
          </tr>
        </tbody>
      </table>
    </div>
  </Estado>

  <Dialogo :aberto="!!editando" :titulo="editando?.id ? 'Editar usuário' : 'Cadastrar usuário'" @fechar="editando = null">
    <form v-if="editando" novalidate @submit.prevent="salvar">
      <p v-if="erro && !erro.campos" class="aviso erro" role="alert">{{ erro.message }}</p>
      <Campo v-slot="c" rotulo="Nome" :erro="e(erro, 'nome')"><input :id="c.id" v-model="editando.nome" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
      <Campo v-slot="c" rotulo="Usuário (para entrar)" :erro="e(erro, 'login')" dica="Letras sem acento, números, ponto, hífen ou _. Ex.: joana"><input :id="c.id" v-model="editando.login" autocomplete="off" autocapitalize="none" spellcheck="false" :aria-invalid="c.invalido" :aria-describedby="c.descrito" /></Campo>
      <Campo v-slot="c" rotulo="Papel">
        <select :id="c.id" v-model="editando.papel" :disabled="editando.id === eu?.id">
          <option value="operador">Operador (vende, conta, cadastra clientes)</option>
          <option value="admin">Administrador (vê custo e margem, configura)</option>
        </select>
      </Campo>
      <Campo v-slot="c" :rotulo="editando.id ? 'Nova senha (deixe vazio para manter)' : 'Senha'" :erro="e(erro, 'senha')" dica="Mínimo de 8 caracteres.">
        <input :id="c.id" v-model="editando.senha" type="password" autocomplete="new-password" :aria-invalid="c.invalido" :aria-describedby="c.descrito" />
      </Campo>
      <label v-if="editando.id && editando.id !== eu?.id" class="marcar"><input v-model="editando.ativo" type="checkbox" /> Pode entrar no sistema</label>
      <p v-if="editando.id" class="suave">Trocar a senha, o papel ou desativar desconecta a pessoa de todos os aparelhos.</p>
      <div class="rodape-dialogo">
        <button type="button" @click="editando = null">Cancelar</button>
        <button type="submit" class="primario">Salvar usuário</button>
      </div>
    </form>
  </Dialogo>
</template>
