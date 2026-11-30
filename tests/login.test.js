import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import login from '../api/login.js';
import handler from '../api/feedback.js';
import {criarToken, lerToken, senhaConfere} from '../lib/auth.js';

// Senhas de teste pelas variáveis de ambiente: as reais não ficam no repositório.
const resposta = () => ({code: 200, body: null, headers: {},
  status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, setHeader(k, v) { this.headers[k] = v; }});
const entrar = async (usuario, senha) => { const r = resposta(); await login({method: 'POST', body: {usuario, senha}, headers: {}}, r); return r; };

beforeEach(() => {
  process.env.SESSION_SECRET = 'teste';
  process.env.SENHA_CLIENTE = 'cliente-teste';
  process.env.SENHA_ADMIN = 'admin-teste';
  process.env.RESULTS_KEY = 'chave-teste';
  delete process.env.KV_REST_API_URL;
});

test('as quatro pessoas da Colheita entram com a senha do cliente', async () => {
  for (const u of ['alex', 'patricia', 'josue', 'claudia']) assert.equal((await entrar(u, 'cliente-teste')).code, 200);
});

test('a senha do cliente não abre o admin, e a do admin não abre o cliente', async () => {
  assert.equal((await entrar('admin', 'cliente-teste')).code, 401);
  assert.equal((await entrar('alex', 'admin-teste')).code, 401);
  assert.equal((await entrar('admin', 'admin-teste')).body.perfil, 'admin');
});

test('usuário desconhecido e senha vazia são recusados', async () => {
  assert.equal((await entrar('bruno', 'cliente-teste')).code, 400);
  assert.equal((await entrar('alex', '')).code, 401);
});

test('sem as senhas configuradas, ninguém entra', async () => {
  delete process.env.SENHA_CLIENTE;
  delete process.env.SENHA_ADMIN;
  assert.equal(senhaConfere('cliente', ''), false);
  assert.equal((await entrar('alex', 'qualquer')).code, 503);
});

test('token adulterado ou de outro segredo não vale', () => {
  const t = criarToken('alex');
  assert.equal(lerToken(t).nome, 'Alex');
  const [, assinatura] = t.split('.');
  const falso = Buffer.from(JSON.stringify({u: 'admin', exp: Date.now() + 1e6})).toString('base64url');
  assert.equal(lerToken(`${falso}.${assinatura}`), null);
  process.env.SESSION_SECRET = 'outro';
  assert.equal(lerToken(t), null);
});

test('só o admin logado lê as respostas sem a chave', async () => {
  process.env.KV_REST_API_URL = 'https://falso.upstash.io';
  process.env.KV_REST_API_TOKEN = 't';
  globalThis.fetch = async (_url, opt) => ({ok: true, json: async () => JSON.parse(opt.body).map(() => ({result: []}))});
  const ler = async token => { const r = resposta(); await handler({method: 'GET', query: {}, headers: {authorization: 'Bearer ' + token}}, r); return r.code; };
  assert.equal(await ler((await entrar('admin', 'admin-teste')).body.token), 200);
  assert.equal(await ler((await entrar('alex', 'cliente-teste')).body.token), 401);
});
