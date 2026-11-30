import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import handler, {limpar} from '../api/feedback.js';

let banco;
function resposta() {
  return {
    code: 200, body: null, headers: {},
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    setHeader(k, v) { this.headers[k] = v; },
  };
}

beforeEach(() => {
  banco = [];
  process.env.KV_REST_API_URL = 'https://falso.upstash.io';
  process.env.KV_REST_API_TOKEN = 't';
  process.env.RESULTS_KEY = 'segredo';
  globalThis.fetch = async (_url, opt) => {
    const out = JSON.parse(opt.body).map(([cmd, , v]) => {
      if (cmd === 'LPUSH') { banco.unshift(v); return {result: banco.length}; }
      if (cmd === 'LRANGE') return {result: banco};
      if (cmd === 'GET') return {result: null};
      return {result: 'OK'};
    });
    return {ok: true, json: async () => out};
  };
});

const voto = {tipo: 'etapa', etapa: 'e04', voto: 'nao', comentario: ' o Biu não usa papel ', sessao: 'abc', leitor: {nome: 'Josué', papel: 'Compras'}};

test('salva um voto e devolve na listagem com a chave certa', async () => {
  const r1 = resposta();
  await handler({method: 'POST', body: voto}, r1);
  assert.equal(r1.code, 200);

  const r2 = resposta();
  await handler({method: 'GET', query: {chave: 'segredo'}}, r2);
  assert.equal(r2.body.itens.length, 1);
  assert.equal(r2.body.itens[0].comentario, 'o Biu não usa papel');
  assert.equal(r2.body.itens[0].leitor.nome, 'Josué');
});

test('recusa listagem sem chave ou com chave errada', async () => {
  for (const chave of [undefined, 'errada']) {
    const r = resposta();
    await handler({method: 'GET', query: {chave}}, r);
    assert.equal(r.code, 401);
  }
});

test('ping diz se o banco está ligado', async () => {
  const r = resposta();
  await handler({method: 'GET', query: {ping: '1'}}, r);
  assert.equal(r.body.banco, true);
  delete process.env.KV_REST_API_URL;
  const r2 = resposta();
  await handler({method: 'GET', query: {ping: '1'}}, r2);
  assert.equal(r2.body.banco, false);
});

test('rejeita envio vazio, tipo desconhecido e etapa estranha', () => {
  assert.equal(limpar({...voto, voto: null, comentario: ''}), null);
  assert.equal(limpar({...voto, tipo: 'hack'}), null);
  assert.equal(limpar({...voto, etapa: '<script>'}), null);
  assert.equal(limpar({...voto, sessao: ''}), null);
  assert.equal(limpar({...voto, voto: 'talvez'}).voto, null);
});

test('sem banco configurado, o POST responde 503', async () => {
  delete process.env.KV_REST_API_URL;
  const r = resposta();
  await handler({method: 'POST', body: voto}, r);
  assert.equal(r.code, 503);
});

test('guarda a rodada e troca rodada inválida por sem-rodada', () => {
  assert.equal(limpar({...voto, rodada: 'equipe'}).rodada, 'equipe');
  assert.equal(limpar({...voto, rodada: 'Rodada <1>'}).rodada, 'sem-rodada');
  assert.equal(limpar(voto).rodada, 'sem-rodada');
});
