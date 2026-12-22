// Macaco com SOBREVIVÊNCIA e habilidades: toques reais por CDP; oráculos a cada quadro.
// node macaco.mjs <semente> <segundos> <relogio 1|10|60> <idade em dias> <dieta>
import { abrir, save, leve } from './base.mjs';
const T0 = Date.now(), sem = +(process.argv[2] ?? 42), LIM = +(process.argv[3] ?? 100) * 1000, REL = process.argv[4] ?? '10', IDADE = +(process.argv[5] ?? 1), DIETA = process.argv[6] ?? 'onivora', DIA = +(process.argv[7] ?? 9);
let st = sem * 7919 + 17 + +REL + IDADE; const R = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; }, RI = (a, b) => a + R() * (b - a), E = (l) => l[Math.floor(R() * l.length)];
const W = 300, H = 600;
const j = await abrir({ semente: sem, largura: W, altura: H, pref: { 'galapago-dieta': DIETA, 'galapago-relogio-teste': REL, 'galapago-vida-v1': save(sem, { fome: .5, sede: .5, sono: .5 }, { idadeDias: IDADE, luas: Math.floor(IDADE / 7) }, {}, DIA * 86400 + RI(0, 24) * 3600) } });
const instalar = () => j.ev(() => {
  const g = __GALAPAGO__, m = window.M = { v: [], q: 0, t: 0, hist: [], cont: {}, visto: {}, dedo: 0 };
  const V = (t, d) => { const k = m.visto[t] ??= { n: 0, u: -1e9 }; k.n++; if (m.t - k.u < 8 || k.n > 40) return; k.u = m.t; m.v.push([t, +m.t.toFixed(1), d]); };
  let est = S(), estT = 0, ant = null, solidoS = 0, desde = '', rotaJan = [], semMov = 0, vidaAnt = est.vida, bebeS = 0, presoS = {}, ultBote = -9, marca = null;
  g.scene.traverse((o) => { if (o.isMesh && o.renderOrder === 6 && o.geometry.type === 'RingGeometry') marca = o; });
  window.painel = () => document.getElementById('relatorio').hidden === false; window.morte = () => document.getElementById('morte').hidden === false;
  const dseg = (p, c) => { const ax = c.b.x - c.a.x, ay = c.b.y - c.a.y, l = ax * ax + ay * ay, t = l < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - c.a.x) * ax + (p.y - c.a.y) * ay) / l)); return Math.hypot(p.x - c.a.x - ax * t, p.y - c.a.y - ay * t); };
  m.quadro = (dt) => { __caca.quadro(dt); const s = dt / 1000; m.t += s; m.q++; const c = g.corpo; if (!c) return;
    const [x, z] = P(), pa = painel(), mo = morte(), av = aviso();
    if (![x, z, c.z, g.rig.yaw].every(Number.isFinite)) V('NAN', {});
    if (c._bote || c.noAr()) ultBote = m.t;
    estT += s; let novo = false; if (estT >= .25) { estT = 0; est = S(); novo = true; } m.est = est;
    if (mo) { ant = { x, z }; vidaAnt = 0; return; }
    // 1. dentro de solido
    if (!c.noAr() && c._religado) { let q = null; const lim = c.limitesContato(); for (const k of c._religado.col.perto(c.pos, c.pos, 8)) { if (k.tipo === 'arvore' && k.celula && g.mundo.bloqueio(k.celula, 'superficie') !== 'objeto') continue; if (k.tipo !== 'arvore' && k.altura <= Math.max(lim.passaPorCima, .15)) continue; if (k.ponte) continue; const d = dseg(c.pos, k); if (d < k.raio * .9 && k.raio > 2) q = [k.tipo, +(d / 32).toFixed(2), +(k.raio / 32).toFixed(2), +k.altura.toFixed(2)]; }
      if (q) { if (!solidoS) desde = m.t - ultBote < .2 ? 'pouso' : 'chao:' + (c.emRota() ? 'rota' : c.autonomia) + (c.atordoado() ? ':golpe' : ''); solidoS += s; if (solidoS > .5) V('SOLIDO:' + desde, { q, solidoS: +solidoS.toFixed(1), x, z }); } else solidoS = 0; }
    // 2. rota viva sem avancar 5 s
    const motivo = pa || c.atordoado() || c.carregando() || c._pausaT > 0 || c.hesitarS > 0 || c.bloqueio.quieta;
    if (c.emRota() && !motivo && !m.dedo) { rotaJan.push([x, z, s]); let t = 0; for (const p of rotaJan) t += p[2]; while (t > 5) { t -= rotaJan[0][2]; rotaJan.shift(); if (t <= 5) { const dx = Math.max(...rotaJan.map((p) => p[0])) - Math.min(...rotaJan.map((p) => p[0])), dz = Math.max(...rotaJan.map((p) => p[1])) - Math.min(...rotaJan.map((p) => p[1])); if (Math.hypot(dx, dz) < .4) { V('ROTA_PRESA', { x, z, barr: c._barrado, sobra: +((c.totalRota - c.rotaT) / 32).toFixed(1), ida: !!est.ida, abr: !!est.abrigo, bloq: g.mundo.bloqueio(g.mundo.celulaDe(c.pos), 'superficie'), incl: +g.mundo.inclinacaoNo(c.pos).toFixed(0), prof: +g.profundidadeAgua(x, z).toFixed(2), desl: c._deslizeC?.tipo, vel: +c.velocidadeBase().toFixed(0), av }); rotaJan = []; } } } } else rotaJan = [];
    // 3. pose de andar sem sair do lugar, sem rota
    const mov = ant ? Math.hypot(x - ant.x, z - ant.z) / s : 0; if (ant && mov > 25 && !m.salto) V('VEL', { mov: +mov.toFixed(1), noAr: c.noAr(), at: c.atordoado() }); ant = { x, z };
    if (c.emDeslocamento() && !c.emRota() && mov < .02 && !pa) { semMov += s; if (semMov > 1.5) V('ANDA_PARADA', { aut: c.autonomia, iner: c._inerciaT, pers: c._perseguindo, quieta: c.bloqueio.quieta, av }); } else semMov = 0;
    // 4. vida caindo sem causa
    if (novo && est.vida < vidaAnt - 1e-4 && !est.icones.length && est.fome > 0 && est.sede > 0 && est.sono > 0 && !est.apagada && !m.zero && !(m.t - (m.golpeT ?? -9) < 1)) V('VIDA_SEM_CAUSA', { de: vidaAnt, para: est.vida, cac: est.perigo?.cacadores, inv: c._invencivelT, dorm: est.dormindo, av }); if (novo) { vidaAnt = est.vida; m.zero = est.fome <= 0 || est.sede <= 0 || est.sono <= 0 || est.icones.length; }
    if (c.atordoado() || c._invencivelT > 0) m.golpeT = m.t;
    // 5. estados presos
    const P5 = { atordoado: [c.atordoado(), 1.2], carga: [c.carregando(), 2.5], pausa: [c._pausaT > 0, 1], ataque: [c.ataque !== '', 1.5], ar: [c.noAr(), 1.5], hesita: [c.hesitarS > 0 && !c.bloqueio.quieta, 3], persegue: [c._perseguindo, 4], bebeCheia: [av === 'SEDE MATADA', 4], abrigo: [av.startsWith('EXAUSTA') && !av.includes('ACORDA'), 14], sprint: [c._sprint && !c.emRota(), 1] };
    for (const k in P5) { if (P5[k][0]) { presoS[k] = (presoS[k] ?? 0) + s; if (presoS[k] > P5[k][1]) V('ESTADO:' + k, { s: +presoS[k].toFixed(1), av, pa }); } else presoS[k] = 0; }
    // 6. marca e anel
    if (marca && marca.visible) { const id = c.marcaId; if (!id) V('ANEL_SEM_MARCA', {}); const b = id === 'bicho:presa' ? est.perigo?.presa : null; const al = g.alvos.find((a) => a.id === id); if (id && !id.startsWith('comida') && !al) { m.semAlvo = (m.semAlvo ?? 0) + s; if (m.semAlvo > .5) V('MARCA_SEM_ALVO', { id }); } else m.semAlvo = 0; if (al) { const ax = g.origem.x + al.pos.x / 32, az = g.origem.y + al.pos.y / 32, d = Math.hypot(marca.position.x - ax, marca.position.z - az); if (d > 1) V('ANEL_LONGE', { d, id }); } }
    if (av && !pa && est.apagada === false && av.includes('APAGADA')) V('AVISO', { av });
    // 7. a camera perde a criatura
    const [tx, ty] = telaDe(x, z); if (tx < 0 || ty < 0 || tx > innerWidth || ty > innerHeight) { m.foraS = (m.foraS ?? 0) + s; if (m.foraS > 2) V('FORA_DA_TELA', { tx: tx | 0, ty: ty | 0, rota: c.emRota() }); } else m.foraS = 0;
    const wy = g.world.wolf.root.position; if (Math.hypot(wy.x - x, wy.z - z) > .5) V('DESENHO_LONGE', {});
  };
  m.passar = async (ms, dt) => { let k = 0; for (let s = 0; s < ms - 1e-6; s += dt) { m.quadro(dt); if (++k % 6 === 0) await new Promise((r) => setTimeout(r, 0)); } return m.v.splice(0); };
});
await j.passar(100); await instalar();
const hist = [], total = {}; let base = 0;
const passar = async (ms, dt = E([16.7, 16.7, 25, 33.3, 33.3, 50])) => { let v; try { v = await j.ev(([a, b]) => M.passar(a, b), [ms, dt]); } catch (e) { if (/context|navigation/i.test(e.message)) return 'nav'; throw e; } for (const [t, q, d] of v) { total[t] = (total[t] ?? 0) + 1; if (total[t] <= 5) console.log(`!! ${t} t${q} [${hist.slice(-6).join(' | ')}]`, JSON.stringify(d, (k, x) => typeof x === 'number' ? +x.toFixed(2) : x)); } };
const dedos = new Map(); let prox = 1; const lst = () => [...dedos].map(([id, p]) => [p[0], p[1], id]);
const Pt = () => [RI(20, W - 20), RI(130, H - 30)];
const desce = async (p = Pt()) => { const id = prox = prox % 80 + 1; dedos.set(id, [...p]); await j.toque('touchStart', lst()); await j.ev((n) => { M.dedo = n; }, dedos.size); return id; };
const sobe = async (id) => { const p = dedos.get(id); if (!p) return; dedos.delete(id); await j.toque('touchEnd', [[p[0], p[1], id]]); await j.ev((n) => { M.dedo = n; }, dedos.size); };
const arrasta = async (id, n, dx, dy, ms = 33) => { for (let i = 0; i < n; i++) { const p = dedos.get(id); if (!p) return; p[0] = Math.min(W - 3, Math.max(3, p[0] + dx + RI(-3, 3))); p[1] = Math.min(H - 3, Math.max(110, p[1] + dy + RI(-3, 3))); await j.toque('touchMove', lst()); await passar(ms, 16.7); } };
const tap = async (p) => { const id = await desce([Math.max(5, Math.min(W - 5, p[0])), Math.max(100, Math.min(H - 5, p[1]))]); await passar(50, 16.7); await sobe(id); };
const alvo = (q) => j.ev((q) => { const s = S(), b = q === 'presa' ? s.perigo?.presa : q === 'ela' ? { x: P()[0], z: P()[1] } : s.perigo?.cacadores?.[q]; return b && b.estado !== 'ausente' && b.x !== undefined ? telaDe(b.x, b.z) : null; }, q);
const surdo = async (nome, f) => { const a = await j.ev(() => ({ ap: S().apagada, pa: painel(), mo: morte(), at: __GALAPAGO__.corpo.atordoado() })); await f(); if (a.ap || a.pa || a.mo || a.at) return; };
const conferir = async () => { // depois de um traço limpo ela anda, ou um aviso diz por quê
  await passar(400); const a = await j.ev(() => ({ s: S(), pa: painel(), mo: morte(), p: P(), q: __GALAPAGO__.corpo.bloqueio.quieta })); if (a.pa || a.mo || a.s.apagada) return;
  await j.ev(() => { window.avs = new Set(); window.andou = 0; }); const id = await desce([W / 2, 330]); const an = RI(0, 6.28); await arrasta(id, 8, Math.cos(an) * 12, Math.sin(an) * 12); let max = 0; const av = new Set(); const r0 = await j.ev(() => __GALAPAGO__.corpo.emRota()); await sobe(id);
  for (let k = 0; k < 8; k++) { if (await passar(250) === 'nav') return; const b = await j.ev(() => ({ p: P(), av: aviso(), pa: painel(), mo: morte(), at: __GALAPAGO__.corpo.atordoado() })); if (b.pa || b.mo || b.at) return; max = Math.max(max, Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1])); if (b.av) av.add(b.av); }
  if (max < .15 && !av.size) { total.SURDO = (total.SURDO ?? 0) + 1; if (total.SURDO < 6) console.log('!! SURDO', hist.slice(-6).join(' | '), 'rotaAoVivo', r0, JSON.stringify(await j.ev(() => { const c = __GALAPAGO__.corpo; return { p: P(), rota: c.emRota(), barr: c._barrado, bl: __GALAPAGO__.mundo.bloqueio(__GALAPAGO__.mundo.celulaDe(c.pos), 'superficie'), q: c.bloqueio, incl: __GALAPAGO__.mundo.inclinacaoNo(c.pos), prof: __GALAPAGO__.profundidadeAgua(...P()), dc: c._deslizeC?.tipo }; }))); } };
const acoes = {
  traco: [8, async () => { const id = await desce(); const a = RI(0, 6.28), l = RI(5, 14); await arrasta(id, Math.round(RI(5, 14)), Math.cos(a) * l, Math.sin(a) * l); await sobe(id); await passar(RI(300, 3500)); }],
  correr: [4, async () => { const id = await desce(); const a = RI(0, 6.28); await arrasta(id, 11, Math.cos(a) * 12, Math.sin(a) * 12); await sobe(id); await passar(150); const k = await desce(); await passar(RI(400, 2500)); if (R() < .4) await arrasta(k, 8, RI(-12, 12), RI(-12, 12)); await sobe(k); await passar(RI(200, 1500)); }],
  parar: [4, async () => { await passar(RI(2000, 9000), 33.3); }],
  nela: [2, async () => { const p = await alvo('ela'); await tap(p); await passar(900); }],
  duplo: [3, async () => { const p = Pt(); for (let k = 0; k < 2; k++) { await tap(p); await passar(60, 16.7); } await passar(RI(100, 900)); }],
  segurar: [2, async () => { const id = await desce(); await passar(RI(450, 900)); await sobe(id); await passar(300); }],
  marcar: [4, async () => { const p = await alvo(E(['presa', 'carnivoro', 'herbivoro'])); if (!p) return 'x'; await tap(p); await passar(450); if (R() < .7) { await tap(Pt()); await passar(RI(100, 1500)); } }],
  cacar: [3, async () => { const p = await alvo(E(['presa', 'carnivoro', 'herbivoro'])), e = await alvo('ela'); if (!p) return 'x'; const id = await desce(e); await arrasta(id, 10, (p[0] - e[0]) / 10, (p[1] - e[1]) / 10); await sobe(id); await passar(RI(300, 2500)); }],
  comida: [2, async () => { const p = await j.ev(() => { const i = S().instintoAlvo; return i ? telaDe(i.x, i.z, 1) : null; }); if (!p) return 'x'; await tap(p); await passar(RI(500, 4000)); }],
  bichos: [1, async () => { await j.ev((i) => document.getElementById(i)?.click(), E(['chamarBichos', 'predadorPerto', 'chamarHerbivoro'])); await passar(500); }],
  repor: [1, async () => { if (R() < .5) await j.ev(() => document.getElementById('reporNecessidades').click()); else await j.ev(() => document.getElementById('baixarFomeSono').click()); await passar(200); }],
  conferir: [4, conferir],
  recarga: [1, async () => { await passar(RI(0, 600)); const A = await j.ev(() => ({ s: S(), p: P(), t: __GALAPAGO__.tempo.segundos, mo: morte(), pa: painel(), n: __GALAPAGO__.edicoesRelevo?.length, ar: __GALAPAGO__.corpo.noAr() })); if (A.mo) return 'x'; for (const k of [...dedos.keys()]) await sobe(k); await j.recarregar(); await leve(j); const B = await j.ev(() => ({ s: S(), p: P(), t: __GALAPAGO__.tempo.segundos, pa: painel(), n: __GALAPAGO__.edicoesRelevo?.length })); const d = []; for (const k of ['fome', 'sede', 'sono', 'vida', 'dormindo', 'apagada', 'molhado', 'venenoS', 'idadeDias', 'fase', 'afinidade', 'relatorio', 'luas', 'dieta', 'relogio']) { const a = A.s[k], b = B.s[k]; if (typeof a === 'number' ? Math.abs(a - b) > .03 : a !== b) d.push([k, a, b]); } for (const k of ['pesos', 'mudancas', 'escolhas', 'recusas', 'opcoes', 'vivenciaDia', 'fatores']) if (JSON.stringify(A.s[k]) !== JSON.stringify(B.s[k])) d.push([k, A.s[k], B.s[k]]); if (Math.hypot(A.p[0] - B.p[0], A.p[1] - B.p[1]) > .3) d.push(['pos', A.p, B.p]); if (Math.abs(A.t - B.t) > 600) d.push(['t', A.t, B.t]); if (A.pa !== B.pa) d.push(['painel', A.pa, B.pa, A.s.painelLua]); if (A.n !== B.n) d.push(['relevo', A.n, B.n]); if (d.length) { total.RECARGA = (total.RECARGA ?? 0) + 1; console.log('!! RECARGA', hist.slice(-4).join(' | '), JSON.stringify(d).slice(0, 500)); } await j.passar(50); await instalar(); }],
};
const saco = Object.entries(acoes).flatMap(([n, [p]]) => Array(p).fill(n)); let n = 0, mortes = 0, trocas = 0;
while (Date.now() - T0 < LIM) {
  const s = await j.ev(() => ({ mo: morte(), pa: painel(), tx: document.getElementById('morte').textContent, s: S(), av: aviso() })).catch(() => null);
  if (j.erros.length) { console.log('!! ERRO', j.erros.splice(0).slice(0, 2).join('\n').slice(0, 800), hist.slice(-6)); total.ERRO = (total.ERRO ?? 0) + 1; }
  if (!s || s.mo) { mortes++; for (const k of [...dedos.keys()]) dedos.delete(k); console.log('morte', s?.tx?.replace('\n', '/'), hist.slice(-3).join('|')); for (let k = 0; k < 60; k++) { if (await j.ev(() => { __caca.quadro(100); return 1; }).catch(() => 0) === 0) break; await new Promise((r) => setTimeout(r, 20)); } await j.page.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading')?.classList.contains('off') && document.getElementById('morte').hidden, null, { timeout: 60000 }); await j.ev(() => __caca.ligar()); await leve(j); await j.passar(100);
    const b = await j.ev(() => ({ s: S(), t: __GALAPAGO__.tempo.segundos / 86400 % 1, dia: __GALAPAGO__.tempo.segundos / 86400, p: P() })); if (b.s.vida < .98 || b.s.fome < .97 || b.s.idadeDias > .05 || b.s.fase !== 'BOLA DE PELO' || b.s.dormindo || b.s.mudancas.length || b.s.venenoS) { total.RECOMECO = 1; console.log('!! RECOMECO', JSON.stringify(b).slice(0, 700)); } await instalar(); hist.push('MORTE'); continue; }
  if ((s.s.fome < .08 || s.s.sede < .08 || s.s.sono < .05) && R() < .75) await j.ev(() => document.getElementById("reporNecessidades").click());
  if (s.pa) { trocas++; await passar(300); const p = await j.ev(() => { const bs = [...document.querySelectorAll('#relatorioOpcoes button')]; if (!bs.length) return null; const r = bs[Math.floor(Math.random() * bs.length)].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); if (!p) { console.log('!! PAINEL SEM BOTAO'); await passar(500); continue; } await tap(p); await passar(200); hist.push('PAINEL'); continue; }
  const a = E(saco); n++; hist.push(a); const r = await acoes[a][1](); if (r === 'x') hist[hist.length - 1] += '-'; for (const k of [...dedos.keys()]) await sobe(k).catch(() => {}); }
const f = await j.ev(() => ({ t: M.t, s: S() })).catch(() => null); console.log(`semente ${sem} rel ${REL} ações ${n} mortes ${mortes} paineis ${trocas}`, JSON.stringify(total), f && JSON.stringify({ fase: f.s.fase, dia: f.s.idadeDias, comeu: f.s.comeu })); await j.fechar(); process.exit(0);
