// Sessão viva do jogo para o ensaio do fogo em grão (VF1d): abre uma página, SEGURA o relógio dela (requestAnimationFrame e o
// carimbo do quadro) e roda pedaços de código mandados por HTTP, para uma abertura servir a muitas imagens.
// Uso: node ensaio-vf1-grao/sessao.mjs PORTA "semente=N&lugar=X,Z" [largura altura escala]
//   curl --data-binary @roteiro.js http://127.0.0.1:PORTA/     (corpo de função assíncrona: p, h)
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { abrirChromium, abrirPreview } from '../tools/navegador.mjs';
const [porta, consulta, L = '360', A = '780', E = '2'] = process.argv.slice(2);
const base = await abrirPreview();
const b = await abrirChromium();
const p = await b.newPage({ viewport: { width: Number(L), height: Number(A) }, deviceScaleFactor: Number(E), hasTouch: true, isMobile: true });
const erros = [];
p.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('VF1')) erros.push(m.text().slice(0, 1500)); });
p.on('pageerror', (e) => erros.push(`PAGE ${e.message}`));
await p.addInitScript(() => {
  // O relógio: solto até `__mao`; depois cada `__bate(dt, desenha)` é um quadro do jogo.
  const raf = window.requestAnimationFrame.bind(window), espera = new Map();
  let n = 0, agora = 0;
  window.__mao = false; window.__q = 0; window.__desenha = true;
  window.requestAnimationFrame = (f) => {
    const id = ++n;
    espera.set(id, f);
    if (!window.__mao) raf((t) => { agora = t; const g = espera.get(id); espera.delete(id); g?.(t); });
    return id;
  };
  window.cancelAnimationFrame = (id) => espera.delete(id);
  window.__bate = (dt, desenha) => {
    window.__desenha = desenha;
    agora += dt * 1000;
    const l = [...espera.values()]; espera.clear();
    for (const f of l) f(agora);
  };
  let g;
  Object.defineProperty(window, '__GALAPAGO__', { configurable: true, get: () => g, set(v) {
    g = v;
    const o = v.pipeline.render.bind(v.pipeline);
    v.pipeline.render = (s, c) => { window.__posar?.(); if (!window.__desenha) return; window.__q++; return o(s, c); };
  } });
});
const lugar = /lugar=([-\d.]+),([-\d.]+)/.exec(consulta)?.slice(1).map(Number);
const url = lugar ? consulta.replace(/lugar=[^&]*/, `x=${Math.round((lugar[0] - 40) / 16) * 16}&z=${Math.round((lugar[1] - 40) / 16) * 16}`) : consulta;
await p.goto(`${base}?${url}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForFunction(() => window.__q >= 3, null, { timeout: 240000 });
const h = {
  erros,
  /** Anda `seg` segundos em passos de `dt` sem desenhar, e desenha o último quadro (`limpos`: quadros desenhados no fim). */
  anda: async (seg, dt = 1 / 30, limpos = 1) => p.evaluate(async ([seg, dt, limpos]) => {
    const n = Math.max(limpos, Math.round(seg / dt));
    for (let k = 0; k < n; k++) { window.__bate(dt, k >= n - limpos); if (k % 10 === 9) await new Promise((r) => setTimeout(r)); }
    window.__GALAPAGO__.pipeline.renderer.getContext().finish();
  }, [seg, dt, limpos]),
  foto: async (saida, clip) => { await p.screenshot({ path: saida, ...(/jpg$/.test(saida) ? { quality: 88 } : {}), timeout: 240000, ...(clip ? { clip } : {}) }); return saida; },
  /** Segura lobo, câmera, data e clima: { x, z, yaw, rumo, alt, clima, mes, dia, hora, foco: [dx, dz], cheia }. */
  cena: async (c) => {
    await p.addStyleTag({ content: 'body > :not(canvas):not(:has(canvas)) { visibility: hidden !important }' });
    await p.evaluate((c) => {
      const G = window.__GALAPAGO__;
      c = window.__c = { ...window.__c, ...c };
      const por = () => { const [ox, oz] = G.janela.origem; G.corpo.pos.x = (c.x - ox) * 32; G.corpo.pos.y = (c.z - oz) * 32; };
      G.corpo._autoEspera = 1e9; G.corpo.autonomia = 'parado'; G.corpo.rota = [];
      por();
      G.vf1.porMomento({ clima: c.clima ?? 'limpo', mes: c.mes ?? 1, dia: c.dia, hora: c.hora ?? 10, cheia: c.cheia }, true);
      const t = G.tempo.segundos;
      G.rig.setHeight(c.alt ?? 18.75);
      window.__posar = () => {
        window.__antes?.();
        G.tempo.segundos = t; G.corpo.rota = [];
        if (!window.__solto) por();
        if (c.rumo !== undefined) G.corpo.olhar = { x: Math.sin(c.rumo), y: -Math.cos(c.rumo) };
        const f = c.foco ?? [0, 0];
        G.rig.yaw = c.yaw ?? 0; if (c.pitch) G.rig.pitch = c.pitch;
        G.rig.focusOn(c.x + f[0], G.vf1.altura(c.x, c.z) + 0.55, c.z + f[1]);
        window.__depois?.();
      };
    }, c);
  },
  /** (Re)carrega os efeitos do ensaio na página. */
  efeitos: async () => { await p.evaluate(() => window.VF1?.sair?.()); for (const f of ['../ensaio-vf1/efeitos.js', './grao.js']) await p.evaluate(readFileSync(new URL(f, import.meta.url), 'utf8')); },
  /** Aproxima (ou afasta) a câmera sem mexer no resto da cena. */
  perto: (alt, foco) => p.evaluate(([alt, foco]) => { window.__c.foco = foco; window.__c.alt = alt; window.__GALAPAGO__.rig.setHeight(alt); }, [alt, foco]),
  conta: () => p.evaluate(() => window.VF1.contaGrao()),
  dados: () => p.evaluate(() => ({ ...window.__GALAPAGO__.pipeline.getStats() })),
  js: (f, a) => p.evaluate(f, a),
};
await p.waitForTimeout(4000);
await p.evaluate(() => { window.__mao = true; });
createServer((req, res) => {
  let t = '';
  req.on('data', (d) => (t += d)).on('end', async () => {
    erros.length = 0;
    try {
      await p.evaluate(() => { window.__solto = false; });
      const F = Object.getPrototypeOf(async () => {}).constructor;
      const r = await new F('p', 'h', t)(p, h);
      res.end(`${JSON.stringify(r, null, 1) ?? 'ok'}\n${erros.slice(0, 6).join('\n')}\n`);
    } catch (e) { res.end(`FALHOU ${e.stack}\n${erros.slice(0, 6).join('\n')}\n`); }
  });
}).listen(Number(porta), '127.0.0.1', () => console.log('pronta', porta));
