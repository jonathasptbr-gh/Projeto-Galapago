import { abrir } from '../jogo.mjs';
import { servir } from '../quadro/servir.mjs';
export async function base(o = {}) {
  const base = await servir();
  const j = await abrir({ base, query: 'debug=1&qualidade=media' + (o.q ? '&' + o.q : ''), ...o });
  await j.ev(() => {
    const g = window.__GALAPAGO__, c = window.__caca;
    const px = () => {
      const t = g.pipeline.target, b = new Uint8Array(t.width * t.height * 4);
      g.pipeline.renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, b);
      return { b, w: t.width, h: t.height };
    };
    // relógio do dia parado
    window.relogio = (anda) => { const t = g.tempo; t.__a ??= t.avancar; t.avancar = anda ? t.__a : () => {}; };
    window.foto = () => { c.desenho = true; try { g.testeGpu.desenharParado(); return px(); } finally { c.desenho = false; } };
    window.semCorte = (f) => {
      const m = [];
      g.scene.traverse((o) => { if (o.isMesh && o.frustumCulled) { o.frustumCulled = false; m.push(o); } });
      const rf = g.otim.recorteFloraTela; g.otim.recorteFloraTela = false;
      try { return f(); } finally { for (const o of m) o.frustumCulled = true; g.otim.recorteFloraTela = rf; }
    };
    window.dif = (a, b, lim = 6) => {
      let n = 0, max = 0, sx = 0, sy = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
      for (let i = 0; i < a.b.length; i += 4) {
        const d = Math.max(Math.abs(a.b[i] - b.b[i]), Math.abs(a.b[i + 1] - b.b[i + 1]), Math.abs(a.b[i + 2] - b.b[i + 2]));
        if (d > max) max = d;
        if (d > lim) { n++; const x = (i / 4) % a.w, y = a.h - 1 - Math.floor(i / 4 / a.w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      return { n, max, caixa: n ? [x0, y0, x1, y1] : null };
    };
    // guardado = como o jogo mostra; novo = sombra refeita com os cortes; livre = sem corte nenhum
    window.conferir = (rot) => {
      const s = g.cacheSombra;
      const A = foto(); const ua = s.ultimo + ':' + s.seguidos;
      g.invalidarSombra('caca'); const N = foto();
      const L = semCorte(() => { g.invalidarSombra('caca'); return foto(); });
      g.invalidarSombra('caca');
      return { rot, ua, un: s.ultimo + ':' + s.ultimoMotivo, dirY: +g.world.sun.position.clone().sub(g.world.sun.target.position).normalize().y.toFixed(2), int: +g.world.sun.intensity.toFixed(2), velho: dif(A, N), corte: dif(N, L) };
    };
  });
  return j;
}
/** Pula para `n` células adiante e deixa a janela montar. */
export async function saltar(j, r) {
  await j.ev((r) => {
    const g = window.__GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos);
    for (let k = r; k < r + 20; k++) for (const [dx, dy] of [[k, 0], [0, k], [-k, 0], [0, -k]]) {
      const p = { x: c.x + dx, y: c.y + dy };
      if (g.mundo.andavel(p, 'superficie')) { g.corpo.pos = g.mundo.centro(p); return; }
    }
  }, r);
  for (let i = 0; i < 12; i++) { await j.passar(400, 40); await new Promise((r) => setTimeout(r, 150)); }
}
