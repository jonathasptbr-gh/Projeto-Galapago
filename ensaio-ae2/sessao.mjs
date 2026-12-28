// Sessão viva do jogo para o ensaio: abre uma página, deixa o desenho PARADO e
// executa pedaços de código mandados por HTTP, para uma abertura servir a muitas imagens.
// Uso: node ensaio-ae2/sessao.mjs PORTA "semente=42&modo=artistico" [largura altura] [dist]
//   curl --data-binary @roteiro.js http://127.0.0.1:PORTA/     (async function body: p, h)
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { abrirChromium, abrirPreview } from '../tools/navegador.mjs';
const [porta, consulta, L = '720', A = '1280', dist] = process.argv.slice(2);
const base = await abrirPreview(dist || undefined);
const b = await abrirChromium();
const p = await b.newPage({ viewport: { width: Number(L), height: Number(A) } });
const erros = [];
p.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('PLANO')) erros.push(m.text().slice(0, 1500)); });
p.on('pageerror', (e) => erros.push(`PAGE ${e.message}`));
await p.addInitScript(() => {
  window.__q = 0; window.__livre = Infinity;
  let g;
  Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get: () => g, set(v) {
    g = v;
    const o = v.pipeline.render.bind(v.pipeline);
    // Parado, o jogo anda e não desenha: cada roteiro pede os quadros que quer.
    v.pipeline.render = (s, c) => { window.__cena = s; window.__cam = c; if (window.__livre <= 0) return; window.__livre--; window.__posar?.(); window.__q++; return o(s, c); };
  } });
});
// `lugar=X,Z` no lugar de x e z: a janela abre em volta do ponto (múltiplo de 16, como na captura).
const lugar = /lugar=([-\d.]+),([-\d.]+)/.exec(consulta)?.slice(1).map(Number);
const url = lugar ? consulta.replace(/lugar=[^&]*/, `x=${Math.round((lugar[0] - 40) / 16) * 16}&z=${Math.round((lugar[1] - 40) / 16) * 16}`) : consulta;
await p.goto(`${base}?${url}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForFunction(() => window.__q >= 3, null, { timeout: 240000 });
const h = {
  erros,
  /** Desenha n quadros e para. */
  quadros: async (n = 2) => {
    await p.evaluate((n) => { window.__alvo = window.__q + n; window.__livre = n; }, n);
    await p.waitForFunction(() => window.__q >= window.__alvo, null, { timeout: 240000 });
  },
  foto: async (saida, clip) => { await p.screenshot({ path: saida, timeout: 240000, ...(clip ? { clip } : {}) }); return saida; },
  /** Segura lobo, câmera, data e clima: { x, z, yaw, alt, clima, mes, dia, hora, foco: [dx, dz], fogo, cheia, poca }. */
  cena: async (c) => {
    await p.addStyleTag({ content: 'body > :not(canvas):not(:has(canvas)) { visibility: hidden !important }' });
    await p.evaluate((c) => {
      const G = window.__GALAPAGO__;
      window.__c = { ...window.__c, ...c };
      c = window.__c;
      if (c.x !== undefined) { const [ox, oz] = G.janela.origem; G.corpo.pos.x = (c.x - ox) * 32; G.corpo.pos.y = (c.z - oz) * 32; }
      G.porMomento({ clima: c.clima ?? 'limpo', mes: c.mes ?? 1, dia: c.dia, hora: c.hora ?? 10, cheia: c.cheia, poca: c.poca }, true);
      const t = G.tempo.segundos;
      if (c.alt) G.rig.setHeight(c.alt); // altura da vista em metros; grande demais, o jogo corta na maior
      if (c.zoom && c.zoom !== window.__zoom) { G.rig.zoomBy(c.zoom / (window.__zoom ?? 1)); window.__zoom = c.zoom; }
      window.__posar = () => {
        G.tempo.segundos = t; G.corpo.rota = [];
        if (c.x !== undefined) { const [ox, oz] = G.janela.origem; G.corpo.pos.x = (c.x - ox) * 32; G.corpo.pos.y = (c.z - oz) * 32; }
        const r = G.world.wolf.root.position, f = c.foco ?? [0, 0];
        if (c.rumo !== undefined) G.corpo.rumo = c.rumo;
        G.rig.yaw = c.yaw ?? 0; G.rig.focusOn(r.x + f[0], r.y + G.world.wolf.foot + 0.55, r.z + f[1]);
      };
      if (c.fogo) { const r = G.world.wolf.root.position; G.atearEmVolta({ x: r.x, z: r.z }); }
    }, c);
  },
  plano: async (quais) => {
    // O arquivo é relido a cada vez; o anterior se desinstala antes.
    await p.evaluate(() => window.PLANO?.sair?.());
    await p.evaluate(readFileSync(new URL('./plano.js', import.meta.url), 'utf8'));
    return p.evaluate((q) => window.PLANO.usar(q), quais);
  },
  /** As instâncias mais perto do lobo com o nome pedido: [x, y, z, escala, nome]. */
  acha: (nome, n = 6) => p.evaluate(([nome, n]) => {
    const re = new RegExp(nome), r = window.__GALAPAGO__.world.wolf.root.position, out = [];
    window.__cena.traverse((o) => {
      if (!re.test(o.name) || !o.visible) return;
      const e = o.matrixWorld.elements;
      if (!o.isInstancedMesh) { const s = o.geometry?.boundingSphere?.center; if (s) out.push([s.x + e[12], s.y + e[13], s.z + e[14], 1, o.name]); return; }
      const a = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) out.push([a[i * 16 + 12] + e[12], a[i * 16 + 13] + e[13], a[i * 16 + 14] + e[14], Math.hypot(a[i * 16 + 4], a[i * 16 + 5], a[i * 16 + 6]), o.name]);
    });
    const d = (q) => Math.hypot(q[0] - r.x, q[2] - r.z);
    return out.sort((a, b) => d(a) - d(b)).slice(0, n).map((q) => q.map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
  }, [nome, n]),
  dados: () => p.evaluate(() => ({ ...window.__GALAPAGO__.pipeline.getStats(), lobo: window.__GALAPAGO__.world.wolf.root.position })),
  js: (f, a) => p.evaluate(f, a),
};
await p.waitForTimeout(6000);
await p.evaluate(() => { window.__livre = 0; });
createServer((req, res) => {
  let t = '';
  req.on('data', (d) => (t += d)).on('end', async () => {
    erros.length = 0;
    try {
      const F = Object.getPrototypeOf(async () => {}).constructor;
      const r = await new F('p', 'h', t)(p, h);
      res.end(`${JSON.stringify(r, null, 1) ?? 'ok'}\n${erros.slice(0, 6).join('\n')}\n`);
    } catch (e) { res.end(`FALHOU ${e.stack}\n${erros.slice(0, 6).join('\n')}\n`); }
  });
}).listen(Number(porta), '127.0.0.1', () => console.log('pronta', porta));
