// O que cada operador pode fazer além de vender, contar e cadastrar clientes. O admin pode tudo,
// e só ele mexe em usuários e configurações. A ordem é a da tela de usuários.
export const PERMISSIONS = [
  ['change_price', 'Alterar o preço do item na venda'],
  ['sell_without_stock', 'Vender sem estoque'],
  ['discount_over_limit', 'Dar desconto acima do limite e usar condições restritas (como valor autorizado)'],
  ['cancel_sale', 'Cancelar venda finalizada'],
  ['view_cost', 'Ver custo e margem'],
  ['count', 'Contar no inventário'],
  ['manage_inventory', 'Abrir, fechar e cancelar inventário'],
  ['stock_adjust', 'Lançar ajuste de estoque e forçar estoque negativo'],
  ['manage_products', 'Cadastrar, editar e unir produtos e categorias'],
  ['view_analytics', 'Ver o painel de desempenho'],
].map(([code, name]) => ({ code, name }));

export const PERMISSION_CODES = PERMISSIONS.map((p) => p.code);

export const isAdmin = (user) => user.role === 'admin';
export const can = (user, permission) => isAdmin(user) || (user.permissions ?? []).includes(permission);
