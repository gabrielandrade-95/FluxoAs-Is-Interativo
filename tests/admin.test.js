import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import admin from '../api/admin.js';
import feedback from '../api/feedback.js';
import {criarToken} from '../lib/auth.js';

let lista, kv;
const resposta = () => ({code: 200, body: null, headers: {},
  status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader(k, v) { this.headers[k] = v; }});
const auth = u => ({authorization: 'Bearer ' + criarToken(u)});
const chamar = async (fn, req) => { const r = resposta(); await fn({headers: {}, query: {}, ...req}, r); return r; };

beforeEach(() => {
  lista = []; kv = {};
  process.env.SESSION_SECRET = 's';
  process.env.KV_REST_API_URL = 'https://falso'; process.env.KV_REST_API_TOKEN = 't';
  globalThis.fetch = async (_u, opt) => ({ok: true, json: async () => JSON.parse(opt.body).map(([c, k, v]) => {
    if (c === 'LPUSH') { lista.unshift(v); return {result: lista.length}; }
    if (c === 'LRANGE') return {result: lista};
    if (c === 'SET') { kv[k] = v; return {result: 'OK'}; }
    if (c === 'GET') return {result: kv[k] ?? null};
    if (c === 'DEL') { delete kv[k]; return {result: 1}; }
    return {result: 'OK'};
  })});
});

const votar = () => chamar(feedback, {method: 'POST', body: {tipo: 'etapa', etapa: 'e04', voto: 'sim', sessao: 'x'}});
const listar = () => chamar(feedback, {method: 'GET', headers: auth('admin')});

test('zerar esconde o que veio antes e desfazer traz de volta', async () => {
  await votar();
  assert.equal((await listar()).body.itens.length, 1);
  await new Promise(r => setTimeout(r, 5));
  assert.equal((await chamar(admin, {method: 'POST', headers: auth('admin'), body: {acao: 'zerar'}})).code, 200);
  let r = await listar();
  assert.equal(r.body.itens.length, 0);
  assert.equal(r.body.ocultos, 1);
  await new Promise(r => setTimeout(r, 5));
  await votar();
  assert.equal((await listar()).body.itens.length, 1);
  await chamar(admin, {method: 'POST', headers: auth('admin'), body: {acao: 'desfazer'}});
  assert.equal((await listar()).body.itens.length, 2);
});

test('só o admin pode zerar', async () => {
  assert.equal((await chamar(admin, {method: 'POST', headers: auth('alex'), body: {acao: 'zerar'}})).code, 401);
  assert.equal((await chamar(admin, {method: 'POST', body: {acao: 'zerar'}})).code, 401);
});

test('o ping informa o corte atual', async () => {
  await chamar(admin, {method: 'POST', headers: auth('admin'), body: {acao: 'zerar'}});
  const r = await chamar(feedback, {method: 'GET', query: {ping: '1'}});
  assert.ok(r.body.corte);
});
