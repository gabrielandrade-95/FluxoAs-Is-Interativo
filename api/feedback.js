import {timingSafeEqual} from 'node:crypto';
import {pipeline, temBanco} from '../lib/redis.js';
import {tokenDaRequisicao} from '../lib/auth.js';

const CHAVE = 'colheita:asis:feedback';
export const CHAVE_CORTE = 'colheita:asis:corte';
const MAX_ITENS = 5000;
const MAX_CORPO = 6000;
const TIPOS = new Set(['etapa', 'validar', 'geral']);
const VOTOS = new Set(['sim', 'nao', 'parcial']);

const corta = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

function mesmaChave(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export function limpar(b) {
  if (!b || typeof b !== 'object' || !TIPOS.has(b.tipo)) return null;
  const item = {
    tipo: b.tipo,
    etapa: corta(b.etapa, 12),
    voto: VOTOS.has(b.voto) ? b.voto : null,
    comentario: corta(b.comentario, 2000),
    leitor: {nome: corta(b.leitor?.nome, 60), papel: corta(b.leitor?.papel, 40)},
    sessao: corta(b.sessao, 64),
    rodada: /^[a-z0-9-]{1,30}$/.test(b.rodada || '') ? b.rodada : 'sem-rodada',
    em: new Date().toISOString(),
  };
  if (!/^[a-z0-9]+$/.test(item.etapa) || !item.sessao) return null;
  if (!item.voto && !item.comentario) return null;
  return item;
}

export default async function handler(req, res) {
  if (req.method === 'GET') return listar(req, res);
  if (req.method !== 'POST') return res.status(405).json({ok: false, reason: 'metodo'});
  if (!temBanco()) return res.status(503).json({ok: false, reason: 'sem_banco'});

  let corpo = req.body;
  if (typeof corpo === 'string') {
    if (corpo.length > MAX_CORPO) return res.status(413).json({ok: false, reason: 'grande_demais'});
    try { corpo = JSON.parse(corpo); } catch { corpo = null; }
  }
  const item = limpar(corpo);
  if (!item) return res.status(400).json({ok: false, reason: 'invalido'});
  const sessao = tokenDaRequisicao(req);
  if (sessao) item.leitor = {nome: sessao.nome, papel: sessao.papel};

  try {
    await pipeline([['LPUSH', CHAVE, JSON.stringify(item)], ['LTRIM', CHAVE, 0, MAX_ITENS - 1]]);
    return res.status(200).json({ok: true});
  } catch (err) {
    return res.status(502).json({ok: false, reason: err.message});
  }
}

async function listar(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.query?.ping !== undefined) {
    let corte = null;
    if (temBanco()) { try { [corte] = await pipeline([['GET', CHAVE_CORTE]]); } catch { corte = null; } }
    return res.status(200).json({ok: true, banco: temBanco(), corte: corte || null});
  }

  const sessao = tokenDaRequisicao(req);
  const segredo = process.env.RESULTS_KEY;
  const porChave = segredo && mesmaChave(req.query?.chave || '', segredo);
  if (sessao?.perfil !== 'admin' && !porChave) return res.status(401).json({ok: false, reason: 'chave'});
  if (!temBanco()) return res.status(503).json({ok: false, reason: 'sem_banco'});

  try {
    const [lista, corte] = await pipeline([['LRANGE', CHAVE, 0, MAX_ITENS - 1], ['GET', CHAVE_CORTE]]);
    const todos = (lista || []).map(s => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean);
    const itens = corte ? todos.filter(i => i.em > corte) : todos;
    return res.status(200).json({ok: true, itens, corte: corte || null, ocultos: todos.length - itens.length});
  } catch (err) {
    return res.status(502).json({ok: false, reason: err.message});
  }
}
