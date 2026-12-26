import { abrir, foto } from './base.mjs';
import { OPCOES } from './opcoes.mjs';
import { writeFileSync } from 'node:fs';
const LUG = { mata: [341.704, -157.531], campo: [210, -70], margem: [320.75, -8.7] };
const [, , lugar, corrigir = '0'] = process.argv; const [x, z] = LUG[lugar];
const t0 = Date.now(); const { p, b, erros } = await abrir({ x, z });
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
const ESTADOS = [['dia', 12, 11, 'limpo'], ['cheia', 14, 23, 'limpo'], ['meia', 21, 3.8, 'limpo'], ['nova', 27, 23, 'limpo'], ['cheia-nub', 14, 23, 'nublado'], ['nova-nub', 27, 23, 'nublado'], ['dia-nub', 12, 11, 'nublado']];
const tudo = {};
for (const [nome, dia, h, clima] of ESTADOS) {
  if (corrigir !== '0' && !['cheia', 'meia', 'nova'].includes(nome)) continue;
  tudo[nome] = await p.evaluate(({ dia, h, clima, lugar }) => {
    const G = __GALAPAGO__, L = G.lc7, M = L.micro.sim, C = L.cena.sim, R = {}; const W = G.pipeline.renderer.getContext().drawingBufferWidth;
    G.clima.forcar(clima); hora(dia, h); M.bichos.clear(); C.seres.clear(); andar(2, 30);
    const e = G.tempo.estado(); R._ = { luaElev: +e.elevacaoLua.toFixed(0), ilum: +e.iluminacaoLua.toFixed(2), sol: +G.world.sun.intensity.toFixed(3), chao: L.ceu.luzNoChao.toArray().map((v) => +v.toFixed(4)), cena: L.ceu.luzCena.toArray().map((v) => +v.toFixed(4)) };
    const sm = sombraMask(), A0 = desenhar();
    let s = [0, 0], k = [0, 0]; const parte = (m, f) => { const r = [[0, 0], [0, 0]]; for (let i = 0; i < m.length; i++) if (m[i]) { const q = sm[i]; r[q][0] += Lab(A0[i * 4], A0[i * 4 + 1], A0[i * 4 + 2]); r[q][1]++; } return { luz: r[0][1] ? +(r[0][0] / r[0][1]).toFixed(1) : null, sombra: r[1][1] ? +(r[1][0] / r[1][1]).toFixed(1) : null, px: r[0][1] + r[1][1] }; };
    // Superfícies grandes: claridade ao luar e na sombra.
    const sup = { grama: (n) => /^grama/i.test(n), copa: (n) => /copa/i.test(n), tronco: (n) => /tronco/i.test(n), pedra: (n) => /pedra|rocha/i.test(n), agua: (n) => /lago_rio|agua-grade|pocas/i.test(n), moita: (n) => /flora:(?!.*(copa|tronco|pedra))/i.test(n), flores: (n) => n === 'cenario-rasteira', floresLonge: (n) => n === 'cenario-pontos', frutos: (n) => n === 'frutos', cogumelos: (n) => n === 'cogumelos', folhas: (n) => /folhas/i.test(n) };
    for (const [n, f] of Object.entries(sup)) { const o = porNome(f); if (!o.length) continue; const { A, m, k } = comOuSem(o); if (k > 12) { R[n] = parte(m); const l = contraste(A, m, (i) => !sm[i], 5), so = contraste(A, m, (i) => sm[i], 5); if (/flores|frutos|cogu|folhas/.test(n)) R[n] = { luz: l, sombra: so }; } }
    { const o = porNome((n, q) => { let r = q; while (r) { if (r === G.world.wolf.root) return true; r = r.parent; } return false; }); const { A, m, k } = comOuSem(o); R.criatura = contraste(A, m, null, 12); }
    // Lugares ao luar e na sombra, no chão à vista.
    const cand = [[], []]; for (let a = 0; a < 700; a++) { const X = x0 + ((a * 0.618034) % 1 - .5) * 11, Z = z0 + ((a * 0.7548777) % 1 - .5) * 13, prof = G.profundidadeAgua(X, Z); const Y = L.altura(X, Z), [u, v] = pix(X, Y + .1, Z); if (u < 30 || v < 30 || u > W - 30 || v > W - 30) continue; if (Math.hypot(X - x0, Z - z0) < 1.2) continue; let q = 0; for (let d = -6; d <= 6; d += 3) for (let c = -6; c <= 6; c += 3) q += sm[(v + d) * W + u + c]; if (q > 3 && q < 22) continue; cand[q >= 22 ? 1 : 0].push([X, Z, prof]); }
    const formas = porNome((n) => 0), ob = (n) => { let r; G.scene.traverse((o) => { if (o.name === n) r = o; }); return r; };
    const um = (nome, monta, objs, agua) => { R[nome] = {}; for (const q of [0, 1]) { let ok = null, t = 0; for (const [X, Z, prof] of cand[q]) { if (agua ? prof < .12 : prof > .02) continue; if (t++ > 4) break; M.bichos.clear(); C.seres.clear(); monta(X, Z); for (let i = 0; i < (agua ? 25 : 1); i++) andarCego(1, agua ? 60 : .1); const r = comOuSem(objs.map(ob).filter((o) => o?.visible)); { const [u, v] = pix(X, L.altura(X, Z) + .3, Z); r.k = 0; for (let i = 0; i < r.m.length; i++) if (r.m[i]) { if (Math.abs(i % W - u) > 34 || Math.abs(((i / W) | 0) - v) > 40 || (agua && Math.abs(r.A[i*4+1]-r.B[i*4+1]) < 5)) r.m[i] = 0; else r.k++; } } if (r.k >= (nome === 'buraco' ? 4 : 6)) { ok = contraste(r.A, r.m); break; } } R[nome][q ? 'sombra' : 'luz'] = ok; } };
    const mic = (esp) => (X, Z) => { const o = bicho(esp, X, Z); M.bichos.set(o.id, o); };
    for (const esp of ['cigarra', 'sapo', 'rato', 'passaro']) um(esp, mic(esp), ['microfauna-formas']);
    um('insetos', mic('insetos'), ['microfauna-pontos']); um('buraco', mic('buraco'), ['microfauna-buracos']);
    if (lugar === 'margem') um('peixe', mic('peixe'), ['microfauna-agua'], true);
    M.bichos.clear(); C.seres.clear();
    return R;
  }, { dia, h, clima, lugar });
  await foto(p, `med${corrigir}_${lugar}_${nome}`);
  console.log(nome, ((Date.now() - t0) / 1000).toFixed(0), JSON.stringify(tudo[nome]));
  writeFileSync(`med${corrigir}_${lugar}.json`, JSON.stringify(tudo));
}
console.log(erros.slice(0, 5)); await b.close(); process.exit(0);
