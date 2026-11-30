(function () {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pct = n => n.toLocaleString('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + '%';
  const pad = n => String(n).padStart(2, '0');
  const relogio = h => `${pad(Math.floor(h) % 24)}:${pad(Math.round((h % 1) * 60))}`;

  const {FONTES, STATUS, DORES, BLOCOS, ETAPAS, VAZAMENTOS, FAIXAS} = window;
  const RODADA = window.RODADA || 'cliente';
  const byId = Object.fromEntries(ETAPAS.map(e => [e.id, e]));
  const avaliaveis = ETAPAS.filter(e => !e.tipo);

  // ---------- estado local ----------
  const LS = 'colheita-asis:v1:' + RODADA;
  let st = {};
  try { st = JSON.parse(localStorage.getItem(LS)) || {}; } catch { st = {}; }
  st = Object.assign({sessao: null, leitor: null, pulou: false, votos: {}, respostas: {}, outbox: []}, st);
  if (!st.sessao) st.sessao = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const salvar = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch { /* navegador sem armazenamento */ } };
  salvar();

  // ---------- envio ----------
  let modo = 'previa';

  async function post(item) {
    const headers = {'Content-Type': 'application/json'};
    if (sessao && sessao.token) headers.Authorization = 'Bearer ' + sessao.token;
    const r = await fetch('api/feedback', {method: 'POST', headers, body: JSON.stringify(item)});
    if (!r.ok) throw new Error(String(r.status));
  }

  async function flush() {
    while (st.outbox.length) {
      try { await post(st.outbox[0]); st.outbox.shift(); salvar(); } catch { break; }
    }
  }

  function guardar(item) {
    st.outbox.push(item);
    if (st.outbox.length > 200) st.outbox.shift();
    salvar();
  }

  async function enviar(item) {
    item = {...item, sessao: st.sessao, rodada: RODADA, leitor: st.leitor || {nome: '', papel: ''}};
    if (modo !== 'online') {
      guardar(item);
      toast(modo === 'previa' ? 'Prévia: a resposta ficou guardada só neste navegador.' : 'Guardamos aqui. Ela será enviada quando o banco estiver ligado.');
      return false;
    }
    try {
      await post(item);
      toast('Recebido. Obrigado!');
      flush();
      return true;
    } catch {
      guardar(item);
      toast('Não conseguimos enviar agora. Guardamos aqui e tentamos de novo.');
      return false;
    }
  }

  async function ping() {
    try {
      const r = await fetch('api/feedback?ping=1', {cache: 'no-store'});
      const j = await r.json();
      modo = j.banco ? 'online' : 'sem_banco';
      if (j.corte && j.corte !== st.corte) limparLocal(j.corte);
    } catch { modo = 'previa'; }
    const av = $('#aviso');
    if (modo === 'online') { av.hidden = true; flush(); return; }
    av.hidden = false;
    av.textContent = modo === 'previa'
      ? 'Prévia: as respostas ficam só neste navegador e ainda não chegam à equipe.'
      : 'O site está no ar, mas o banco de respostas ainda não foi ligado no Vercel.';
  }

  // depois que o admin zera, as marcações antigas deste navegador também somem
  function limparLocal(corte) {
    const tinha = Object.keys({...st.votos, ...st.respostas}).length > 0;
    st.corte = corte;
    st.votos = {};
    st.respostas = {};
    salvar();
    $$('.fb').forEach(fb => {
      $$('.vb', fb).forEach(b => b.setAttribute('aria-pressed', 'false'));
      $$('textarea', fb).forEach(t => { t.value = ''; });
      $$('.fb__salvo', fb).forEach(x => { x.textContent = ''; });
      const mais = $('.fb__mais', fb), com = $('[data-acao="abrir"]', fb);
      if (fb.dataset.kind === 'etapa' && mais) mais.hidden = true;
      if (com) com.hidden = true;
    });
    progresso();
    if (tinha) toast('A equipe começou uma nova rodada de respostas.');
  }

  let toastT;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('is-on'), 2600);
  }

  // ---------- sessão ----------
  const LS_SESSAO = 'colheita-asis:sessao';
  let sessao = null;
  try { sessao = JSON.parse(localStorage.getItem(LS_SESSAO)); } catch { sessao = null; }
  if (!sessao || !sessao.token || sessao.exp < Date.now()) sessao = null;
  const ehAdmin = () => sessao && sessao.perfil === 'admin';

  function rotuloLeitor() {
    const logado = Boolean(sessao);
    $('#usuario').hidden = !logado;
    $('#sair').hidden = !logado;
    if (!logado) return;
    $('#usuarioNome').innerHTML = `${esc(sessao.nome)}<small>${esc(sessao.papel)}</small>`;
    $('#usuarioAv').textContent = sessao.perfil === 'admin' ? 'C' : sessao.nome[0];
    $('#usuario').classList.toggle('usuario--admin', ehAdmin());
  }

  let iniciado = false;
  function desbloquear() {
    st.leitor = {nome: sessao.nome, papel: sessao.papel};
    salvar();
    document.body.classList.remove('travado');
    $('#entrada').hidden = true;
    rotuloLeitor();
    rota();
    if (!iniciado) { iniciado = true; animarHeroi(); }
  }

  function sair() {
    try { localStorage.removeItem(LS_SESSAO); } catch { /* sem armazenamento */ }
    sessao = null;
    location.hash = '';
    location.reload();
  }
  $('#sair').addEventListener('click', sair);

  const ERROS = {
    senha: 'Senha incorreta. Confira e tente de novo.',
    usuario: 'Escolha um perfil.',
    tentativas: 'Muitas tentativas seguidas. Espere alguns minutos.',
    sem_segredo: 'O servidor ainda não está configurado para login.',
    sem_senha: 'As senhas ainda não foram configuradas no Vercel.',
  };

  function erroLogin(msg) {
    $('#loginErro').textContent = msg;
    const f = $('#loginForm');
    f.classList.remove('treme'); void f.offsetWidth; f.classList.add('treme');
  }

  $('#loginForm').addEventListener('change', e => {
    if (e.target.name === 'usuario') { $('#loginErro').textContent = ''; $('#senha').focus(); }
  });

  $('#olho').addEventListener('click', () => {
    const inp = $('#senha'), ver = inp.type === 'password';
    inp.type = ver ? 'text' : 'password';
    $('#olho').setAttribute('aria-pressed', ver);
    $('#olho').setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha');
  });

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    const usuario = e.currentTarget.usuario.value;
    const senha = $('#senha').value;
    if (!usuario) return erroLogin(ERROS.usuario);
    if (!senha) { $('#senha').focus(); return erroLogin('Digite a senha.'); }
    const btn = $('#entrarBtn');
    btn.disabled = true;
    $('#loginErro').textContent = '';
    try {
      const r = await fetch('api/login', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({usuario, senha})});
      let j = {};
      try { j = await r.json(); } catch { throw new Error('sem_api'); }
      if (!r.ok || !j.ok) return erroLogin(ERROS[j.reason] || 'Não foi possível entrar agora.');
      sessao = {token: j.token, usuario: j.usuario, nome: j.nome, papel: j.papel, perfil: j.perfil, exp: Date.now() + 6.5 * 864e5};
      try { localStorage.setItem(LS_SESSAO, JSON.stringify(sessao)); } catch { /* fica só nesta aba */ }
      $('#senha').value = '';
      $('#entrada').classList.add('saindo');
      setTimeout(desbloquear, reduce ? 0 : 450);
    } catch {
      erroLogin('O login só funciona no site publicado.');
      $('#semLogin').hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  $('#semLogin').addEventListener('click', () => {
    sessao = {token: '', usuario: 'previa', nome: 'Prévia', papel: 'sem login', perfil: 'previa', exp: Date.now() + 36e5};
    desbloquear();
  });

  function comLeitor(cb) { cb(); }

  // ---------- relógio ----------
  const RAIO = {1: 176, 2: 154, 3: 132, 4: 110};
  const pt = (r, h) => { const a = h * 15 * Math.PI / 180; return [+(r * Math.sin(a)).toFixed(2), +(-r * Math.cos(a)).toFixed(2)]; };
  const arco = (r, h1, h2) => {
    const [x1, y1] = pt(r, h1), [x2, y2] = pt(r, h2);
    return `M ${x1} ${y1} A ${r} ${r} 0 ${(h2 - h1) * 15 > 180 ? 1 : 0} 1 ${x2} ${y2}`;
  };

  function montarRelogio(svg, {heroi = false} = {}) {
    let s = `<defs><linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4d8ef7"/><stop offset=".5" stop-color="#50e078"/><stop offset="1" stop-color="#8b6cff"/></linearGradient></defs>
      <circle class="face" r="190"/>`;
    for (let i = 0; i < 24; i++) {
      const major = i % 3 === 0;
      const [x1, y1] = pt(major ? 194 : 197, i), [x2, y2] = pt(203, i);
      s += `<line class="tick${major ? ' tick--major' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
      if (major) { const [x, y] = pt(222, i); s += `<text class="hr" x="${x}" y="${y}">${i}h</text>`; }
    }
    for (const b of BLOCOS) s += `<circle class="track" r="${RAIO[b.n]}"/>`;
    for (const b of BLOCOS) s += `<path class="ring" data-b="${b.n}" d="${arco(RAIO[b.n], b.ini, b.fim)}" pathLength="1"/>`;
    for (const b of BLOCOS) {
      const [x, y] = pt(RAIO[b.n], b.ini);
      s += `<circle class="rn" cx="${x}" cy="${y}" r="11"/><text class="rn-t" x="${x}" y="${y}">${b.n}</text>`;
    }
    const [mx, my] = pt(190, 27);
    s += `<circle class="pulse" cx="${mx}" cy="${my}" r="6"/><circle class="mark" cx="${mx}" cy="${my}" r="6"/>`;
    s += `<g class="hand" style="transform:rotate(${15 * 15}deg)"><line x1="0" y1="14" x2="0" y2="-180"/><circle cy="-180" r="5"/></g>
      <circle class="hub" r="7"/>
      <text class="c-time" y="46">15:00</text><text class="c-sub" y="78"></text>`;
    svg.innerHTML = s;
    if (heroi) svg.classList.add('dial--hero');
    const hand = $('.hand', svg), tTime = $('.c-time', svg), tSub = $('.c-sub', svg);
    return {
      svg, hand,
      set(h, sub, hora) {
        hand.style.transform = `rotate(${h * 15}deg)`;
        tTime.textContent = hora || relogio(h);
        tTime.style.fontSize = hora ? '30px' : '';
        tSub.textContent = sub || '';
      },
      bloco(n) { $$('.ring', svg).forEach(r => r.classList.toggle('is-on', Number(r.dataset.b) === n)); },
    };
  }

  function animarHeroi() {
    const d = montarRelogio($('#dialHero'), {heroi: true});
    const rings = $$('.ring', d.svg);
    const fim = () => { d.set(27, 'Josué sai'); $('#heroCap').classList.add('is-on'); };
    if (reduce) { fim(); return; }
    rings.forEach(r => { r.style.strokeDasharray = 1; r.style.strokeDashoffset = 1; });
    d.hand.style.transition = 'none';
    requestAnimationFrame(() => rings.forEach((r, i) => setTimeout(() => { r.style.strokeDashoffset = 0; }, 250 + i * 260)));
    const t0 = performance.now() + 400, dur = 2600;
    const ease = x => 1 - Math.pow(1 - x, 3);
    (function tick(now) {
      const k = Math.min(1, Math.max(0, (now - t0) / dur));
      const h = 15 + 12 * ease(k);
      d.set(Math.round(h * 4) / 4, '');
      if (k < 1) requestAnimationFrame(tick); else fim();
    })(performance.now());
  }

  // ---------- peças do fluxo ----------
  const chip = s => `<span class="st st--${s}"><i>${STATUS[s].icone}</i>${STATUS[s].rotulo}</span>`;
  const fonte = k => `<span class="src src--${FONTES[k].tipo}">${esc(FONTES[k].nome)}</span>`;
  const dor = d => `<span class="dor" tabindex="0" data-tip="${esc(d)} · ${esc(DORES[d])}">${d}</span>`;
  const nums = list => list ? `<div class="nums">${list.map(([v, l]) => `<div class="num"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>` : '';
  const ICON_OK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const ICON_NAO = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const ICON_DOT = '<svg width="22" height="14" viewBox="0 0 22 14" fill="none" stroke="#ff7d6e" stroke-width="2" stroke-linecap="round" stroke-dasharray="1 4"><path d="M1 12C6 1 15 1 21 7"/></svg>';

  function fbEtapa(id, pergunta = 'Isso acontece assim?') {
    return `<div class="fb" data-fb="${id}" data-kind="etapa">
      <span class="fb__q">${esc(pergunta)}</span>
      <button type="button" class="vb" data-voto="sim" aria-pressed="false">${ICON_OK}Faz sentido</button>
      <button type="button" class="vb" data-voto="nao" aria-pressed="false">${ICON_NAO}Não é bem assim</button>
      <button type="button" class="fb__com" data-acao="abrir" hidden>Comentar</button>
      <div class="fb__mais" hidden>
        <label class="campo"><span class="fb__rot">Quer acrescentar algo?</span><textarea rows="3" maxlength="2000"></textarea></label>
        <div class="fb__acoes"><button type="button" class="cta cta--sm" data-acao="enviar">Enviar comentário</button><span class="fb__salvo"></span></div>
      </div>
    </div>`;
  }

  function fbValidar(id, pergunta) {
    return `<div class="fb" data-fb="${id}" data-kind="validar">
      <div class="fb__mais">
        <label class="campo"><span>${esc(pergunta)}</span><textarea rows="3" maxlength="2000" placeholder="Se souber, conte aqui."></textarea></label>
        <div class="fb__acoes"><button type="button" class="cta cta--sm" data-acao="enviar">Enviar resposta</button>
          <button type="button" class="fb__com" data-acao="naosei">Não sei responder</button><span class="fb__salvo"></span></div>
      </div>
    </div>`;
  }

  function meta(e) {
    const f = (e.fontes || []).map(fonte).join('');
    const d = (e.dores || []).map(dor).join('');
    const t = e.terceiros ? '<span class="terceiros">Relato de terceiros: quem faz esta etapa ainda não foi entrevistado</span>' : '';
    return `<div class="meta"><span class="meta__l">De onde vem</span>${f}${d}${t}</div>`;
  }

  function cartao(e, {noFluxo = true} = {}) {
    const idAttr = noFluxo ? ` id="${e.id}"` : '';
    if (e.tipo === 'decisao') {
      return `<article class="item item--decisao" data-id="${e.id}" data-h="${e.h}" data-b="${e.b}"${idAttr}>
        <div class="card decisao"><div class="losango" aria-hidden="true"><i></i></div>
          <div><h3>${esc(e.titulo)}</h3>${nums(e.numeros)}
            <div class="ramos" style="margin-top:${e.numeros ? 14 : 0}px">
              <div class="ramo"><b>Sim</b>${esc(e.sim)}</div><div class="ramo"><b>Não</b>${esc(e.nao)}</div>
            </div>${e.fontes ? meta(e) : ''}</div></div></article>`;
    }
    if (e.tipo === 'validar') {
      return `<article class="item" data-s="confirmar" data-id="${e.id}" data-h="${e.h}" data-b="${e.b}"${idAttr}>
        <div class="card">
          <div class="card__top"><span class="card__quem">Bloco ${e.b}</span>${chip('confirmar')}<span class="conf__ok" data-ok="${e.id}" hidden>Respondido ✓</span></div>
          <h3>${esc(e.titulo)}</h3><p>${esc(e.texto)}</p>${meta(e)}${fbValidar(e.id, e.pergunta)}
        </div></article>`;
    }
    return `<article class="item" data-s="${e.status}" data-id="${e.id}" data-h="${e.h}" data-b="${e.b}"${idAttr}>
      <div class="card">
        <div class="card__top"><span class="card__hora">${esc(e.hora)}</span><span class="card__quem">· ${esc(e.quem)}</span>${chip(e.status)}</div>
        <h3>${esc(e.titulo)}</h3><p>${esc(e.texto)}</p>
        ${nums(e.numeros)}
        ${e.nota ? `<div class="nota"><b>Versões diferentes.</b> ${esc(e.nota)}</div>` : ''}
        ${e.detalhe ? `<p class="detalhe">${esc(e.detalhe)}</p>` : ''}
        ${e.efeito ? `<div class="efeito">${ICON_DOT}<div><b>Efeito colateral</b>${esc(e.efeito)}</div></div>` : ''}
        ${meta(e)}${fbEtapa(e.id)}
      </div></article>`;
  }

  function montarFluxo() {
    let s = '';
    for (const b of BLOCOS) {
      s += `<header class="cap" data-b="${b.n}"><span class="cap__n" aria-hidden="true">${pad(b.n)}</span>
        <h2>${esc(b.titulo)}</h2><span class="cap__faixa">${esc(b.faixa)}</span>
        <p>${esc(b.resumo)}</p><span class="cap__quem">Quem: ${esc(b.quem)}</span></header>`;
      for (const e of ETAPAS.filter(x => x.b === b.n)) {
        s += cartao(e);
        if (e.passa) s += `<div class="passa"><span>${esc(e.passa)}</span></div>`;
      }
    }
    $('#trilho').innerHTML = s;
  }

  function montarLegenda() {
    const txt = {
      ok: 'O que funciona hoje.',
      prob: 'Onde se perde tempo, mercadoria ou dinheiro.',
      contra: 'Duas pessoas contaram de jeitos diferentes, ou a fala não bate com a planilha.',
    };
    $('#legStatus').innerHTML = Object.keys(txt).map(k => `<li data-s="${k}">${chip(k)}<p>${txt[k]}</p></li>`).join('');
    $('#legDores').innerHTML = Object.entries(DORES).map(([k, v]) => {
      const primeira = ETAPAS.find(e => (e.dores || []).includes(k));
      return `<li><a class="dor" href="#${primeira ? primeira.id : 'noite'}">${k}</a><span>${esc(v)}</span></li>`;
    }).join('');
  }

  // ---------- vazamentos ----------
  function montarVazamentos() {
    const X = {1: 100, 2: 300, 3: 500, 4: 700, 5: 900};
    const nomes = {1: 'Pedidos', 2: 'CEASA', 3: 'Galpão', 4: 'Entrega', 5: 'Fechamento'};
    const caminhos = [
      'M 120 178 C 150 262, 250 262, 280 178',
      'M 245 122 C 222 46, 308 46, 290 122',
      'M 330 178 C 460 300, 760 300, 880 178',
      'M 690 122 C 640 2, 420 2, 350 122',
      'M 722 122 C 770 56, 850 56, 888 122',
    ];
    let s = `<line class="vz-base" x1="100" y1="150" x2="900" y2="150"/>`;
    s += caminhos.map((d, i) => `<path class="vz-arc" data-i="${i}" d="${d}"/>`).join('');
    for (let n = 1; n <= 5; n++) {
      s += `<g class="vz-node${n === 5 ? ' vz-node--fin' : ''}"><rect x="${X[n] - 72}" y="122" width="144" height="56" rx="16"/>
        <text x="${X[n]}" y="146" class="vz-n">${n === 5 ? 'fim do mês' : 'bloco ' + n}</text><text x="${X[n]}" y="166">${nomes[n]}</text></g>`;
    }
    s += '<g id="vzTags"></g>';
    const svg = $('#vazaSvg');
    svg.insertAdjacentHTML('beforeend', s);
    $('#vzTags').innerHTML = $$('.vz-arc', svg).map((p, i) => {
      const m = p.getPointAtLength(p.getTotalLength() / 2);
      return `<g class="vz-tag"><circle cx="${m.x}" cy="${m.y}" r="13"/><text x="${m.x}" y="${m.y}">${i + 1}</text></g>`;
    }).join('');
    $('#vazaList').innerHTML = VAZAMENTOS.map((v, i) => `<li><a href="#${v.etapa}" data-i="${i}"><i>${i + 1}</i><span>${esc(v.texto)}</span></a></li>`).join('');
    const hot = (i, on) => { const p = $(`.vz-arc[data-i="${i}"]`, svg); if (p) p.classList.toggle('is-hot', on); };
    $('#vazaList').addEventListener('mouseover', e => { const a = e.target.closest('a'); if (a) hot(a.dataset.i, true); });
    $('#vazaList').addEventListener('mouseout', e => { const a = e.target.closest('a'); if (a) hot(a.dataset.i, false); });
    $('#vazaList').addEventListener('focusin', e => { const a = e.target.closest('a'); if (a) hot(a.dataset.i, true); });
    $('#vazaList').addEventListener('focusout', e => { const a = e.target.closest('a'); if (a) hot(a.dataset.i, false); });
  }

  // ---------- gráficos ----------
  function barras(el, campo, {mudo} = {}) {
    const max = Math.max(...FAIXAS.map(f => f[campo])) * 1.12;
    $('.chart__plot', el).innerHTML = FAIXAS.map((f, i) => {
      const tip = `${f.faixa}: ${f.pedidos.toLocaleString('pt-BR')} pedidos (${pct(f.pct)} do total) · ${pct(f.falha)} com falta ou troca`;
      return `<div class="col" tabindex="0" data-tip="${esc(tip)}"><span class="col__v">${pct(f[campo])}</span>
        <div class="col__bar${mudo && mudo(i) ? ' is-mute' : ''}" style="height:${(f[campo] / max * 100).toFixed(1)}%;transition-delay:${i * 90}ms"></div></div>`;
    }).join('');
    el.insertAdjacentHTML('beforeend', `<div class="chart__x">${FAIXAS.map(f => `<span>${f.faixa}</span>`).join('')}</div>`);
  }

  function montarAchado() {
    barras($('#chartChegada'), 'pct');
    barras($('#chartFalha'), 'falha', {mudo: i => i < 3});
    $('#tabFaixas tbody').innerHTML = FAIXAS.map(f =>
      `<tr><td>${f.faixa}</td><td>${f.pedidos.toLocaleString('pt-BR')}</td><td>${pct(f.pct)}</td><td>${pct(f.falha)}</td></tr>`).join('');
    const ESC = 300;
    $('#money').innerHTML = `
      <div class="mrow"><div class="mrow__l"><b>~R$ 62 mil</b>Lucro líquido do mês</div>
        <div class="mtrack"><div class="mseg mseg--lucro" data-w="${62 / ESC * 100}"></div></div></div>
      <div class="mrow"><div class="mrow__l"><b>~R$ 290 mil</b>Perda + abatimentos</div>
        <div class="mtrack"><div class="mseg mseg--perda" data-w="${234 / ESC * 100}"></div><div class="mseg mseg--abat" data-w="${57 / ESC * 100}"></div></div></div>
      <div class="mleg"><span><i style="background:#d6ddd8"></i>Lucro líquido (~2%)</span><span><i style="background:var(--blue)"></i>Perda de mercadoria · ~R$ 234 mil</span><span><i style="background:var(--violet-t)"></i>Abatimentos · ~R$ 57 mil</span></div>
      <p class="mx">Perdas e descontos somam cerca de <b>4,5×</b> o lucro do mês.</p>`;
    $('#fbAchado').innerHTML = `<h3>Esses números batem com o que vocês veem no dia a dia?</h3>${fbEtapa('achado', 'Sua leitura:')}`;
  }

  // ---------- votos e respostas ----------
  function pintar(id) {
    const v = st.votos[id] || {};
    $$(`[data-fb="${id}"]`).forEach(fb => {
      $$('.vb', fb).forEach(b => b.setAttribute('aria-pressed', b.dataset.voto === v.voto));
      const com = $('[data-acao="abrir"]', fb);
      if (com) com.hidden = v.voto !== 'sim' || !$('.fb__mais', fb).hidden;
      const rot = $('.fb__rot', fb);
      if (rot) rot.textContent = v.voto === 'nao' ? 'O que acontece de verdade?' : 'Quer acrescentar algo?';
      const ta = $('textarea', fb);
      if (ta && !ta.value && (v.comentario || st.respostas[id])) ta.value = v.comentario || st.respostas[id];
      const salvo = $('.fb__salvo', fb);
      if (salvo && (v.enviado || st.respostas[id])) salvo.textContent = 'Enviado ✓';
    });
    const ok = $$(`[data-ok="${id}"]`);
    ok.forEach(o => { o.hidden = !st.respostas[id]; });
    progresso();
  }

  function progresso() {
    const feitos = avaliaveis.filter(e => st.votos[e.id] && st.votos[e.id].voto).length;
    $('#pnProg').textContent = `Você avaliou ${feitos} de ${avaliaveis.length} etapas`;
    $('#pnBar').style.width = `${feitos / avaliaveis.length * 100}%`;
    const sim = avaliaveis.filter(e => (st.votos[e.id] || {}).voto === 'sim').length;
    const nao = avaliaveis.filter(e => (st.votos[e.id] || {}).voto === 'nao').length;
    $('#fimResumo').textContent = feitos
      ? `Até aqui você marcou ${sim} ${sim === 1 ? 'etapa' : 'etapas'} como “faz sentido” e ${nao} como “não é bem assim”.`
      : 'Você ainda não avaliou nenhuma etapa. Pode mandar só a opinião geral, se preferir.';
  }

  document.addEventListener('click', e => {
    const fb = e.target.closest('.fb');
    if (!fb) return;
    const id = fb.dataset.fb, kind = fb.dataset.kind;
    const vb = e.target.closest('.vb');
    const acao = e.target.closest('[data-acao]')?.dataset.acao;

    if (vb) {
      const voto = vb.dataset.voto;
      comLeitor(() => {
        st.votos[id] = {...st.votos[id], voto};
        salvar();
        const mais = $('.fb__mais', fb);
        if (voto === 'nao') { mais.hidden = false; $('textarea', mais).focus(); }
        pintar(id);
        enviar({tipo: 'etapa', etapa: id, voto});
      });
      return;
    }
    if (acao === 'abrir') {
      $('.fb__mais', fb).hidden = false;
      e.target.hidden = true;
      $('textarea', fb).focus();
      return;
    }
    if (acao === 'enviar' || acao === 'naosei') {
      const ta = $('textarea', fb);
      const comentario = acao === 'naosei' ? 'Não sei responder' : ta.value.trim();
      if (!comentario) { ta.focus(); toast('Escreva algo antes de enviar.'); return; }
      comLeitor(async () => {
        if (kind === 'validar') st.respostas[id] = comentario;
        else st.votos[id] = {...st.votos[id], comentario};
        salvar();
        const ok = await enviar({tipo: kind, etapa: id, voto: kind === 'etapa' ? (st.votos[id] || {}).voto || null : null, comentario});
        if (kind === 'etapa') { st.votos[id].enviado = true; salvar(); }
        $$(`[data-fb="${id}"] .fb__salvo`).forEach(s => { s.textContent = ok ? 'Enviado ✓' : 'Guardado ✓'; });
        $$(`[data-fb="${id}"] textarea`).forEach(t => { t.value = comentario === 'Não sei responder' ? '' : comentario; });
        pintar(id);
      });
    }
  });

  $('#geral').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.currentTarget;
    const voto = f.voto.value || null;
    const comentario = f.comentario.value.trim();
    if (!voto && !comentario) { toast('Escolha uma opção ou escreva um comentário.'); return; }
    comLeitor(async () => {
      await enviar({tipo: 'geral', etapa: 'geral', voto, comentario});
      $('#fimOk').hidden = false;
    });
  });

  // ---------- rolagem ----------
  function observar() {
    const dial = montarRelogio($('#dialNoite'));
    const mini = $('#mini');
    const vistos = new IntersectionObserver(es => es.forEach(x => {
      if (x.isIntersecting) { x.target.classList.add('is-seen'); $$('.num b', x.target).forEach(contar); vistos.unobserve(x.target); }
    }), {threshold: .15});

    const rev = new IntersectionObserver(es => es.forEach(x => {
      if (x.isIntersecting) { x.target.classList.add('is-in'); rev.unobserve(x.target); }
    }), {threshold: .12});
    $$('[data-rev]').forEach(el => rev.observe(el));
    $$('#trilho .item').forEach(i => vistos.observe(i));

    const caps = new IntersectionObserver(es => es.forEach(x => {
      if (x.isIntersecting) x.target.classList.add('is-on');
    }), {threshold: .5});
    $$('.cap').forEach(c => caps.observe(c));

    let ativo = null;
    const ativar = el => {
      if (el === ativo) return;
      if (ativo) ativo.classList.remove('is-active');
      ativo = el; el.classList.add('is-active');
      const e = byId[el.dataset.id], b = BLOCOS[e.b - 1];
      const fimMes = e.hora === 'fim do mês';
      dial.set(e.h, 'Bloco ' + b.n, fimMes ? 'fim do mês' : null);
      dial.bloco(b.n);
      $('#pnN').textContent = pad(b.n);
      $('#pnTitulo').textContent = b.titulo;
      $('#pnFaixa').textContent = b.faixa;
      $('#pnQuem').textContent = 'Quem: ' + b.quem;
      $('#miniHora').textContent = fimMes ? 'mês' : relogio(e.h);
      $('#miniBloco').textContent = 'Bloco ' + b.n;
    };
    const centro = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) ativar(x.target); }),
      {rootMargin: '-45% 0px -50% 0px'});
    $$('#trilho .item').forEach(i => centro.observe(i));
    ativar($('#trilho .item'));

    new IntersectionObserver(es => es.forEach(x => mini.classList.toggle('is-on', x.isIntersecting)), {threshold: 0})
      .observe($('#trilho'));

    const graf = new IntersectionObserver(es => es.forEach(x => {
      if (!x.isIntersecting) return;
      x.target.classList.add('is-drawn');
      $$('.mseg', x.target).forEach(m => { m.style.width = m.dataset.w + '%'; });
      graf.unobserve(x.target);
    }), {threshold: .3});
    $$('.chart__plot').forEach(c => graf.observe(c));
    graf.observe($('#money'));
  }

  // ---------- dica ----------
  const tip = $('#tip');
  const mostrar = el => {
    tip.textContent = el.dataset.tip;
    tip.hidden = false;
    const r = el.getBoundingClientRect(), t = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2)) + 'px';
    tip.style.top = (r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8) + 'px';
  };
  document.addEventListener('mouseover', e => { const el = e.target.closest('[data-tip]'); if (el) mostrar(el); });
  document.addEventListener('mouseout', e => { if (e.target.closest('[data-tip]')) tip.hidden = true; });
  document.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el) mostrar(el); });
  document.addEventListener('focusout', () => { tip.hidden = true; });
  addEventListener('scroll', () => { tip.hidden = true; }, {passive: true});

  // ---------- respostas da equipe ----------
  function rota() {
    if (!sessao) return;
    const resp = location.hash === '#respostas';
    $('#respostas').hidden = !resp;
    $('#app').hidden = resp;
    $('#btnResp').hidden = !ehAdmin() || resp;
    $('#btnFluxo').hidden = !resp;
    $('#chaveForm').hidden = ehAdmin();
    if (!resp) return;
    $('#aviso').hidden = true;
    scrollTo(0, 0);
    if (ehAdmin()) carregarRespostas(); else $('#chave').focus();
  }

  async function carregarRespostas(chave) {
    const msg = $('#respMsg');
    msg.textContent = 'Buscando…';
    try {
      const headers = ehAdmin() ? {Authorization: 'Bearer ' + sessao.token} : {};
      const q = chave ? '?chave=' + encodeURIComponent(chave) : '';
      const r = await fetch('api/feedback' + q, {cache: 'no-store', headers});
      if (r.status === 401) { msg.textContent = ehAdmin() ? 'Sua sessão expirou. Saia e entre de novo.' : 'Chave incorreta.'; return; }
      const j = await r.json();
      if (!j.ok) { msg.textContent = 'O banco não respondeu: ' + (j.reason || r.status); return; }
      corteAtual = j.corte || null;
      ocultos = j.ocultos || 0;
      mostrarRespostas(j.itens || []);
    } catch { msg.textContent = 'Não foi possível falar com o servidor. Esta tela só funciona no site publicado.'; }
  }
  addEventListener('hashchange', rota);

  let corteAtual = null, ocultos = 0;

  async function acaoAdmin(acao) {
    const r = await fetch('api/admin', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + sessao.token}, body: JSON.stringify({acao})});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.reason || String(r.status));
    return j;
  }

  function barraZerar() {
    if (!ehAdmin()) return '';
    const quando = corteAtual ? new Date(corteAtual).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'}) : '';
    const info = corteAtual
      ? `Contando respostas desde <b>${esc(quando)}</b>.${ocultos ? ` ${ocultos} ${ocultos === 1 ? 'resposta anterior está guardada' : 'respostas anteriores estão guardadas'}, fora da planilha.` : ''}`
      : 'Contando todas as respostas recebidas.';
    return `<div class="zerar">
      <p class="zerar__info">${info}</p>
      <div class="zerar__acoes">
        <button class="topbtn topbtn--perigo" id="zerar" type="button">Zerar respostas</button>
        ${corteAtual ? '<button class="link" id="desfazer" type="button">Trazer de volta as respostas anteriores</button>' : ''}
      </div>
      <div class="zerar__confirma" id="zerarConfirma" hidden>
        <p><b>Zerar agora?</b> A tela e a planilha passam a contar só as respostas que chegarem a partir deste momento. As antigas não são apagadas: dá para trazê-las de volta depois.</p>
        <div class="zerar__acoes"><button class="cta cta--sm cta--perigo" id="zerarSim" type="button">Sim, zerar</button><button class="link" id="zerarNao" type="button">Cancelar</button></div>
      </div>
    </div>`;
  }

  document.addEventListener('click', async e => {
    const id = e.target.closest('button')?.id;
    if (id === 'zerar') { $('#zerarConfirma').hidden = false; $('#zerarSim').focus(); }
    if (id === 'zerarNao') $('#zerarConfirma').hidden = true;
    if (id !== 'zerarSim' && id !== 'desfazer') return;
    e.target.disabled = true;
    try {
      const j = await acaoAdmin(id === 'zerarSim' ? 'zerar' : 'desfazer');
      if (j.corte) limparLocal(j.corte); else st.corte = null;
      salvar();
      toast(id === 'zerarSim' ? 'Respostas zeradas. A contagem recomeça agora.' : 'As respostas anteriores voltaram.');
      carregarRespostas();
    } catch (err) {
      toast('Não deu certo: ' + err.message);
      e.target.disabled = false;
    }
  });

  $('#chaveForm').addEventListener('submit', e => {
    e.preventDefault();
    carregarRespostas($('#chave').value);
  });

  let todos = [];
  function mostrarRespostas(lista) {
    todos = lista;
    const rodadas = [...new Set(lista.map(i => i.rodada || 'sem-rodada'))];
    const atual = $('#rodadaSel') ? $('#rodadaSel').value : (rodadas.includes(RODADA) ? RODADA : rodadas[0]);
    desenharRespostas(lista.filter(i => (i.rodada || 'sem-rodada') === atual), rodadas, atual);
  }

  function desenharRespostas(itens, rodadas, atual) {
    const quem = i => esc(i.leitor && i.leitor.nome ? i.leitor.nome + (i.leitor.papel ? ' · ' + i.leitor.papel : '') : 'Sem nome');
    const quando = i => i.em ? new Date(i.em).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'}) : '';
    const ultimoVoto = {};
    for (const i of itens) if (i.voto && !ultimoVoto[i.sessao + i.etapa]) ultimoVoto[i.sessao + i.etapa] = i; // a lista vem da mais nova para a mais antiga
    const votos = Object.values(ultimoVoto);
    const coms = itens.filter(i => i.comentario);
    const pessoas = new Set(itens.map(i => i.sessao)).size;
    const cont = id => {
      const v = votos.filter(x => x.etapa === id);
      return {s: v.filter(x => x.voto === 'sim').length, n: v.filter(x => x.voto === 'nao').length, p: v.filter(x => x.voto === 'parcial').length};
    };
    const comentarios = id => coms.filter(c => c.etapa === id).map(c => `<p class="rcom"><small>${quem(c)} · ${quando(c)}</small>${esc(c.comentario)}</p>`).join('');
    const linha = (id, titulo, rot) => {
      const c = cont(id), cm = comentarios(id), temVoto = c.s || c.n || c.p;
      if (!temVoto && !cm) return '';
      const placar = temVoto ? `<div class="rcont"><span class="s">✓ ${c.s}</span><span class="n">✕ ${c.n}</span>${c.p ? `<span class="p">~ ${c.p}</span>` : ''}</div>` : '';
      return `<div class="ritem"><h3>${esc(titulo)} <small>${esc(rot)}</small></h3>${placar}${cm}</div>`;
    };
    let s = `<div class="rs"><div><b>${pessoas}</b><span>${pessoas === 1 ? 'pessoa' : 'pessoas'}</span></div><div><b>${votos.filter(v => v.voto === 'sim').length}</b><span>“faz sentido”</span></div>
      <div><b>${votos.filter(v => v.voto === 'nao').length}</b><span>“não é bem assim”</span></div><div><b>${coms.length}</b><span>comentários e respostas</span></div></div>
      <div class="resp__baixar"><button class="cta cta--sm" id="baixar" type="button">Baixar planilha (.xlsx)</button>
      <button class="link" id="baixarJson" type="button">ou em JSON</button></div>`;
    s += `<div class="rgrupo"><h2>Visão geral</h2>${linha('geral', 'O fluxo representa a Colheita?', '') || '<p class="resp__msg">Sem respostas ainda.</p>'}${linha('achado', 'Gráficos de pedidos e faltas', 'gráficos')}</div>`;
    for (const b of BLOCOS) {
      const ls = ETAPAS.filter(e => e.b === b.n && e.tipo !== 'decisao').map(e => linha(e.id, e.titulo, e.tipo === 'validar' ? 'a confirmar' : e.id)).join('');
      s += `<div class="rgrupo"><h2>Bloco ${b.n} · ${esc(b.titulo)}</h2>${ls || '<p class="resp__msg">Sem respostas neste bloco.</p>'}</div>`;
    }
    const sel = `<label class="resp__rod">Rodada <select id="rodadaSel">${rodadas.map(r => `<option${r === atual ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></label>`;
    $('#respMsg').textContent = `${itens.length} registros nesta rodada.`;
    $('#respLista').innerHTML = barraZerar() + (rodadas.length ? sel : '') + s;
    $('#rodadaSel') && $('#rodadaSel').addEventListener('change', () => mostrarRespostas(todos));
    const nome = `respostas-asis-colheita-${atual}`;
    $('#baixar').addEventListener('click', () => baixarPlanilha(itens, votos, nome));
    $('#baixarJson').addEventListener('click', () => baixar(new Blob([JSON.stringify(itens, null, 2)], {type: 'application/json'}), nome + '.json'));
  }


  function baixar(blob, nome) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  const VOTO = {sim: 'Faz sentido', nao: 'Não é bem assim', parcial: 'Em parte'};
  const TIPO = {etapa: 'Etapa', validar: 'A confirmar', geral: 'Avaliação geral'};
  const tituloDe = id => id === 'geral' ? 'O fluxo representa a Colheita?' : id === 'achado' ? 'Gráficos de pedidos e faltas' : (byId[id] ? byId[id].titulo : id);
  const blocoDe = id => byId[id] ? `Bloco ${byId[id].b} · ${BLOCOS[byId[id].b - 1].titulo}` : 'Visão geral';

  function linhasPlanilha(itens, votos) {
    const respostas = [...itens].reverse().map(i => ({
      'Data e hora': i.em ? new Date(i.em).toLocaleString('pt-BR') : '',
      'Pessoa': i.leitor && i.leitor.nome || 'Sem nome',
      'Função': i.leitor && i.leitor.papel || '',
      'Bloco': blocoDe(i.etapa),
      'Etapa': tituloDe(i.etapa),
      'Código': i.etapa,
      'Tipo': TIPO[i.tipo] || i.tipo,
      'Voto': VOTO[i.voto] || '',
      'Comentário': i.comentario || '',
      'Rodada': i.rodada || '',
    }));
    const ids = ['geral', 'achado', ...ETAPAS.filter(e => e.tipo !== 'decisao').map(e => e.id)];
    const resumo = ids.map(id => {
      const v = votos.filter(x => x.etapa === id);
      return {
        'Bloco': blocoDe(id), 'Etapa': tituloDe(id), 'Código': id,
        'Faz sentido': v.filter(x => x.voto === 'sim').length,
        'Não é bem assim': v.filter(x => x.voto === 'nao').length,
        'Em parte': v.filter(x => x.voto === 'parcial').length,
        'Comentários': itens.filter(x => x.etapa === id && x.comentario).length,
      };
    }).filter(r => r['Faz sentido'] + r['Não é bem assim'] + r['Em parte'] + r['Comentários'] > 0);
    return {respostas, resumo};
  }

  let xlsxPronto = null;
  const carregarXlsx = () => xlsxPronto || (xlsxPronto = new Promise((ok, erro) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    sc.onload = () => ok(window.XLSX);
    sc.onerror = () => { xlsxPronto = null; erro(new Error('xlsx')); };
    document.head.appendChild(sc);
  }));

  async function baixarPlanilha(itens, votos, nome) {
    const {respostas, resumo} = linhasPlanilha(itens, votos);
    const btn = $('#baixar');
    btn.disabled = true;
    try {
      const X = await carregarXlsx();
      const wb = X.utils.book_new();
      const aba = (linhas, cab, larguras) => {
        const ws = X.utils.json_to_sheet(linhas, {header: cab});
        ws['!cols'] = larguras.map(w => ({wch: w}));
        return ws;
      };
      X.utils.book_append_sheet(wb, aba(resumo, ['Bloco', 'Etapa', 'Código', 'Faz sentido', 'Não é bem assim', 'Em parte', 'Comentários'], [34, 46, 9, 12, 16, 10, 12]), 'Resumo por etapa');
      X.utils.book_append_sheet(wb, aba(respostas, ['Data e hora', 'Pessoa', 'Função', 'Bloco', 'Etapa', 'Código', 'Tipo', 'Voto', 'Comentário', 'Rodada'], [19, 14, 14, 34, 46, 9, 15, 17, 70, 10]), 'Todas as respostas');
      X.writeFile(wb, nome + '.xlsx');
    } catch {
      const cab = Object.keys(respostas[0] || {'Data e hora': ''});
      const cel = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = [cab.map(cel).join(';'), ...respostas.map(r => cab.map(c => cel(r[c])).join(';'))].join('\r\n');
      baixar(new Blob(['\ufeff' + csv], {type: 'text/csv;charset=utf-8'}), nome + '.csv');
      toast('Baixei em CSV, que também abre no Excel.');
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- números que contam ----------
  function contar(el) {
    const m = el.textContent.match(/^(\D*)(\d+)(?:,(\d+))?(.*)$/);
    if (reduce || !m || el.dataset.contou) return;
    el.dataset.contou = '1';
    const [, pre, int, dec, pos] = m;
    const alvo = Number(int + '.' + (dec || '0')), casas = dec ? dec.length : 0;
    const t0 = performance.now(), dur = 900;
    (function passo(now) {
      const k = Math.min(1, (now - t0) / dur), v = alvo * (1 - Math.pow(1 - k, 3));
      el.textContent = pre + v.toFixed(casas).replace('.', ',') + pos;
      if (k < 1) requestAnimationFrame(passo);
    })(t0);
  }

  // ---------- luz que segue o mouse e barra de progresso ----------
  document.addEventListener('pointermove', e => {
    const c = e.target.closest('.card, .ler__status li, .ler__box, .chart, .dinheiro');
    if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, {passive: true});

  let progPend = false;
  addEventListener('scroll', () => {
    if (progPend) return;
    progPend = true;
    requestAnimationFrame(() => {
      const h = document.documentElement;
      $('#prog').style.transform = `scaleX(${h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)})`;
      progPend = false;
    });
  }, {passive: true});


  // ---------- abertura com a logo ----------
  function abertura(depois) {
    const el = $('#intro');
    if (reduce) { el.remove(); return depois(); }
    let feito = false;
    const fim = () => {
      if (feito) return;
      feito = true;
      el.classList.add('is-out');
      depois();
      setTimeout(() => el.remove(), 700);
    };
    el.hidden = false;
    el.addEventListener('click', fim);
    addEventListener('keydown', fim, {once: true});
    setTimeout(fim, 3700);
  }

  // ---------- início ----------
  montarLegenda();
  montarFluxo();
  montarVazamentos();
  montarAchado();
  Object.keys({...st.votos, ...st.respostas}).forEach(pintar);
  progresso();
  $('#rascunho').hidden = RODADA === 'cliente';
  observar();
  ping();
  if (sessao) { $('#intro').remove(); desbloquear(); }
  else {
    rotuloLeitor();
    $('#entrada').hidden = true;
    abertura(() => { $('#entrada').hidden = false; });
  }
})();
