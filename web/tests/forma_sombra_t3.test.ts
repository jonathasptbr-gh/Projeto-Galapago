import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formaSombraT3, validarFloraT3 } from '../src/copa_t3_view';

// D-L3: a sombra da copa T3 é uma forma opaca simples, fechada e por dentro da copa.
const malhas = validarFloraT3(JSON.parse(readFileSync(new URL('../public/data/flora_t3.json', import.meta.url), 'utf8')));

describe('D-L3: forma da sombra da copa T3', () => {
  it.each(['Folhas_Carvalho_0', 'Folhas_Salgueiro_0', 'Folhas_Conifera_0'])('%s: 120 triângulos, fechada, para fora e dentro da copa', (nome) => {
    const m = malhas[nome];
    const f = formaSombraT3(m);
    expect(f.indices.length / 3).toBe(120);
    // Fechada: cada aresta orientada aparece uma vez, e a oposta também.
    const arestas = new Set<string>();
    for (let t = 0; t < f.indices.length; t += 3) {
      for (let k = 0; k < 3; k++) arestas.add(`${f.indices[t + k]}>${f.indices[t + ((k + 1) % 3)]}`);
    }
    for (const a of arestas) expect(arestas.has(a.split('>').reverse().join('>'))).toBe(true);
    // Volume com sinal positivo: faces para fora.
    let vol = 0;
    const p = (i: number) => [f.posicoes[i * 3] - f.centros[0], f.posicoes[i * 3 + 1] - f.centros[1], f.posicoes[i * 3 + 2] - f.centros[2]];
    for (let t = 0; t < f.indices.length; t += 3) {
      const [a, b, c] = [p(f.indices[t]), p(f.indices[t + 1]), p(f.indices[t + 2])];
      vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    expect(vol).toBeGreaterThan(0);
    // Dentro da caixa da folhagem (com a folga do billboard).
    let lado = 0;
    for (let i = 2; i < m.b.length; i += 4) lado = Math.max(lado, m.b[i]);
    for (let e = 0; e < 3; e++) {
      let mn = Infinity, mx = -Infinity;
      for (let i = e; i < m.v.length; i += 3) { mn = Math.min(mn, m.v[i]); mx = Math.max(mx, m.v[i]); }
      for (let i = e; i < f.posicoes.length; i += 3) {
        expect(f.posicoes[i]).toBeGreaterThanOrEqual(mn - lado);
        expect(f.posicoes[i]).toBeLessThanOrEqual(mx + lado);
      }
    }
  });
});
