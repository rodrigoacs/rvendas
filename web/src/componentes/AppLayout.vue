<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useSessao } from '../composables/useSessao.js';

const { usuario, ehAdmin, sair } = useSessao();
const router = useRouter();
const route = useRoute();
const menuAberto = ref(false);
const botaoMenu = ref(null);

const grupos = computed(() => [
  { titulo: 'Balcão', links: [['venda', 'Nova venda'], ['pedidos', 'Vendas'], ['clientes', 'Clientes']] },
  { titulo: 'Estoque', links: [['contagem', 'Contagem'], ['produtos', 'Produtos'], ['estoque', 'Entrada e saída'], ['inventarios', 'Inventários']] },
  ...(ehAdmin.value
    ? [{ titulo: 'Administração', links: [['margem', 'Margem'], ['importacoes', 'Importações'], ['loja', 'Loja e pagamentos'], ['usuarios', 'Usuários']] }]
    : []),
]);

watch(() => route.fullPath, () => (menuAberto.value = false));

function fecharMenu() {
  menuAberto.value = false;
  botaoMenu.value?.focus();
}

async function sairDaConta() {
  await sair();
  router.push({ name: 'login' });
}
</script>

<template>
  <div class="app" @keydown.esc="menuAberto && fecharMenu()">
    <header class="topo">
      <button
        ref="botaoMenu"
        type="button"
        class="botao-menu"
        :aria-expanded="menuAberto"
        aria-controls="navegacao"
        @click="menuAberto = !menuAberto"
      >
        {{ menuAberto ? 'Fechar' : 'Menu' }}
      </button>
      <RouterLink :to="{ name: 'venda' }" class="marca">Real Material</RouterLink>
      <div class="conta">
        <span class="quem">{{ usuario?.nome }} <span class="papel">· {{ usuario?.papel === 'admin' ? 'Administrador' : 'Operador' }}</span></span>
        <button type="button" class="botao-topo" @click="sairDaConta">Sair</button>
      </div>
    </header>

    <nav id="navegacao" class="nav" :class="{ aberta: menuAberto }" aria-label="Principal">
      <div v-for="grupo in grupos" :key="grupo.titulo" class="grupo">
        <p class="titulo-grupo">{{ grupo.titulo }}</p>
        <RouterLink v-for="[nome, texto] in grupo.links" :key="nome" :to="{ name: nome }" class="item">
          {{ texto }}
        </RouterLink>
      </div>
    </nav>

    <main class="conteudo">
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.app {
  min-height: 100dvh;
  display: grid;
  grid-template-columns: 1fr;
  grid-template-rows: auto 1fr;
}

/* Friso amarelo sob o azul: a faixa da fachada da loja. */
.topo {
  grid-column: 1 / -1;
  background: var(--azul);
  border-bottom: 3px solid var(--amarelo);
  color: #fff;
  display: flex;
  align-items: center;
  gap: var(--espaco-3);
  padding: 0 var(--espaco-3);
  min-height: 3.25rem;
  position: sticky;
  top: 0;
  z-index: 10;
}
.topo :focus-visible {
  outline-color: var(--amarelo);
}
.marca {
  color: #fff;
  font-weight: 800;
  font-size: 1.1rem;
  text-decoration: none;
  padding: var(--espaco-1) 0;
}
.conta {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--espaco-3);
}
.quem {
  font-size: 0.9rem;
}
.papel {
  opacity: 0.85;
}
.botao-menu,
.botao-topo {
  background: transparent;
  color: #fff;
  border-color: rgb(255 255 255 / 0.7);
}
.botao-menu:hover,
.botao-topo:hover,
.botao-menu:active,
.botao-topo:active {
  background: var(--azul-hover);
  border-color: #fff;
}

.nav {
  display: none;
  background: var(--superficie);
  border-bottom: 1px solid var(--borda-leve);
  padding: var(--espaco-2) var(--espaco-2) var(--espaco-3);
}
.nav.aberta {
  display: block;
}
.grupo + .grupo {
  margin-top: var(--espaco-2);
}
.titulo-grupo {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--texto-suave);
  margin: var(--espaco-2) var(--espaco-2) var(--espaco-1);
}
.item {
  display: flex;
  align-items: center;
  min-height: var(--alvo);
  padding: 0 var(--espaco-2);
  border-radius: var(--raio);
  color: var(--texto);
  text-decoration: none;
  border-left: 3px solid transparent;
}
.item:hover {
  background: var(--fundo);
}
/* Página atual: barra e negrito, não só cor. */
.item.router-link-active {
  font-weight: 700;
  border-left-color: var(--azul);
  background: var(--azul-claro);
}

.conteudo {
  padding: var(--espaco-3);
  width: 100%;
  min-width: 0;
}

@media (max-width: 600px) {
  .quem {
    display: none;
  }
}

/* A partir de tablet deitado, o menu vira coluna fixa à esquerda. */
@media (min-width: 900px) {
  .app {
    grid-template-columns: 13rem 1fr;
  }
  .botao-menu {
    display: none;
  }
  .nav {
    display: block;
    border-bottom: none;
    border-right: 1px solid var(--borda-leve);
    position: sticky;
    top: calc(3.25rem + 3px);
    height: calc(100dvh - 3.25rem - 3px);
    overflow-y: auto;
  }
  .conteudo {
    padding: var(--espaco-3) var(--espaco-4);
  }
}
</style>
