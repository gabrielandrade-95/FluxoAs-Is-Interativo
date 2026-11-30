import {createHash, createHmac, timingSafeEqual} from 'node:crypto';

// As senhas ficam só nas variáveis do Vercel (SENHA_CLIENTE e SENHA_ADMIN), nunca no repositório.

export const USUARIOS = {
  alex: {nome: 'Alex', papel: 'Direção', perfil: 'cliente'},
  patricia: {nome: 'Patrícia', papel: 'Comercial', perfil: 'cliente'},
  josue: {nome: 'Josué', papel: 'Compras', perfil: 'cliente'},
  claudia: {nome: 'Cláudia', papel: 'Financeiro', perfil: 'cliente'},
  admin: {nome: 'AdminCITi', papel: 'Equipe CITi', perfil: 'admin'},
};

const DURACAO = 7 * 24 * 60 * 60 * 1000;

const iguais = (a, b) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const senhaDoPerfil = perfil => (perfil === 'admin' ? process.env.SENHA_ADMIN : process.env.SENHA_CLIENTE);

export const senhasConfiguradas = () => Boolean(process.env.SENHA_ADMIN && process.env.SENHA_CLIENTE);

export function senhaConfere(perfil, senha) {
  const certa = senhaDoPerfil(perfil);
  if (!certa || typeof senha !== 'string' || !senha || senha.length > 200) return false;
  const h = s => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(senha), h(certa));
}

const segredo = () => process.env.SESSION_SECRET || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || process.env.RESULTS_KEY;
const assinar = dados => createHmac('sha256', segredo()).update(dados).digest('base64url');

export function criarToken(usuario) {
  if (!segredo()) return null;
  const dados = Buffer.from(JSON.stringify({u: usuario, exp: Date.now() + DURACAO})).toString('base64url');
  return `${dados}.${assinar(dados)}`;
}

export function lerToken(token) {
  if (typeof token !== 'string' || !segredo()) return null;
  const [dados, assinatura] = token.split('.');
  if (!dados || !assinatura || !iguais(assinatura, assinar(dados))) return null;
  try {
    const {u, exp} = JSON.parse(Buffer.from(dados, 'base64url').toString());
    if (!USUARIOS[u] || Date.now() > exp) return null;
    return {usuario: u, ...USUARIOS[u], exp};
  } catch {
    return null;
  }
}

export function tokenDaRequisicao(req) {
  const h = req.headers?.authorization || '';
  return lerToken(h.startsWith('Bearer ') ? h.slice(7) : '');
}
