// A conferência da água enxuta: as etapas `agua-enxuta` e `agua-lastro` do TESTE DE GPU pintam o mesmo que a água inteira?
//
//   node bench/agua_enxuta.mjs [--estacoes vagalumes,lago,alto] [--programas pasta]     em `web/`, depois de `pnpm build`
//
// No mesmo quadro parado, aplica as etapas do jogo (o texto delas é de `src/agua_enxuta.ts`) e conta os pixels que mudam.
// As três versões têm os pontos de contato zerados: a inteira é a etapa `agua-contato`. Sai com erro se algum pixel mudar.
// `--programas` guarda os textos, para medir o tamanho.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';
import { desenhar } from '../e2e/sem_desenho.mjs';

/** Na página: as versões no mesmo quadro parado, comparadas com a inteira. */
function comparar() {
  const g = window.__GALAPAGO__, r = g.pipeline.renderer, gl = r.getContext(), etapas = g.testeGpu.etapas(), textos = {}, mats = new Set();
  let cena = g.world.sun;
  while (cena.parent) cena = cena.parent;
  cena.traverse((o) => { if (o.name === 'lago_rio' || o.name === 'pocas_relevo') for (const m of [o.material].flat()) mats.add(m); });
  const { width: w, height: h } = r.domElement;
  const quadro = () => {
    g.testeGpu.desenharParado();
    r.setRenderTarget(null);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  const usar = (id) => {
    const e = etapas.find((x) => x.id === id), volta = e.aplicar();
    e.porQuadro?.();
    const px = quadro();
    if (id !== 'agua') for (const m of mats) {
      const p = r.properties.get(m).currentProgram?.program;
      if (p) for (const sh of gl.getAttachedShaders(p)) textos[`${id}_${m.id}.${gl.getShaderParameter(sh, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER ? 'frag' : 'vert'}`] = gl.getShaderSource(sh);
    }
    volta();
    return px;
  };
  const dif = (a, b) => { let n = 0, max = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d) n++; if (d > max) max = d; } return { pixels: n, max }; };
  // As etapas partem da água cheia.
  g.testeGpu.prepararAgua(['agua-2-3']);
  quadro();
  const com = quadro(), base = usar('agua-contato'), v = { contato: dif(base, com) };
  for (const id of ['agua-contato', 'agua-enxuta', 'agua-lastro']) v[id] = dif(base, usar(id));
  // O controle: a água escondida tem de mudar o quadro, senão a comparação não vê nada.
  v.sem_agua = dif(base, usar('agua'));
  v.voltou = dif(com, quadro());
  v.erro = gl.getError();
  v.quebrados = r.info.programs.filter((p) => p.diagnostics?.runnable === false).length;
  return { v, textos, tela: [w, h] };
}

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
const base = await abrirPreview(), b = await abrirChromium(), pasta = arg('programas', null);
const p = await b.newPage({ viewport: { width: 412, height: 826 }, hasTouch: true, isMobile: true });
p.on('pageerror', (e) => console.error('pageerror', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.error(m.text().slice(0, 600)); });
await p.goto(`${base}?ensaio=1&debug=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
let ruins = 0;
for (const id of arg('estacoes', 'vagalumes,lago,alto').split(',')) {
  await desenhar(p, false);
  await p.evaluate((id) => { const m = window.__GALAPAGO__.mapaTestes(); return m.visitar(m.cfg.estacoes.find((e) => e.id === id)); }, id);
  await desenhar(p, true);
  const { v, textos, tela } = await p.evaluate(comparar);
  const tamanhos = Object.fromEntries(Object.entries(textos).filter(([n]) => n.endsWith('.frag')).map(([n, t]) => [n, t.length]));
  const bom = v.sem_agua.pixels > 0 && !v.erro && !v.quebrados && ['agua-contato', 'agua-enxuta', 'agua-lastro', 'voltou'].every((k) => v[k].pixels === 0);
  if (!bom) ruins++;
  console.log(id, bom ? 'IGUAL' : 'DIFERENTE', tela.join('x'), JSON.stringify(v), JSON.stringify(tamanhos));
  if (pasta) {
    mkdirSync(join(pasta, id), { recursive: true });
    for (const [n, t] of Object.entries(textos)) writeFileSync(join(pasta, id, n), t);
  }
}
await b.close();
process.exit(ruins ? 1 : 0);
