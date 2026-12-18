// Leitor mínimo de tabelas Paradox (.db), o formato do BDE usado por ERPs antigos em Delphi.
// Lê só os tipos de campo que a importação usa; os outros (memo, blob, timestamp...)
// vêm como null. Números são big-endian com o bit de sinal invertido, para ordenar como texto.

import { readFileSync } from 'node:fs';

const DAY_MS = 86_400_000;
// Datas Paradox contam dias a partir de 01/01/0001 (dia 1); 719163 é o dia de 01/01/1970.
const EPOCH_DAY = 719_163;

const isNull = (raw) => raw.every((b) => b === 0);

function flipSign(raw) {
  const b = Buffer.from(raw);
  b[0] ^= 0x80;
  return b;
}

function readDouble(raw) {
  if (isNull(raw)) return null;
  // Positivo: só o bit de sinal foi invertido. Negativo: todos os bits.
  const b = raw[0] & 0x80 ? flipSign(raw) : Buffer.from(raw.map((x) => x ^ 0xff));
  return b.readDoubleBE(0);
}

function readText(raw, text) {
  const end = raw.indexOf(0);
  return text.decode(end === -1 ? raw : raw.subarray(0, end)).trim();
}

const DECODERS = {
  0x01: readText, // A: alfa
  0x02: (raw) => (isNull(raw) ? null : new Date((flipSign(raw).readInt32BE(0) - EPOCH_DAY) * DAY_MS).toISOString().slice(0, 10)), // D: data
  0x03: (raw) => (isNull(raw) ? null : flipSign(raw).readInt16BE(0)), // S: short
  0x04: (raw) => (isNull(raw) ? null : flipSign(raw).readInt32BE(0)), // I: long
  0x05: readDouble, // $: moeda
  0x06: readDouble, // N: número
  0x09: (raw) => (raw[0] === 0 ? null : raw[0] === 0x81), // L: lógico
  0x14: (raw) => (isNull(raw) ? null : new Date(flipSign(raw).readInt32BE(0)).toISOString().slice(11, 19)), // T: hora (ms desde 0h)
  0x16: (raw) => (isNull(raw) ? null : flipSign(raw).readInt32BE(0)), // +: autoincremento
};

/** Lê a tabela inteira e devolve as linhas como objetos { NomeDoCampo: valor }. */
export function readTable(path) {
  const buf = readFileSync(path);
  const recordSize = buf.readUInt16LE(0x00);
  const headerSize = buf.readUInt16LE(0x02);
  const blockSize = buf[0x05] * 1024;
  const firstBlock = buf.readUInt16LE(0x0e);
  const fieldCount = buf.readUInt16LE(0x21);
  const version = buf[0x39];
  const codePage = buf.readUInt16LE(0x6a);
  if (codePage !== 1252) throw new Error(`${path}: código de página ${codePage} não suportado (só 1252)`);
  const text = new TextDecoder('windows-1252');

  // Depois dos tipos e tamanhos dos campos vêm ponteiros, o nome da tabela e os nomes dos campos.
  const infoStart = version >= 5 ? 0x78 : 0x58;
  let p = infoStart + fieldCount * 2 + 4 + fieldCount * 4 + (version >= 0x0c ? 261 : 79);
  const fields = [];
  for (let i = 0; i < fieldCount; i++) {
    const end = buf.indexOf(0, p);
    fields.push({
      name: text.decode(buf.subarray(p, end)),
      type: buf[infoStart + i * 2],
      size: buf[infoStart + i * 2 + 1],
    });
    p = end + 1;
  }

  const rows = [];
  const seen = new Set();
  // Os blocos de dados formam uma lista encadeada; cada um começa com próximo, anterior e o
  // deslocamento do último registro.
  for (let block = firstBlock; block && !seen.has(block); ) {
    seen.add(block);
    const base = headerSize + (block - 1) * blockSize;
    const lastOffset = buf.readInt16LE(base + 4);
    const count = lastOffset >= 0 ? lastOffset / recordSize + 1 : 0;
    for (let r = 0; r < count; r++) {
      let q = base + 6 + r * recordSize;
      const row = {};
      for (const { name, type, size } of fields) {
        row[name] = DECODERS[type]?.(buf.subarray(q, q + size), text) ?? null;
        q += size;
      }
      rows.push(row);
    }
    block = buf.readUInt16LE(base);
  }
  return rows;
}
