/** Sem cratera e sem nublado, com ACERTOS DA ÁGUA desligado, a água é bit a bit a mesma? Imprime a impressão digital; rodar em $S/atual e na fila e comparar. */
import { test } from 'vitest';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import aguaJson from '../../dados/agua.json';
import { gerarJanela } from '../src/sim/mapa/janela';
import { campoAguaDaJanela } from '../src/mundo_chunks';
import { geometriaPocas } from '../src/agua_relevo_view';
import { chover } from '../src/sim/chuva_agua';
import { chuva } from './apoio/agua';
const h = (...a: ArrayLike<number>[]) => { const x = createHash('sha1'); for (const v of a) x.update(Buffer.from(Float32Array.from(v).buffer)); return x.digest('hex').slice(0, 10); };
const geo = (g: THREE.BufferGeometry) => h(...['position', 'color', 'fluxoAgua', 'turvoAgua', 'margemAgua'].map((k) => g.getAttribute(k).array as ArrayLike<number>));
test('identica', () => {
  for (const s of [42, 7, 5]) {
    const m = gerarJanela(-48, -48, s), g = campoAguaDaJanela(m, aguaJson), o: string[] = [`inicial ${h(g.agua)}`, `bolsao ${h(g.bolsao!)}`];
    chuva(g, 0.5, 60); o.push(`chuva60 ${h(g.agua)}`, `malha ${geo(geometriaPocas(g, m))}`);
    chuva(g, 1, 120); o.push(`tempestade ${h(g.agua)} cheia ${g.sobeCheia.toFixed(3)}`, `malhaCheia ${geo(geometriaPocas(g, m))}`);
    chuva(g, 0, 60); o.push(`seca60 ${h(g.agua)}`);
    const m2 = gerarJanela(-32, -48, s), g2 = campoAguaDaJanela(m2, aguaJson);
    g2.copiarSobreposicaoDe(g, 16, 0); g2.preencherFaixaNova(g, 16, 0); o.push(`troca seca ${h(g2.agua)}`);
    // nublado (0,05): o que muda FORA da opção
    const n = campoAguaDaJanela(m, aguaJson), p = { n: 0 };
    for (let k = 0; k < 386 * 10; k++) { chover(n, 0.045, 0.1, p.n++); n.passo(0.1); }
    let c1 = 0; for (let i = 0; i < n.agua.length; i++) if (!n.rios.has(i) && n.agua[i] > 0.01) c1++;
    o.push(`nublado386s: encharque ${n.encharque.toFixed(3)} celulas>1cm ${c1}`);
    console.log(`semente ${s}\n  ` + o.join('\n  '));
  }
}, 160000);
