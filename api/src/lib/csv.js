// CSV para abrir no Excel em português: separador ";", vírgula decimal e BOM para os acentos.

const cell = (value) => {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'number' ? String(value).replace('.', ',') : String(value);
  return /[";\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** `columns`: [[cabeçalho, (linha) => valor], ...]. Números do pg (string) passam por `Number` antes. */
export function toCsv(columns, rows) {
  const lines = [columns.map(([header]) => cell(header)).join(';')];
  for (const row of rows) lines.push(columns.map(([, get]) => cell(get(row))).join(';'));
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** Manda o CSV como download com o nome dado. */
export function sendCsv(res, filename, columns, rows) {
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(toCsv(columns, rows));
}
