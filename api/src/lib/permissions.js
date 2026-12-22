// O que cada operador pode fazer além de vender, contar e cadastrar clientes. O admin pode tudo,
// e só ele mexe em usuários e configurações. A ordem é a da tela de usuários.
export const PERMISSIONS = [
  ['change_price', 'Alterar o preço do item na venda'],
  ['sell_without_stock', 'Vender sem estoque'],
  ['discount_over_limit', 'Dar desconto acima do limite e usar condições restritas (como valor autorizado)'],
  ['cancel_sale', 'Cancelar venda finalizada'],
  ['change_sale_customer', 'Trocar o cliente de venda finalizada'],
  ['view_cost', 'Ver custo e margem'],
  ['count', 'Contar no inventário'],
  ['manage_inventory', 'Abrir, fechar e cancelar inventário'],
  ['stock_adjust', 'Lançar ajuste de estoque e forçar estoque negativo'],
  ['manage_products', 'Cadastrar, editar e unir produtos, marcas e categorias'],
  ['view_analytics', 'Ver o painel de desempenho'],
].map(([code, name]) => ({ code, name }));

export const PERMISSION_CODES = PERMISSIONS.map((p) => p.code);

export const isAdmin = (user) => user.role === 'admin';
export const can = (user, permission) => isAdmin(user) || (user.permissions ?? []).includes(permission);
// Loja cujas vendas a pessoa vê: o operador só a dele; o admin escolhe por ?branch_id= (ou todas).
export const visibleBranch = (query, user) => (isAdmin(user) ? Number(query.branch_id) || undefined : user.branch_id);
export const canSeeBranch = (user, branchId) => isAdmin(user) || branchId === user.branch_id;
