import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { decodificar, lerCsv } from '../src/lib/csv.js';

describe('lerCsv', () => {
  it('lê ponto e vírgula com aspas, aspas escapadas, quebra de linha dentro de campo e CRLF', () => {
    const { separador, linhas } = lerCsv('cod;nome;preco\r\n1;"Tubo; 25mm";"12,50"\r\n2;"Cola ""forte""\nbisnaga";3\r\n');
    assert.equal(separador, ';');
    assert.deepEqual(linhas, [
      ['cod', 'nome', 'preco'],
      ['1', 'Tubo; 25mm', '12,50'],
      ['2', 'Cola "forte"\nbisnaga', '3'],
    ]);
  });

  it('detecta vírgula e mantém linha vazia e campo vazio no fim', () => {
    const { separador, linhas } = lerCsv('sku,quantidade,setor\nA,1,\n\nB,2,Corredor 3');
    assert.equal(separador, ',');
    assert.deepEqual(linhas, [['sku', 'quantidade', 'setor'], ['A', '1', ''], [''], ['B', '2', 'Corredor 3']]);
  });
});

describe('decodificar', () => {
  it('reconhece UTF-8 (com ou sem BOM) e cai para Latin-1', () => {
    assert.deepEqual(decodificar(Buffer.from('﻿código', 'utf8')), { texto: 'código', codificacao: 'utf-8' });
    assert.deepEqual(decodificar(Buffer.from('código;preço', 'latin1')), { texto: 'código;preço', codificacao: 'latin1' });
  });
});
