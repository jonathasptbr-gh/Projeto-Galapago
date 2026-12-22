// Cético: arrasto simples (0,5 s, reto na tela, 390x844) do lobo até o ponto, solta e conta 10 s.
// node dedo2.mjs <semente> <cena: arvore|livre|vaivem|ponte> <n> [pular]
import { abrir } from '../r2_sequencias/base.mjs';
const [sem = 7, cena = 'arvore', N = 8, pular = 0] = process.argv.slice(2);
const j = await abrir({ semente: +sem, largura: 390, altura: 844 }); await j.passar(300);
if (process.argv[6] === 'semcentrar') await j.ev(() => { __GALAPAGO__.corpo._centrarNaPonte = (p) => p; });
const plano = await j.ev(([cena, N, pular]) => { const g = __GALAPAGO__, c = g.corpo, m = g.mundo, P = 32, O = g.origem;
  const vis = new Set(), o = c._raioContato; c._raioContato = function (a, k, l) { vis.add(k); return o.call(c, a, k, l); };
  c._mundoDoPasso(m); for (let y = 2; y < m.alturaGrade - 2; y++) for (let x = 2; x < m.largura - 2; x++) c._cortarContato(m, { x: x * P, y: y * P }, { x: x * P + P, y: y * P + P }); delete c._raioContato;
  const cols = [...vis], W = (x, y) => [x / P + O.x, y / P + O.y]; let st = 991; const R = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
  const eixo = (x, y, k) => { const ax = k.b.x - k.a.x, ay = k.b.y - k.a.y, l = ax * ax + ay * ay, t = l < 1e-9 ? 0 : Math.max(0, Math.min(1, ((x - k.a.x) * ax + (y - k.a.y) * ay) / l)); return Math.hypot(x - k.a.x - ax * t, y - k.a.y - ay * t); };
  const limpo = (a, b, k, f) => { for (let v = 0; v <= 1.001; v += .05) { const x = a[0] + (b[0] - a[0]) * v, y = a[1] + (b[1] - a[1]) * v; if (x < 12 * P || y < 12 * P || x > (m.largura - 12) * P || y > (m.alturaGrade - 12) * P) return false; if (m.bloqueio(m.celulaDe({ x, y }), 0) === 'terreno') return false; if (cols.some((q) => q !== k && eixo(x, y, q) < q.raio + f * P)) return false; } return true; };
  const out = [];
  if (cena === 'ponte') { for (const k of cols.filter((k) => k.ponte)) for (const s of [1, -1]) { const [a, b] = s > 0 ? [k.a, k.b] : [k.b, k.a], L = Math.hypot(b.x - a.x, b.y - a.y), u = [(b.x - a.x) / L, (b.y - a.y) / L]; const q = (t, w = 0) => W(a.x + u[0] * t - u[1] * w * P, a.y + u[1] * t + u[0] * w * P); const de = q(-1 * P); const cel = m.celulaDe({ x: a.x - u[0] * P, y: a.y - u[1] * P }); if (m.bloqueio(cel, 0) !== '') continue;
    for (let v = 0; v < 3; v++) { const w = (R() < .5 ? 1 : -1) * (.2 + R() * .3); out.push({ de, tr: [[q(L * .5)], v % 2 ? [q(L * .5 + P * .8, w), q(L + 1.5 * P)] : [q(L * .5 - P * .8, w), q(-1.5 * P)]], r: k.raio / P, comp: L / P }); } } }
  else for (const k of cols.filter((k) => k.tipo === 'arvore')) { for (let t = 0; t < 10; t++) { const e = R() * 6.283, d = (2.5 + R() * 2) * P, a = [k.a.x + Math.cos(e) * d, k.a.y + Math.sin(e) * d], b = [k.a.x, k.a.y];
      if (cena === 'vaivem') { const w = () => (R() * 2 - 1) * .5 * P, al = (1 + R() * 1.5) * P, p2 = [b[0] - Math.cos(e) * al - Math.sin(e) * w(), b[1] - Math.sin(e) * al + Math.cos(e) * w()]; if (!limpo(a, p2, k, .7)) continue; const p3 = [a[0] - Math.sin(e) * w(), a[1] + Math.cos(e) * w()]; out.push({ de: W(...a), tr: [[W(...p2), W(...p3)]], r: k.raio / P }); break; }
      if (cena === 'livre') { const f = [a[0] + Math.cos(e) * d, a[1] + Math.sin(e) * d]; if (!limpo(a, f, null, .7)) continue; out.push({ de: W(...a), tr: [[W(...f)]], r: k.raio / P }); break; }
      if (!limpo(a, b, k, .7)) continue; out.push({ de: W(...a), tr: [[W(...b)]], sol: W(...b), r: k.raio / P }); break; } }
  // espalha
  for (let i = out.length - 1; i > 0; i--) { const q = Math.floor(R() * (i + 1)); [out[i], out[q]] = [out[q], out[i]]; }
  return out.slice(pular, pular + N); }, [cena, +N, +pular]);
console.log('casos', plano.length); let ruins = 0, tot = 0; const t0 = Date.now();
for (const p of plano) { if (Date.now() - t0 > 130e3) break;
  await j.ev((de) => { const g = __GALAPAGO__, c = g.corpo; c.cancelarRota(); c._naPonte = null; c._ponteSaida = null; c.pos = { x: (de[0] - g.origem.x) * 32, y: (de[1] - g.origem.y) * 32 }; c._autoEspera = 1e9; }, p.de); await j.passar(1800);
  for (let q = 0; q < p.tr.length; q++) {
    const tela = await j.ev((v) => { const g = __GALAPAGO__, c = g.corpo, V = g.world.wolf.root.position; const dx = V.x - c.pos.x / 32, dz = V.z - c.pos.y / 32; const pr = (x, y) => { const a = V.clone(); a.set(x + dx, V.y, y + dz).project(g.rig.camera); return [(a.x + 1) * 195, (1 - a.y) * 422]; }; return [pr(c.pos.x / 32, c.pos.y / 32), ...v.map((w) => pr(w[0] - g.origem.x, w[1] - g.origem.y))]; }, p.tr[q]);
    if (tela.some((a) => a[0] < 5 || a[0] > 385 || a[1] < 5 || a[1] > 839)) { console.log("fora da tela", JSON.stringify(tela)); break; }
    let [x, y] = tela[0]; await j.toque('touchStart', [[x, y, 1]]); await j.passar(17);
    for (const alvo of p.tr[q]) for (let k = 0; k < 60; k++) { // malha fechada: o jogador para quando a PONTA da linha chega aonde quer
      const d = await j.ev((w) => { const g = __GALAPAGO__, c = g.corpo, V = g.world.wolf.root.position, dx = V.x - c.pos.x / 32, dz = V.z - c.pos.y / 32, l = c.traco.length && c.emRota() ? c.traco.at(-1) : c.pos; const pr = (x, y) => { const a = V.clone(); a.set(x + dx, V.y, y + dz).project(g.rig.camera); return [(a.x + 1) * 195, (1 - a.y) * 422]; }; const lx = l.x / 32, ly = l.y / 32, wx = w[0] - g.origem.x, wy = w[1] - g.origem.y, A = pr(lx, ly), B = pr(wx, wy); return [B[0] - A[0], B[1] - A[1], Math.hypot(wx - lx, wy - ly)]; }, alvo);
      if (d[2] < .15) break; const L = Math.hypot(d[0], d[1]), f = Math.min(.6, 14 / L); x += d[0] * f; y += d[1] * f; x = Math.max(4, Math.min(386, x)); y = Math.max(70, Math.min(835, y)); await j.toque('touchMove', [[x, y, 1]]); await j.passar(33); }
    const fim = await j.ev(() => { const g = __GALAPAGO__, l = g.corpo.traco.at(-1); return l && [l.x / 32 + g.origem.x, l.y / 32 + g.origem.y, g.corpo.totalRota / 32]; }); await j.toque('touchEnd', [[x, y, 1]]);
    const s = await j.amostrar(10000); let tp = s.findIndex((a) => !a[3]) / 60, and = 0, g5 = 0; for (let i = 1; i < s.length; i++) { and += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]); if (i > s.length - 300) g5 += Math.abs(Math.atan2(Math.sin(s[i][2] - s[i - 1][2]), Math.cos(s[i][2] - s[i - 1][2]))) * 57.3; }
    const ruim = tp < 0 || tp > 5; tot++; ruins += ruim; const est = await j.ev(() => { const c = __GALAPAGO__.corpo; return [String(!!c._naPonte) + ' barrada ' + c.barrado() + ' rotaT ' + (c.rotaT / 32).toFixed(2), __GALAPAGO__.world.wolf.faseMarcha().clipe, c.totalRota / 32]; });
    console.log(ruim ? 'RUIM' : 'ok  ', 'traço', q + 1, 'raio', p.r.toFixed(2), 'rota', fim?.[2]?.toFixed(1), 'm', p.sol && fim ? 'fim a ' + Math.hypot(fim[0] - p.sol[0], fim[1] - p.sol[1]).toFixed(2) + ' m do tronco' : '', 'acabou em', tp < 0 ? 'NUNCA' : tp.toFixed(1) + ' s', 'andou', and.toFixed(1), 'm; 5 s finais: giro', g5.toFixed(0), 'graus, desloc', Math.hypot(s.at(-1)[0] - s.at(-300)[0], s.at(-1)[1] - s.at(-300)[1]).toFixed(2), 'naPonte', est[0], est[1]);
    if (tp < 0) break; } }
console.log(cena, 'semente', sem, ': rota viva 5 s depois de soltar em', ruins, 'de', tot, '(ESPERADO 0)', j.erros); await j.fechar(); process.exit(0);
