import { abrir, foto } from './base.mjs';
import { OPCOES } from './opcoes.mjs';
import { writeFileSync } from 'node:fs';
const LUG = { mata: [341.704, -157.531], campo: [210, -70], margem: [320.75, -8.7] };
const [, , lugar, corrigir = '0'] = process.argv; const [x, z] = LUG[lugar];
const t0 = Date.now(); const { p, b, erros } = await abrir({ x, z, dsf: 3 });
await p.evaluate(({ x, z, corrigir, op }) => {
  const G = __GALAPAGO__, L = G.lc7; L.LC7.corrigir = corrigir; L.LC7.opcao = op; L.por(x, z); G.clima.forcar('limpo'); hora(12, 11); andarCego(40, 60);
  window.x0 = G.world.wolf.root.position.x; window.z0 = G.world.wolf.root.position.z;
  const w = G.world.wolf.root.position; G.rig.focusOn(w.x, w.y + .55, w.z); andarCego(3);
  // Os bichos de teste, sem a simulação mexer neles.
  document.getElementById('chamarMicro').click(); andarCego(60, 60);
  const M = L.micro.sim, C = L.cena.sim; window.molde = {};
  for (const [k, v] of M.bichos) if (k.startsWith('teste:')) molde[v.esp] = { ...v };
  C.passo0 = C.passo; const l = M.bichos;
  M.passo = () => []; C.passo = () => {};
  window.bicho = (esp, X, Z) => { const o = { ...(molde[esp] ?? molde.rato), esp, id: 'med:' + esp + X + Z, x: X, z: Z, casaX: X, casaZ: Z, refX: X, refZ: Z, estado: 'livre', alfa: 1, voo: 0, poleiroY: null, trajeto: null, salto: null, der: null, buraco: esp === 'buraco', rota: null, corrente: null };
    if (esp === 'buraco') { o.esp = 'rato'; o.estado = 'escondido'; } return o; };
  const lin = (c) => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
  window.Lab = (r, g, b) => { const y = .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b); return y > .008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
  window.mascara = (A, B, lim = 3) => { const n = A.length / 4, m = new Uint8Array(n); let k = 0; for (let i = 0; i < n; i++) { const j = i * 4; if (Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]) >= lim) { m[i] = 1; k++; } } return { m, k }; };
  /** L* do elemento e do anel em volta (na mesma foto). `filtro`: só os pixels em que ele vale. */
  window.contraste = (A, m, filtro, raio = 7) => { const W = G.pipeline.renderer.getContext().drawingBufferWidth, n = m.length, H = n / W; let s = 0, k = 0, max = 0, sa = 0, ka = 0; const anel = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (m[i] && (!filtro || filtro(i))) { const v = Lab(A[i * 4], A[i * 4 + 1], A[i * 4 + 2]); s += v; k++; if (v > max) max = v; const X = i % W, Y = (i / W) | 0; for (let d = -raio; d <= raio; d += raio) for (let e = -raio; e <= raio; e += raio) { const a = X + d, c = Y + e; if (a >= 0 && c >= 0 && a < W && c < H) anel[c * W + a] = 1; } }
    for (let i = 0; i < n; i++) if (anel[i] && !m[i]) { sa += Lab(A[i * 4], A[i * 4 + 1], A[i * 4 + 2]); ka++; }
    return k ? { L: +(s / k).toFixed(1), max: +max.toFixed(1), volta: +(sa / Math.max(1, ka)).toFixed(1), px: k } : null; };
  window.comOuSem = (objs) => { const A = desenhar(), v = objs.map((o) => o.visible); objs.forEach((o) => (o.visible = false)); const B = desenhar(); objs.forEach((o, i) => (o.visible = v[i])); return { A, B, ...mascara(A, B) }; };
  window.porNome = (f) => { const r = []; G.scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isInstancedMesh) if (f(o.name || '', o)) r.push(o); }); return r.filter((o) => o.visible); };
  window.sombraMask = () => { const s = G.world.sun, i = s.intensity, k = s.shadow.intensity; s.intensity = 4; s.shadow.intensity = 1; const A = desenhar(); s.shadow.intensity = 0; const B = desenhar(); s.intensity = i; s.shadow.intensity = k; const n = A.length / 4, m = new Uint8Array(n); for (let q = 0; q < n; q++) m[q] = B[q * 4 + 1] - A[q * 4 + 1] > 14 ? 1 : 0; return m; };
  window.pix = (X, Y, Z) => { const v = L.cam().position.clone().set(X, Y, Z).project(L.cam()), gl = G.pipeline.renderer.getContext(); return [Math.round((v.x * .5 + .5) * gl.drawingBufferWidth), Math.round((v.y * .5 + .5) * gl.drawingBufferHeight)]; };
}, { x, z, corrigir: corrigir !== '0', op: OPCOES[corrigir] ?? null });

const ESPS = (process.argv[4] ?? 'cigarra,insetos,buraco,rato').split(','), res = {};
const FASE = { cheia: [14, 23], meia: [21, 3.8], nova: [27, 23] };
const FIX = `lug_${lugar}.json`; const lugares = process.argv[7] ? JSON.parse((await import('node:fs')).readFileSync(FIX, 'utf8')) : await p.evaluate(({ op }) => { const G = __GALAPAGO__, L = G.lc7, M = L.micro.sim, C = L.cena.sim; const W = G.pipeline.renderer.getContext().drawingBufferWidth;
  L.LC7.opcao = op; L.LC7.corrigir = true; hora(14, 23); M.bichos.clear(); C.seres.clear(); andar(2, 30); const sm = sombraMask();
    const cand = [[], []]; for (let a = 0; a < 700; a++) { const X = x0 + ((a * 0.618034) % 1 - .5) * 11, Z = z0 + ((a * 0.7548777) % 1 - .5) * 13, prof = G.profundidadeAgua(X, Z); const Y = L.altura(X, Z), [u, v] = pix(X, Y + .1, Z); if (u < 130 || v < 130 || u > W - 130 || v > W - 130) continue; if (Math.hypot(X - x0, Z - z0) < 1.2) continue; let q = 0; for (let d = -18; d <= 18; d += 9) for (let c = -18; c <= 18; c += 9) q += sm[(v + d) * W + u + c]; if (q > 3 && q < 22) continue; cand[q >= 22 ? 1 : 0].push([X, Z, prof]); }

  const R = {}; for (const q of [0, 1]) { R[(q ? 'sombra' : 'luar')] = { terra: cand[q].filter((c) => c[2] <= .02).slice(0, 6), agua: cand[q].filter((c) => c[2] >= .12).slice(0, 6) }; } return R; }, { op: OPCOES.B });
writeFileSync(FIX, JSON.stringify(lugares));
for (const esp of ESPS) for (const onde of ['luar', 'sombra']) for (const fase of (process.argv[5] ?? 'cheia').split(',')) for (const v of (process.argv[6] ?? 'hoje,B').split(',')) {
  const l = lugares[onde][esp === 'peixe' ? 'agua' : 'terra']; const c = l[ESPS.indexOf(esp) % Math.max(1, l.length)]; if (!c) { console.log('sem lugar', esp, onde); continue; }
  const pos = await p.evaluate(({ esp, c, op, f }) => { const G = __GALAPAGO__, L = G.lc7, M = L.micro.sim, C = L.cena.sim; L.LC7.opcao = op; L.LC7.corrigir = !!op; hora(...f); M.bichos.clear(); C.seres.clear(); const o = bicho(esp, c[0], c[1]); M.bichos.set(o.id, o); for (let i = 0; i < 25; i++) andarCego(1, 60); andar(1, 1);
    const u = pix(c[0], L.altura(c[0], c[1]) + .15, c[1]), gl = G.pipeline.renderer.getContext(), W2 = gl.drawingBufferWidth;
    const alvo = []; G.scene.traverse((o) => { if (/^microfauna-/.test(o.name || '') && o.visible) alvo.push(o); });
    const r = comOuSem(alvo); let sx = 0, sy = 0, k = 0; for (let i = 0; i < r.m.length; i++) if (r.m[i]) { const X = i % W2, Y = (i / W2) | 0; if (Math.abs(X - u[0]) > 60 || Math.abs(Y - u[1]) > 90) continue; sx += X; sy += Y; k++; }
    if (k) { u[0] = Math.round(sx / k); u[1] = Math.round(sy / k); } u[2] = k;
    return [u[0], gl.drawingBufferHeight - u[1], u[2]]; }, { esp, c, op: OPCOES[v] ?? null, f: FASE[fase] });
  const n = `zoom_${lugar}_${esp}_${onde}_${fase}_${v}`; await foto(p, n); res[n] = pos; console.log(n, pos);
}
writeFileSync(`zoom_${lugar}.json`, JSON.stringify(res)); console.log(erros.slice(0, 3)); await b.close(); process.exit(0);
