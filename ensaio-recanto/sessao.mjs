// O jogo aberto e PARADO para o ensaio: anda, mas só desenha os quadros pedidos. Base: `ensaio-ae2/sessao.mjs` (ramo da AE2).
import { abrirChromium, abrirPreview } from '../tools/navegador.mjs';
let navegador = null, base = null;
export const fechar = () => navegador?.close();

/** `c`: { semente, x, z, largura, altura, extra }. A janela abre em volta de (x, z). */
export async function abrir({ semente, x, z, largura = 540, altura = 1170, escala = 1, extra = '' }) {
  base ??= await abrirPreview(process.env.DIST || undefined);
  navegador ??= await abrirChromium();
  const p = await navegador.newPage({ viewport: { width: largura, height: altura }, deviceScaleFactor: escala });
  const erros = [];
  p.on('console', (m) => { if (m.type() === 'error') erros.push(m.text().slice(0, 600)); });
  p.on('pageerror', (e) => erros.push(`PAGE ${e.message}`));
  await p.addInitScript(() => {
    window.__q = 0; window.__livre = Infinity;
    let g;
    Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get: () => g, set(v) {
      g = v;
      const o = v.pipeline.render.bind(v.pipeline);
      v.pipeline.render = (s, c) => { window.__cena = s; window.__cam = c; if (window.__livre <= 0) return; window.__livre--; window.__posar?.(); window.__q++; return o(s, c); };
    } });
  });
  const o16 = (v) => Math.round((v - 40) / 16) * 16;
  await p.goto(`${base}?semente=${semente}&x=${o16(x)}&z=${o16(z)}${extra}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction(() => window.__q >= 2, null, { timeout: 240000 });
  await p.addStyleTag({ content: 'body > :not(canvas):not(:has(canvas)) { visibility: hidden !important }' });
  await p.evaluate(() => { window.__livre = 0; });
  const h = {
    p, erros,
    js: (f, a) => p.evaluate(f, a),
    quadros: async (n = 2) => {
      await p.evaluate((n) => { window.__alvo = window.__q + n; window.__livre = n; }, n);
      await p.waitForFunction(() => window.__q >= window.__alvo, null, { timeout: 240000 });
    },
    /** { x, z, yaw, alt, mes, dia, hora, foco: [dx, dz], rumo }: lobo, câmera e hora presos. */
    cena: (c) => p.evaluate((c) => {
      const G = window.__GALAPAGO__;
      c = window.__c = { ...window.__c, ...c };
      const por = () => { const [ox, oz] = G.janela.origem; G.corpo.pos.x = (c.x - ox) * 32; G.corpo.pos.y = (c.z - oz) * 32; };
      por();
      G.porMomento({ clima: 'limpo', mes: c.mes ?? 0, dia: c.dia ?? 20, hora: c.hora ?? 10 }, true);
      const t = G.tempo.segundos;
      if (c.alt) G.rig.setHeight(c.alt);
      window.__posar = () => {
        G.tempo.segundos = t; G.corpo.rota = []; por();
        const r = G.world.wolf.root.position, f = c.foco ?? [0, 0];
        if (c.rumo !== undefined) G.corpo.rumo = c.rumo;
        G.rig.yaw = c.yaw ?? 0; G.rig.focusOn(r.x + f[0], r.y + G.world.wolf.foot + 0.55, r.z + f[1]);
      };
    }, c),
    foto: async (saida) => { await p.screenshot({ path: saida, timeout: 240000 }); return saida; },
    dados: () => p.evaluate(() => { const s = window.__GALAPAGO__.pipeline.getStats(); return { chamadas: s.calls, triangulos: s.triangles }; }),
  };
  return h;
}
