// AC20 — censo de visibilidade nas estações do MAPA DE TESTES (mundo de ensaio,
// semente e configuração fixas do `dados/mapa_testes.json`). Fora do CI: as
// contagens (fragmentos, instâncias, texels) não dependem da GPU, então o
// SwiftShader serve; tempo, não.
//
// Uso (em web/, depois de `pnpm build`):
//   node bench/visibilidade_censo.mjs [--estacoes mata,campo] [--saida arq.json] [--largura 412 --altura 915]
//        [--partes tela,instancias,sombra] [--variantes grama-frente,opacos-antes,grama-recorte]
// O tamanho padrão é o do S24 em retrato (412 × 915 css; o jogo trava em
// 720p, então o alvo da cena sai 720 × 1600, o mesmo do aparelho).
import { writeFileSync } from 'node:fs';
import { abrirChromium, abrirPreview } from '../../tools/navegador.mjs';

const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i >= 0 ? process.argv[i + 1] : d;
};
const estacoes = arg('--estacoes', 'mata,campo,lago,margem,encosta').split(',');
const saida = arg('--saida', null);
const largura = Number(arg('--largura', 412));
const altura = Number(arg('--altura', 915));
const partes = arg('--partes', 'tela,instancias,sombra').split(',').filter(Boolean);
const variantes = arg('--variantes', 'grama-frente,opacos-antes,grama-recorte').split(',').filter(Boolean);

const base = await abrirPreview();
const b = await abrirChromium();
const resultado = { formato: 1, largura, altura, estacoes: {} };
try {
  const p = await b.newPage({ viewport: { width: largura, height: altura } });
  p.on('console', (m) => { if (m.text().startsWith('censo')) console.error(m.text()); });
  p.on('pageerror', (e) => console.error('pageerror', e.message));
  await p.goto(`${base}?ensaio=1&debug=1`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__GALAPAGO__?.mapaTestes?.(), null, { timeout: 300_000 });
  for (const est of estacoes) {
    const t0 = Date.now();
    const info = await p.evaluate(async (est) => {
      const g = window.__GALAPAGO__;
      const m = g.mapaTestes();
      const e = m.cfg.estacoes.find((s) => s.id === est);
      // Na cena da estação; `visitar` congela o roteiro do mapa.
      return { ...(await m.visitar(e)), buffer: g.pipeline.getSize() };
    }, est);
    const r = { ...info };
    for (const parte of partes) {
      const t = Date.now();
      r[parte] = await p.evaluate((parte) => window.__GALAPAGO__.visibilidade[parte](), parte);
      r[`${parte}_s`] = Math.round((Date.now() - t) / 100) / 10;
    }
    // As variantes do estudo (`visibilidade_etapas.ts`): a tela e as instâncias com cada uma ligada.
    for (const v of variantes) {
      const t = Date.now();
      r[`variante:${v}`] = await p.evaluate((v) => {
        const vis = window.__GALAPAGO__.visibilidade;
        const desfazer = vis.variante(v);
        try {
          return { tela: vis.tela(['grama-cartao-pre', 'grama-cartao', 'grama-cerda', 'chao', 'plantas', 'copas-pre', 'copas', 'moitas']), instancias: vis.instancias().tela };
        } finally {
          desfazer?.();
        }
      }, v);
      r[`variante:${v}_s`] = Math.round((Date.now() - t) / 100) / 10;
    }
    resultado.estacoes[est] = r;
    console.error(`${est}: ${Math.round((Date.now() - t0) / 1000)} s`);
  }
} finally {
  await b.close();
}
const texto = JSON.stringify(resultado, null, 1);
if (saida) writeFileSync(saida, `${texto}\n`);
else console.log(texto);
