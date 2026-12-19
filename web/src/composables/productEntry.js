// O que o balcão digita ou o leitor manda no campo de produto: um código, ou "quantidade*código"
// para lançar várias de uma vez ("3*CIM-50", "1,5*AREIA-M3"). Sem número válido antes do "*",
// o texto todo é o código.
export function parseCodeEntry(text) {
  const t = String(text ?? '').trim();
  const m = t.match(/^(\d+(?:[.,]\d+)?)\s*\*\s*(\S.*)$/);
  if (!m) return { quantity: 1, code: t };
  const quantity = Number(m[1].replace(',', '.'));
  return quantity > 0 ? { quantity, code: m[2].trim() } : { quantity: 1, code: t };
}
