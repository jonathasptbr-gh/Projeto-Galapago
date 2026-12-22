// Fotos comparáveis: vento, relógio, nuvens e bichos fora; mesma pose de câmera.
import { abrir } from '../jogo.mjs';
import { servir } from '../quadro/servir.mjs';
import { writeFileSync } from 'node:fs';
export async function base(o = {}) {
  const j = await abrir({ base: await servir(), query: 'debug=1&qualidade=media' + (o.q ? '&' + o.q : ''), largura: 240, altura: 400, ...o });
  await j.ev(instalar);
  const rec = j.recarregar; j.recarregar = async () => { await rec(); await j.ev(instalar); };
  j.salvar = async (nome, qual) => { const u = await j.ev((q) => window.png(window.__fotos[q]), qual ?? nome); writeFileSync(new URL(nome + '.png', import.meta.url), Buffer.from(u.split(',')[1], 'base64')); };
  j.salvarDif = async (nome, a, b) => { const u = await j.ev(([a, b]) => window.pngDif(window.__fotos[a], window.__fotos[b]), [a, b]); writeFileSync(new URL(nome + '.png', import.meta.url), Buffer.from(u.split(',')[1], 'base64')); };
  return j;
}
export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
/** Anda `ms` de jogo dando tempo real aos Workers. */
export async function assentar(j, ms = 4000) { for (let t = 0; t < ms; t += 400) { await j.passar(400, 40); await espera(80); } }
export async function ir(j, x, z) { // x,z no mundo (u)
  return j.ev(([x, z]) => { const g = window.__GALAPAGO__; const o = g.origem, P = g.PX ?? 32; g.corpo.limparRota?.(); g.corpo.pos = { x: (x - o.x) * window.PX, y: (z - o.y) * window.PX }; }, [x, z]);
}
function instalar() {
  const g = window.__GALAPAGO__, c = window.__caca;
  window.__fotos = {};
  { const a = g.mundo.centro({ x: 0, y: 0 }), b = g.mundo.centro({ x: 1, y: 0 }); window.PX = b.x - a.x; }
  g.corpo._autoEspera = 1e9; g.corpo.autonomia = 'parado';
  window.relogio = (anda) => { const t = g.tempo; t.__a ??= t.avancar; t.avancar = anda ? t.__a : () => {}; };
  window.onde = () => ({ x: g.origem.x + g.corpo.pos.x / window.PX, z: g.origem.y + g.corpo.pos.y / window.PX, ox: g.origem.x, oz: g.origem.y });
  const px = () => { const t = g.pipeline.target, b = new Uint8Array(t.width * t.height * 4); g.pipeline.renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, b); return { b, w: t.width, h: t.height }; };
  // todos os uniforms de verdade de cada material da cena
  window.uniformes = () => { const r = new Map(); g.scene.traverse((o) => { for (const m of [o.material].flat()) if (m) { const u = g.pipeline.renderer.properties.get(m).uniforms; if (u) for (const k in u) if (!r.has(u[k])) r.set(u[k], (m.name || o.name) + '.' + k); } }); return r; };
  const TEMPO = /tempo|time|vento|wind|rajada|brisa|sopro|nuvem|batida|passagem|campo|epicent|obst/i;
  const guarda = {};
  window.camera = (q) => { const r = g.rig; r.yaw = q.yaw; r.setHeight(q.h); r.ajustePitch = 0; r.focusOn(q.x, q.y, q.z); };
  // foto(nome, {x,y,z,yaw,h}): câmera posta à mão; bichos e lobo escondidos; vento e tempo fixos
  window.foto = (nome, q, o = {}) => {
    window.__sombra1 = 0; if (!g.esmaecerSombra.estado.ativas) g.scene.traverse((x) => { if (x.isMesh && x.layers.mask !== 1 && /^flora:/.test(x.name)) { window.__sombra1++; x.layers.set(0); } }); // SOMBRA-1 (já achado) neutralizado
    const esc = []; const some = (x) => { if (x && x.visible) { x.visible = false; esc.push(x); } };
    some(g.world.wolf.root);
    g.scene.traverse((x) => { if (x.isPoints || /micro|bicho|perigo|particula|rota|marc|mancha|vento_vis|cenario|pegada/i.test(x.name)) some(x); });
    const volta = [];
    for (const [u, n] of window.uniformes()) { const k = n.split('.').pop(); if (!TEMPO.test(k)) continue; const v = u.value; if (typeof v === 'number') { volta.push([u, v]); u.value = guarda[k] ??= 0; } else if (ArrayBuffer.isView(v)) { volta.push([u, v.slice()]); v.fill(0); } else if (v?.isVector2) { volta.push([u, v.clone()]); v.set(1, 0); } }
    const s = { yaw: g.rig.yaw, h: g.rig.height, aj: g.rig.ajustePitch, f: g.rig.focus.clone() };
    if (q) window.camera(q);
    g.world.oclusao.uOclusaoCam.value.copy(g.rig.camera.position); g.world.oclusao.uOclusaoAlvo.value.copy(g.rig.focus);
    if (o.sombra !== false) g.invalidarSombra('caca');
    c.desenho = true; let r; try { g.pipeline.render(g.scene, g.rig.camera); r = px(); } finally { c.desenho = false; }
    for (const [u, v] of volta) { if (typeof v === 'number') u.value = v; else if (v.isVector2) u.value.copy(v); else u.value.set(v); }
    for (const x of esc) x.visible = true;
    g.rig.yaw = s.yaw; g.rig.setHeight(s.h); g.rig.ajustePitch = s.aj; g.rig.focusOn(s.f.x, s.f.y, s.f.z); g.invalidarSombra('caca');
    window.__fotos[nome] = r; return { w: r.w, h: r.h };
  };
  window.aqui = (m = {}) => ({ x: g.rig.focus.x, y: g.rig.focus.y, z: g.rig.focus.z, yaw: g.rig.yaw, h: g.rig.height, ...m });
  window.dif = (na, nb, lim = 12) => { const a = window.__fotos[na], b = window.__fotos[nb]; if (a.w !== b.w || a.h !== b.h) return { tamanho: [a.w, a.h, b.w, b.h] };
    let n = 0, max = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let i = 0; i < a.b.length; i += 4) { const d = Math.max(Math.abs(a.b[i] - b.b[i]), Math.abs(a.b[i + 1] - b.b[i + 1]), Math.abs(a.b[i + 2] - b.b[i + 2])); if (d > max) max = d; if (d > lim) { n++; const x = (i / 4) % a.w, y = a.h - 1 - Math.floor(i / 4 / a.w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
    return { n, pct: +(400 * n / a.b.length).toFixed(2), max, caixa: n ? [x0, y0, x1, y1] : null }; };
  const tela = (f, p) => { const c2 = new OffscreenCanvas(f.w, f.h), x = c2.getContext('2d'), im = x.createImageData(f.w, f.h); for (let y = 0; y < f.h; y++) for (let k = 0; k < f.w; k++) { const i = ((f.h - 1 - y) * f.w + k) * 4, o = (y * f.w + k) * 4; const v = p(i); im.data[o] = v[0]; im.data[o + 1] = v[1]; im.data[o + 2] = v[2]; im.data[o + 3] = 255; } const cv = document.createElement('canvas'); cv.width = f.w * 2; cv.height = f.h * 2; x.putImageData(im, 0, 0); const y2 = cv.getContext('2d'); y2.imageSmoothingEnabled = false; y2.drawImage(c2, 0, 0, cv.width, cv.height); return cv.toDataURL('image/png'); };
  const gama = (v) => Math.min(255, Math.pow(v / 255, 1 / 2.2) * 255);
  window.png = (f) => tela(f, (i) => [gama(f.b[i]), gama(f.b[i + 1]), gama(f.b[i + 2])]);
  window.pngDif = (a, b) => tela(a, (i) => [0, 1, 2].map((k) => Math.min(255, 4 * Math.abs(a.b[i + k] - b.b[i + k]))));
}
