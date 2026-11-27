// Upstash Redis pela API REST, sem dependências.
// A integração do Vercel cria KV_REST_API_URL/TOKEN; a do Upstash direto cria UPSTASH_REDIS_REST_URL/TOKEN.

const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const temBanco = () => Boolean(url() && token());

export async function pipeline(comandos) {
  const r = await fetch(`${url().replace(/\/$/, '')}/pipeline`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json'},
    body: JSON.stringify(comandos),
  });
  if (!r.ok) throw new Error(`upstash ${r.status}`);
  const out = await r.json();
  for (const x of out) if (x.error) throw new Error(x.error);
  return out.map(x => x.result);
}
