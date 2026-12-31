import { describe, expect, it } from 'vitest';
import { descreverBacia, esquecerBacias } from '../src/sim/mapa/hidrografia';
import { PASSO_BACIA } from '../src/sim/mapa/bacia';
import { aguaFixaEm, baseJogo, tetoAguaFixaEm } from '../src/sim/mapa/relevo';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { alturaVisivel, alturaVisivelPeloTeto } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { origemDoSelo } from '../src/mundo_chunks';
import { PitchSemOclusaoMemo, pitchSemOclusaoSeparado } from '../src/sim/camera3d';
import { pitchSemOclusao } from './apoio/pitch';
import { Rng } from '../src/sim/rng';

/**
 * L1.1 (2026-12-15): o teto do nível da água fixa (`tetoAguaFixaEm`) nunca
 * fica abaixo do nível de `aguaFixaEm`, e a câmera e a altura visível que o
 * usam para pular a hidrografia dão o MESMO número (`Object.is`) da conta
 * inteira. Pontos sorteados, mais os do eixo dos rios, a foz (s ≈ 1) e as
 * quedinhas (o último bit da interpolação com `u = 1`).
 */

/** Pontos de prova perto da água das bacias em volta da célula `(gx, gz)`. */
function pontosDaAgua(s: number, gx0: number, gz0: number, rng: Rng): [number, number][] {
  const out: [number, number][] = [];
  for (let gz = gz0 - 1; gz <= gz0 + 1; gz++) for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) {
    const b = descreverBacia(gx, gz, s, baseJogo);
    for (let k = 0; k < 40; k++) {
      const a = rng.next() * Math.PI * 2, r = rng.next() * b.raioLago * 3;
      out.push([b.lagoX + Math.cos(a) * r, b.lagoZ + Math.sin(a) * r]);
    }
    for (const r of b.rios) {
      const nf = r.fino.length / 2 - 1;
      for (let i = 0; i <= nf; i += 3) {
        const x = r.fino[i * 2], z = r.fino[i * 2 + 1];
        out.push([x, z]);
        out.push([x + (rng.next() - 0.5) * 6, z + (rng.next() - 0.5) * 6]);
      }
      // A foz (s = 1) e o ponto antes dela.
      out.push([r.fino[nf * 2], r.fino[nf * 2 + 1]], [r.fino[nf * 2 - 2], r.fino[nf * 2 - 1]]);
      // As quedinhas: o segmento todo, em passos finos.
      const n = r.niveis.length - 1;
      for (let i = 0; i < n; i++) {
        if (!(r.queda[i] > 0)) continue;
        for (let u = 0; u <= 1; u += 1 / 32) {
          out.push([r.pontos[i * 2] + (r.pontos[i * 2 + 2] - r.pontos[i * 2]) * u,
            r.pontos[i * 2 + 1] + (r.pontos[i * 2 + 3] - r.pontos[i * 2 + 1]) * u]);
        }
      }
    }
  }
  return out;
}

describe('L1.1 — teto do nível da água fixa', () => {
  esquecerBacias();
  it.each([42, 7, 1234])('nunca abaixo do nível (semente %i)', (s) => {
    const [ox, oz] = origemDoSelo(s);
    const rng = new Rng(s * 31 + 5);
    const pontos = pontosDaAgua(s, Math.floor((ox + 40) / PASSO_BACIA), Math.floor((oz + 40) / PASSO_BACIA), rng);
    for (let k = 0; k < 20000; k++) pontos.push([ox - 40 + rng.next() * 160, oz - 40 + rng.next() * 160]);
    let comAgua = 0, falhas = 0, semTeto = 0;
    for (const [x, z] of pontos) {
      const a = aguaFixaEm(x, z, s);
      const teto = tetoAguaFixaEm(x, z, s);
      if (teto === -Infinity) semTeto++;
      if (!a) continue;
      comAgua++;
      if (!(a.nivel <= teto)) falhas++;
    }
    expect(falhas).toBe(0);
    // A prova cobre água de verdade e também pontos onde o teto já descarta.
    expect(comAgua).toBeGreaterThan(500);
    expect(semTeto).toBeGreaterThan(1000);
  });
});

describe('L1.1 — mesmo número com o teto', () => {
  it.each([42, 7])('câmera e altura visível iguais bit a bit (semente %i)', (s) => {
    const [ox, oz] = origemDoSelo(s);
    const mapa = gerarJanela(ox, oz, s);
    const rng = new Rng(s + 99);
    const chao = (x: number, z: number) => alturaChao(mapa.relevo, x, z, mapa.semente);
    let amostras = 0, contas = 0;
    const alturas = {
      chao: (x: number, z: number) => (amostras++, chao(x, z)),
      nivel: (x: number, z: number) => (contas++, aguaFixaEm(x, z, mapa.semente)?.nivel ?? null),
      teto: (x: number, z: number) => tetoAguaFixaEm(x, z, mapa.semente),
    };
    const visivel = (x: number, z: number) => alturaVisivel(mapa, x, z);
    // Metade dos focos perto da água (onde a água pode subir a câmera).
    const agua = pontosDaAgua(s, Math.floor((ox + 40) / PASSO_BACIA), Math.floor((oz + 40) / PASSO_BACIA), rng)
      .filter(([x, z]) => x > ox + 4 && x < ox + 76 && z > oz + 4 && z < oz + 76);
    let casos = 0, mexeu = 0;
    const memo = new PitchSemOclusaoMemo();
    for (let k = 0; k < 900; k++) {
      const [x, z] = k % 2 && agua.length ? agua[Math.floor(rng.next() * agua.length)] : [ox + 4 + rng.next() * 72, oz + 4 + rng.next() * 72];
      const foco = { x, y: visivel(x, z) + 0.55 - rng.next() * 0.6, z };
      const yaw = rng.next() * Math.PI * 2;
      const pitch = -0.3 - rng.next() * 1.0;
      const a = pitchSemOclusao(visivel, foco, yaw, pitch);
      const b = pitchSemOclusaoSeparado(alturas, foco, yaw, pitch);
      expect(Object.is(a, b), `${x} ${z} ${yaw} ${pitch}: ${a} × ${b}`).toBe(true);
      // Pela memória do D-L4 (o caminho do jogo), com as alturas separadas.
      expect(Object.is(memo.calcular(alturas, foco, yaw, pitch, mapa, 0), a)).toBe(true);
      if (a !== pitch) mexeu++;
      casos++;
      // A altura visível pelo teto, no foco e num ponto qualquer perto.
      const qx = x + (rng.next() - 0.5) * 3, qz = z + (rng.next() - 0.5) * 3;
      expect(Object.is(alturaVisivelPeloTeto(mapa, x, z), visivel(x, z))).toBe(true);
      expect(Object.is(alturaVisivelPeloTeto(mapa, qx, qz), visivel(qx, qz))).toBe(true);
    }
    expect(casos).toBe(900);
    // Casos em que o relevo (ou a água) de fato sobe a câmera.
    expect(mexeu).toBeGreaterThan(20);
    // O ganho: a hidrografia inteira só numa fração pequena das amostras.
    expect(contas / amostras).toBeLessThan(0.05);
  });
});
