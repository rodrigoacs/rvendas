import { createRouter, createWebHistory } from 'vue-router';
import AppLayout from './components/AppLayout.vue';
import { useSession } from './composables/useSession.js';

const page = (name) => () => import(`./pages/${name}.vue`);
const admin = { admin: true };
const needs = (permission) => ({ permission });
// A ficha de produto, cliente e venda abre em modal por cima da lista: o endereço antigo vira ?open=<id>.
// O formulário também: ?edit=<id>, ou ?edit=new no cadastro.
const overList = (list, key = 'open') => (to) => ({ name: list, query: { ...to.query, [key]: to.params.id ?? 'new' } });

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: page('Login'), meta: { public: true } },
    // A notinha fica fora do layout: a página é só o papel que vai para a impressora.
    { path: '/orders/:id/receipt', name: 'receipt', component: page('Receipt') },
    { path: '/cash-closing', name: 'cash-closing', component: page('CashClosing') },
    {
      path: '/',
      component: AppLayout,
      children: [
        { path: '', redirect: { name: 'sale' } },
        { path: 'sale', name: 'sale', component: page('SaleStart') },
        { path: 'sale/:id', name: 'sale-order', component: page('Sale') },
        { path: 'sale/:id/done', name: 'sale-done', component: page('SaleDone') },
        { path: 'orders', name: 'orders', component: page('Orders') },
        { path: 'orders/:id', name: 'order', redirect: overList('orders') },
        { path: 'signed-notes', name: 'signed-notes', component: page('SignedNotes') },
        { path: 'customers', name: 'customers', component: page('Customers') },
        { path: 'customers/new', name: 'customer-new', redirect: overList('customers', 'edit') },
        { path: 'customers/:id', name: 'customer', redirect: overList('customers') },
        { path: 'customers/:id/edit', name: 'customer-edit', redirect: overList('customers', 'edit') },
        { path: 'count', name: 'count', component: page('Count') },
        { path: 'products', name: 'products', component: page('Products') },
        { path: 'products/new', name: 'product-new', redirect: overList('products', 'edit') },
        { path: 'products/:id', name: 'product', redirect: overList('products') },
        { path: 'products/:id/edit', name: 'product-edit', redirect: overList('products', 'edit') },
        { path: 'brands', name: 'brands', component: page('Brands'), meta: needs('manage_products') },
        { path: 'stock', name: 'stock', component: page('Stock') },
        { path: 'inventories', name: 'inventories', component: page('Inventories') },
        { path: 'inventories/:id', name: 'inventory', component: page('Inventory') },
        { path: 'performance', name: 'performance', component: page('Performance'), meta: needs('view_analytics') },
        { path: 'margin', name: 'margin', component: page('Margin'), meta: needs('view_cost') },
        { path: 'audit', name: 'audit', component: page('Audit'), meta: admin },
        { path: 'stock-audit', name: 'stock-audit', component: page('StockAudit'), meta: admin },
        { path: 'store', name: 'store', component: page('Store'), meta: admin },
        { path: 'users', name: 'users', component: page('Users'), meta: admin },
        { path: ':path(.*)*', name: 'not-found', component: page('NotFound') },
      ],
    },
  ],
});

router.beforeEach(async (to) => {
  if (to.meta.public) return true;
  const { load, isAdmin, can } = useSession();
  if (!(await load())) return { name: 'login', query: { back: to.fullPath } };
  if (to.matched.some((r) => r.meta.admin) && !isAdmin.value) return { name: 'sale' };
  if (to.meta.permission && !can(to.meta.permission)) return { name: 'sale' };
  return true;
});

const titles = {
  login: 'Entrar',
  receipt: 'Notinha',
  'cash-closing': 'Fechamento de caixa',
  sale: 'Nova venda',
  'sale-order': 'Venda',
  'sale-done': 'Venda finalizada',
  orders: 'Vendas',
  'signed-notes': 'Notas assinadas',
  customers: 'Clientes',
  count: 'Contagem',
  products: 'Produtos',
  brands: 'Marcas',
  stock: 'Entrada e saída',
  inventories: 'Inventários',
  inventory: 'Inventário',
  performance: 'Desempenho',
  margin: 'Margem',
  audit: 'Auditoria',
  'stock-audit': 'Auditoria de estoque',
  store: 'Empresa e lojas',
  users: 'Usuários',
  'not-found': 'Página não encontrada',
};
router.afterEach((to) => {
  document.title = titles[to.name] ? `${titles[to.name]} | RVendas` : 'RVendas';
});
