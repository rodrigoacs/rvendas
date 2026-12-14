/** UTF-8 se o arquivo for UTF-8 válido; senão Latin-1, que é o que ERP antigo costuma exportar. */
export function decodificar(buffer) {
  try {
    return { texto: new TextDecoder('utf-8', { fatal: true }).decode(buffer), codificacao: 'utf-8' };
  } catch {
    return { texto: new TextDecoder('latin1').decode(buffer), codificacao: 'latin1' };
  }
}

/**
 * Lê CSV com aspas (campo com separador, quebra de linha ou "" dentro), CRLF ou LF.
 * O separador é o que mais aparece na primeira linha entre ; e , (empate fica com ;, o padrão
 * do Excel brasileiro). Devolve { separador, linhas }, com o cabeçalho na primeira linha.
 */
export function lerCsv(texto) {
  const primeira = texto.slice(0, texto.search(/\r?\n|$/));
  const contar = (c) => primeira.split(c).length - 1;
  const separador = contar(',') > contar(';') ? ',' : ';';

  const linhas = [];
  let linha = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"' && campo === '') aspas = true;
    else if (c === separador) {
      linha.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += c;
  }
  if (campo !== '' || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  return { separador, linhas };
}
