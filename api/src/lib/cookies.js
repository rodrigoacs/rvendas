/** Lê o header Cookie ("a=1; b=2") num objeto. Valores malformados são ignorados. */
export function lerCookies(header) {
  const cookies = {};
  if (!header) return cookies;
  for (const parte of header.split(';')) {
    const igual = parte.indexOf('=');
    if (igual < 1) continue;
    const nome = parte.slice(0, igual).trim();
    let valor = parte.slice(igual + 1).trim();
    if (valor.startsWith('"') && valor.endsWith('"')) valor = valor.slice(1, -1);
    if (Object.hasOwn(cookies, nome)) continue;
    try {
      cookies[nome] = decodeURIComponent(valor);
    } catch {
      // valor com % inválido: ignora o cookie
    }
  }
  return cookies;
}

/** Monta o valor do header Set-Cookie. */
export function montarCookie(nome, valor, opcoes = {}) {
  const partes = [`${nome}=${encodeURIComponent(valor)}`];
  partes.push('Path=/');
  if (opcoes.maxAge !== undefined) partes.push(`Max-Age=${Math.floor(opcoes.maxAge)}`);
  if (opcoes.httpOnly) partes.push('HttpOnly');
  if (opcoes.secure) partes.push('Secure');
  if (opcoes.sameSite) partes.push(`SameSite=${opcoes.sameSite}`);
  return partes.join('; ');
}
