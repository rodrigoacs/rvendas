import { createRouter, createWebHistory } from 'vue-router';
import AppLayout from './componentes/AppLayout.vue';
import { useSessao } from './composables/useSessao.js';

const pagina = (nome) => () => import(`./paginas/${nome}.vue`);
const admin = { admin: true };

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: pagina('Login'), meta: { publica: true } },
    // A notinha fica fora do layout: a página é só o papel que vai para a impressora.
    { path: '/pedidos/:id/notinha', name: 'notinha', component: pagina('Notinha') },
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', redirect: { name: 'venda' } },
        { path: 'venda', name: 'venda', component: pagina('VendaInicio') },
        { path: 'venda/:id', name: 'venda-pedido', component: pagina('Venda') },
        { path: 'pedidos', name: 'pedidos', component: pagina('Pedidos') },
        { path: 'pedidos/:id', name: 'pedido', component: pagina('Pedido') },
        { path: 'clientes', name: 'clientes', component: pagina('Clientes') },
        { path: 'clientes/novo', name: 'cliente-novo', component: pagina('ClienteForm') },
        { path: 'clientes/:id', name: 'cliente', component: pagina('Cliente') },
        { path: 'clientes/:id/editar', name: 'cliente-editar', component: pagina('ClienteForm') },
        { path: 'contagem', name: 'contagem', component: pagina('Contagem') },
        { path: 'produtos', name: 'produtos', component: pagina('Produtos') },
        { path: 'produtos/novo', name: 'produto-novo', component: pagina('ProdutoForm'), meta: admin },
        { path: 'produtos/:id', name: 'produto', component: pagina('Produto') },
        { path: 'produtos/:id/editar', name: 'produto-editar', component: pagina('ProdutoForm'), meta: admin },
        { path: 'estoque', name: 'estoque', component: pagina('Estoque') },
        { path: 'inventarios', name: 'inventarios', component: pagina('Inventarios') },
        { path: 'inventarios/:id', name: 'inventario', component: pagina('Inventario') },
        { path: 'margem', name: 'margem', component: pagina('Margem'), meta: admin },
        { path: 'importacoes', name: 'importacoes', component: pagina('Importacoes'), meta: admin },
        { path: 'importacoes/:id', name: 'importacao', component: pagina('Importacao'), meta: admin },
        { path: 'loja', name: 'loja', component: pagina('Loja'), meta: admin },
        { path: 'usuarios', name: 'usuarios', component: pagina('Usuarios'), meta: admin },
        { path: ':caminho(.*)*', name: 'nao-encontrada', component: pagina('NaoEncontrada') },
      ],
    },
  ],
});

router.beforeEach(async (para) => {
  if (para.meta.publica) return true;
  const { carregar, ehAdmin } = useSessao();
  if (!(await carregar())) return { name: 'login', query: { voltar: para.fullPath } };
  if (para.matched.some((r) => r.meta.admin) && !ehAdmin.value) return { name: 'venda' };
  return true;
});

const titulos = { login: 'Entrar', venda: 'Nova venda', contagem: 'Contagem', notinha: 'Notinha' };
router.afterEach((para) => {
  document.title = titulos[para.name] ? `${titulos[para.name]} | RVendas` : 'RVendas';
});
