// Lote 9: mede, para cada tronco com copa T3, os triângulos que nunca ganham
// pixel na tela e no mapa de sombra (`corte.mjs`). Saída em candidates/corte
// (fora do git): `corte.json` com as máscaras e o resumo por malha.
//   node tools/flora/cli-corte.mjs [--so Mata_0,Carvalho_1] [--workers 4]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { calcularCorte, paraBits, assinaturaTronco } from './corte.mjs';
import { gerarAtlas } from './t3.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(DIR, '../../web/public/data');
const ler = (n) => JSON.parse(readFileSync(path.join(DATA, n), 'utf8'));

if (isMainThread) {
  const arg = (n, p) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : p; };
  const so = arg('--so', '')?.split(',').filter(Boolean);
  const nw = Number(arg('--workers', '4'));
  const assets = [ler('flora.json'), ler('flora_f1.json')];
  const t3 = ler('flora_t3.json').meshes;
  const tarefas = [];
  for (const a of assets) for (const nome of Object.keys(a.meshes)) {
    const m = /^Troncos_([A-Za-z]+_\d+)$/.exec(nome);
    // O salgueiro fica inteiro: as cortinas balançam no pêndulo em volta do tronco.
    if (!m || !t3[`Folhas_${m[1]}`] || m[1].startsWith('Salgueiro') || (so.length && !so.includes(m[1]))) continue;
    tarefas.push(m[1]);
  }
  const res = {};
  let i = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: Math.min(nw, tarefas.length) }, async () => {
    while (i < tarefas.length) {
      const nome = tarefas[i++];
      res[nome] = await new Promise((ok, falha) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: { nome } });
        w.once('message', ok);
        w.once('error', falha);
      });
      const r = res[nome];
      console.log(`${nome.padEnd(16)} tri ${String(r.tri).padStart(5)}  tela fica ${r.telaFica} (${(100 * r.telaFica / r.tri).toFixed(0)}%)  sombra fica ${r.sombraFica} (${(100 * r.sombraFica / r.tri).toFixed(0)}%)  abaixo da copa ${r.fixo}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
  }));
  const saida = path.join(DIR, 'candidates/corte');
  mkdirSync(saida, { recursive: true });
  writeFileSync(path.join(saida, 'corte.json'), JSON.stringify(res, null, 1));
  const soma = (k) => Object.values(res).reduce((s, r) => s + r[k], 0);
  console.log(`total tri ${soma('tri')}  tela fica ${soma('telaFica')}  sombra fica ${soma('sombraFica')}`);
} else {
  const { nome } = workerData;
  const a = { ...ler('flora.json').meshes, ...ler('flora_f1.json').meshes };
  const tronco = a[`Troncos_${nome}`], resumo = a[`Folhas_${nome}`];
  const copa = ler('flora_t3.json').meshes[`Folhas_${nome}`];
  const r = calcularCorte(tronco, copa, gerarAtlas(), resumo.y0);
  const soma = (x) => x.reduce((s, v) => s + v, 0);
  let fixo = 0;
  for (let t = 0; t < tronco.v.length / 9; t++) if (Math.min(tronco.v[t * 9 + 1], tronco.v[t * 9 + 4], tronco.v[t * 9 + 7]) < resumo.y0) fixo++;
  parentPort.postMessage({
    tri: tronco.v.length / 9, fixo, assinatura: assinaturaTronco(tronco),
    telaFica: soma(r.tela), sombraFica: soma(r.sombra), tela: paraBits(r.tela), sombra: paraBits(r.sombra),
  });
}
