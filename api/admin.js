import {tokenDaRequisicao} from '../lib/auth.js';
import {pipeline, temBanco} from '../lib/redis.js';
import {CHAVE_CORTE} from './feedback.js';

// Zerar não apaga nada: grava a hora do corte, e a lista passa a mostrar só o que veio depois.
// Desfazer remove o corte e as respostas antigas voltam.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ok: false, reason: 'metodo'});
  if (tokenDaRequisicao(req)?.perfil !== 'admin') return res.status(401).json({ok: false, reason: 'chave'});
  if (!temBanco()) return res.status(503).json({ok: false, reason: 'sem_banco'});

  let corpo = req.body;
  if (typeof corpo === 'string') { try { corpo = JSON.parse(corpo); } catch { corpo = null; } }

  try {
    if (corpo?.acao === 'zerar') {
      const corte = new Date().toISOString();
      await pipeline([['SET', CHAVE_CORTE, corte]]);
      return res.status(200).json({ok: true, corte});
    }
    if (corpo?.acao === 'desfazer') {
      await pipeline([['DEL', CHAVE_CORTE]]);
      return res.status(200).json({ok: true, corte: null});
    }
    return res.status(400).json({ok: false, reason: 'acao'});
  } catch (err) {
    return res.status(502).json({ok: false, reason: err.message});
  }
}
