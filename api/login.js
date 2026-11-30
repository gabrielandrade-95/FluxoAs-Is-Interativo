import {USUARIOS, criarToken, senhaConfere, senhasConfiguradas} from '../lib/auth.js';
import {pipeline, temBanco} from '../lib/redis.js';

const MAX_TENTATIVAS = 15;
const JANELA = 10 * 60;

async function bloqueado(req) {
  if (!temBanco()) return false;
  const ip = String(req.headers?.['x-forwarded-for'] || 'local').split(',')[0].trim().slice(0, 64);
  try {
    const [n] = await pipeline([['INCR', `colheita:login:${ip}`], ['EXPIRE', `colheita:login:${ip}`, JANELA, 'NX']]);
    return n > MAX_TENTATIVAS;
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ok: false, reason: 'metodo'});

  let corpo = req.body;
  if (typeof corpo === 'string') { try { corpo = JSON.parse(corpo); } catch { corpo = null; } }
  const usuario = corpo?.usuario;
  const dados = USUARIOS[usuario];
  if (!dados) return res.status(400).json({ok: false, reason: 'usuario'});
  if (!senhasConfiguradas()) return res.status(503).json({ok: false, reason: 'sem_senha'});

  if (await bloqueado(req)) return res.status(429).json({ok: false, reason: 'tentativas'});
  if (!senhaConfere(dados.perfil, corpo.senha)) return res.status(401).json({ok: false, reason: 'senha'});

  const token = criarToken(usuario);
  if (!token) return res.status(503).json({ok: false, reason: 'sem_segredo'});
  return res.status(200).json({ok: true, token, usuario, ...dados});
}
