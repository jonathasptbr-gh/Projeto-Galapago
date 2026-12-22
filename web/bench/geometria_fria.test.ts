// GEOMETRIA FRIA DA FLORA (lote 8): quanto custa fazer, pela primeira vez, a
// geometria compartilhada de cada malha (`makeGeometry` com a cor em texto
// por vértice, mais os atributos da T3). Sem o aquecimento do boot
// (`aquecerGeometriasFlora`), isso cairia no job `flora` do primeiro chunk em
// que a espécie aparece. Node ≠ aparelho
// (~3×). Rodar: `tools/bench.sh bench/geometria_fria.test.ts`.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeGeometry } from '../src/world';
import { atributoT3 } from '../src/copa_t3_view';
import { lerT3 } from '../tests/apoio/flora';

const ler = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'));

it('custo frio da geometria por malha (os 8 maiores de cada arquivo)', () => {
  for (const f of ['flora_t3.bin', 'flora_estilo.json', 'flora_f1.json', 'flora.json', 'flora_estilo_copas.json']) {
    const meshes = (f === 'flora_t3.bin' ? lerT3() : ler(f)).meshes as Record<string, { v: number[]; n?: number[]; c: string[]; uv?: number[]; b?: number[] }>;
    const linhas: Array<[string, number, number]> = [];
    for (const [nome, m] of Object.entries(meshes)) {
      if (!m.c?.length) continue;
      const t = performance.now();
      makeGeometry({ v: m.v.slice(), n: m.n?.slice() ?? [], c: m.c.slice(), i: [], tri: m.c.length / 3 });
      if (m.uv && m.b) {
        atributoT3(m.uv, 2);
        atributoT3(m.b, 4);
      }
      linhas.push([nome, m.c.length, performance.now() - t]);
    }
    linhas.sort((a, b) => b[2] - a[2]);
    const total = linhas.reduce((s, l) => s + l[2], 0);
    console.info(`[geometria fria] ${f}: ${linhas.length} malhas, total ${total.toFixed(0)} ms · ${linhas.slice(0, 8).map(([n, v, ms]) => `${n} ${v}v ${ms.toFixed(1)}`).join(' · ')}`);
    expect(linhas.length).toBeGreaterThan(0);
  }
});
