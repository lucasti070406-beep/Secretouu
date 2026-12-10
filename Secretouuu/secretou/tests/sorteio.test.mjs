import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { indicesAtivos, montarProibidos, existeCombinacao, escolherAlvo } from '../sorteio.mjs';
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', {value: webcrypto});
test('regras são recíprocas', () => {
  assert.deepEqual(montarProibidos(['0-1']), {'0-1':true, '1-0':true});
});
test('detecta combinação impossível', () => {
  assert.equal(existeCombinacao([0,1],[0,1],montarProibidos(['0-1'])),false);
});
test('sorteio sem repetição nem autoatribuição, respeitando restrições', () => {
  for (let rodada=0; rodada<50; rodada++) {
    const sala={names:['A','B','C','D'],assign:[-1,-1,-1,-1],rules:['0-1'],removed:[]};
    for (const i of [2,0,3,1]) sala.assign=escolherAlvo(sala,i).assign;
    assert.equal(new Set(sala.assign).size,4);
    sala.assign.forEach((alvo,i)=>assert.notEqual(alvo,i));
    assert.notEqual(sala.assign[0],1);
    assert.notEqual(sala.assign[1],0);
    assert.equal(escolherAlvo(sala,0),null);
  }
});
test('ignora participantes removidos', () => {
  const sala={names:['A','B','C'],assign:[-1,-1,-1],removed:[1]};
  assert.deepEqual(indicesAtivos(sala),[0,2]);
  assert.equal(escolherAlvo(sala,0).assign[0],2);
  assert.throws(()=>escolherAlvo(sala,1),/sem-opcao/);
});
