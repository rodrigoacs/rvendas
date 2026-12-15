// Fala com o programa de impressão do RVendas (public/print-agent.ps1) instalado no computador do
// caixa. O navegador só imprime imagem, e a térmica com driver de texto imprime imagem em branco;
// o programa recebe a notinha em texto e a manda direto para a impressora.
const AGENT = 'http://127.0.0.1:9123';

/** { printer, columns } se o programa está rodando neste computador; senão null. */
export async function agentStatus() {
  try {
    const response = await fetch(`${AGENT}/status`, { signal: AbortSignal.timeout(2000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function printText(text) {
  let response;
  try {
    response = await fetch(`${AGENT}/print`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new Error('O programa de impressão não respondeu. Confira se ele está aberto neste computador.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `Erro ${response.status}`);
}
