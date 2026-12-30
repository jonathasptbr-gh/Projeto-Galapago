import { describe, expect, it } from 'vitest';
import { LARGURA_BANCO, descreverBacia } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, aguaFixaEm, baseJogo, decorDaMargemDoRelevo, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { pertoDaAguaNaArea } from '../src/sim/mapa/margem_grama';

/** Água A8b — margem viva: olho d'água, praia × barranco, pedras da beira, grama sem degrau. */
const SEMENTES = [42, 7];
const BACIAS = [-1, 0, 1];

/** O ponto fino do rio mais perto de (x, z) está a até ±8 pontos (4 u) de `i`. */
function desteTrecho(r: { fino: Float64Array }, i: number, x: number, z: number): boolean {
  let melhor = 0, d = Infinity;
  for (let k = 0; k < r.fino.length / 2; k++) {
    const e = Math.hypot(r.fino[k * 2] - x, r.fino[k * 2 + 1] - z);
    if (e < d) { d = e; melhor = k; }
  }
  return Math.abs(melhor - i) <= 8;
}

describe('água A8b — margem viva', () => {
  it('a nascente abre num olho d\'água redondo (sem a ponta em corte reto)', () => {
    let nascentes = 0;
    for (const semente of SEMENTES) for (const gz of BACIAS) for (const gx of BACIAS) {
      for (const r of descreverBacia(gx, gz, semente, baseJogo).rios) {
        const ox = r.pontos[0], oz = r.pontos[1];
        nascentes++;
        // Em toda a volta, até 0,6 u do centro (inclusive rio ACIMA), é água.
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const x = ox + Math.cos(a) * 0.6, z = oz + Math.sin(a) * 0.6;
          expect(aguaFixaEm(x, z, semente), `${semente} ${gx},${gz} ângulo ${k}`).not.toBeNull();
        }
        // E acaba: a 2,2 u rio acima já é terra.
        const dx = r.pontos[2] - ox, dz = r.pontos[3] - oz, l = Math.hypot(dx, dz);
        expect(aguaComBordaEm(ox - (dx / l) * 2.2, oz - (dz / l) * 2.2, semente).borda).toBeLessThan(0);
      }
    }
    expect(nascentes).toBeGreaterThan(10);
  });

  it('a praia fica na curva de dentro e o barranco na de fora', () => {
    let curvas = 0;
    for (const semente of SEMENTES) for (const gz of BACIAS) for (const gx of BACIAS) {
      for (const r of descreverBacia(gx, gz, semente, baseJogo).rios) {
        const nf = r.fino.length / 2 - 1;
        for (let i = 20; i < nf * 0.9; i += 40) {
          // N2: a margem lê a curva 2 u (4 pontos finos) rio acima — banco e
          // barranco ficam rio abaixo do ápice; a virada é medida lá.
          const j = i - 4;
          const ax = r.fino[(j - 6) * 2], az = r.fino[(j - 6) * 2 + 1];
          const bx0 = r.fino[j * 2], bz0 = r.fino[j * 2 + 1];
          const cx = r.fino[(j + 6) * 2], cz = r.fino[(j + 6) * 2 + 1];
          const bx = r.fino[i * 2], bz = r.fino[i * 2 + 1];
          const virada = (bx0 - ax) * (cz - bz0) - (bz0 - az) * (cx - bx0);
          if (Math.abs(virada) < 0.6) continue;
          // N6: o meandro pela largura vira a cada ~3–7 u; perto da inflexão o
          // lado da curva é ambíguo. Só a curva clara: a mesma virada 2 u
          // antes e depois (a regra procurada no rio, não num ponto fixo).
          const v = (c: number): number => {
            const a0 = (c - 6) * 2, b0 = c * 2, c0 = (c + 6) * 2;
            return (r.fino[b0] - r.fino[a0]) * (r.fino[c0 + 1] - r.fino[b0 + 1]) -
              (r.fino[b0 + 1] - r.fino[a0 + 1]) * (r.fino[c0] - r.fino[b0]);
          };
          if (Math.sign(v(j - 4)) !== Math.sign(virada) || Math.sign(v(j + 4)) !== Math.sign(virada)) continue;
          // O meio da corda fica do lado de DENTRO da curva.
          const mx = (ax + cx) / 2 - bx0, mz = (az + cz) / 2 - bz0, lm = Math.hypot(mx, mz);
          const raio = 1.5 + (r.raios[Math.round((i / nf) * (r.raios.length - 1))] ?? 1) * 0.7;
          const px = bx + (mx / lm) * raio, pz = bz + (mz / lm) * raio;
          const qx = bx - (mx / lm) * raio, qz = bz - (mz / lm) * raio;
          const dentro = margemVivaDoRelevo(px, pz, semente);
          const fora = margemVivaDoRelevo(qx, qz, semente);
          // Curva fraca: o sinal pode vir de outro trecho mais perto; só a curva clara conta.
          if (Math.max(Math.abs(dentro.curva), Math.abs(fora.curva)) < 0.25) continue;
          curvas++;
          // N6 (meandro pela largura, onda de 10–14 larguras): a alça vizinha
          // fica perto, e a amostra pode cair mais perto de OUTRO trecho. Pela
          // regra, só vale a amostra cujo ponto do rio mais perto é este trecho.
          if (Math.abs(dentro.curva) >= 0.25 && desteTrecho(r, i, px, pz)) {
            expect(dentro.curva, `${semente} ${gx},${gz} i=${i}`).toBeGreaterThan(0);
          }
          if (Math.abs(fora.curva) >= 0.25 && desteTrecho(r, i, qx, qz)) {
            expect(fora.curva, `${semente} ${gx},${gz} i=${i}`).toBeLessThan(0);
          }
        }
      }
    }
    expect(curvas).toBeGreaterThan(20);
  });

  it('pedras e seixos ficam na beira, e o olho d\'água tem o seu anel de pedras', () => {
    const decor = decorDaMargemDoRelevo(-160, -160, 320, 320, 42);
    const rochas = decor.filter((d) => d.tipo === 'rocha');
    expect(rochas.length).toBeGreaterThan(150);
    let foraDoBanco = 0;
    for (const d of rochas) {
      // Nem longe na terra nem no meio do canal: a até ~1,2 u da linha d'água
      // — ou até o fim do banco de cascalho (R2), na curva de dentro.
      const b = aguaComBordaEm(d.x, d.z, 42).borda;
      expect(b, `${d.x},${d.z}`).toBeLessThan(0.45);
      expect(b, `${d.x},${d.z}`).toBeGreaterThan(-1.3 - LARGURA_BANCO);
      if (b < -1.3 && margemVivaDoRelevo(d.x, d.z, 42).curva < 0) foraDoBanco++;
    }
    // Longe da água, só no banco da curva de dentro. Limite mudado na N6
    // (era: nenhuma): com o meandro pela largura a alça vizinha fica perto e
    // o seixo da ponta do banco (a ~1,4–1,6 u) pode ler a curva de OUTRO
    // trecho, fraca e de fora (−0,14 a −0,33). Medido: 4 de ~3000.
    expect(foraDoBanco / rochas.length).toBeLessThan(0.003);
    const b0 = descreverBacia(0, 0, 42, baseJogo);
    for (const r of b0.rios) {
      const perto = rochas.filter((d) => Math.hypot(d.x - r.pontos[0], d.z - r.pontos[1]) < 1.8);
      expect(perto.length).toBeGreaterThanOrEqual(5);
    }
    // Mesmo resultado recortado em pedaços (chunks) ou de uma vez.
    const pedaco = decorDaMargemDoRelevo(0, 144, 16, 160, 42);
    expect(pedaco).toEqual(decor.filter((d) => d.x >= 0 && d.x < 16 && d.z >= 144 && d.z < 160));
  });

  it('a grama some aos poucos pela distância real à água', () => {
    // Procedural: a janela de 64 × 48 u em volta de um ponto de rio (no meio
    // do primeiro rio de várias bacias e sementes), não uma coordenada fixa.
    let janelas = 0;
    for (const semente of SEMENTES) for (const [gx, gz] of [[0, 0], [1, 0], [0, 1]]) {
      const r = descreverBacia(gx, gz, semente, baseJogo).rios[0];
      if (!r) continue;
      const n = r.pontos.length / 2 - 1, i = Math.round(n * 0.4);
      const x0 = Math.floor(r.pontos[i * 2] / 16) * 16 - 32, z0 = Math.floor(r.pontos[i * 2 + 1] / 16) * 16 - 24;
      const perto = pertoDaAguaNaArea(x0, z0, 64, 48, semente)!;
      expect(perto).toBeDefined();
      let agua = 0, longe = 0, meio = 0, inteira = 0;
      for (let z = z0; z < z0 + 48; z += 0.37) for (let x = x0; x < x0 + 64; x += 0.41) {
        const b = aguaComBordaEm(x, z, semente).borda;
        const k = perto(x, z);
        // Chão da beira (2026-12-13): nada nasce na água, nem no gramado.
        if (b > 0.1) { expect(k).toBe(0); agua++; }
        if (b < -3) {
          // N1: a grama segue a altura acima da água, não a distância: na
          // planície aterrada da N6 (3 cm acima do nível até 12 u do rio) ela
          // é mais curta longe da água. Longe e alto, inteira.
          // A altura vem de uma grade de 1 u (na encosta a interpolação
          // fica abaixo da altura do ponto): longe, nunca abaixo do piso da
          // grama rente (0,55) e, na maior parte, inteira.
          expect(k, `${x.toFixed(1)},${z.toFixed(1)}`).toBeGreaterThanOrEqual(0.55);
          if (k === 1) inteira++;
          longe++;
        }
        if (b < -0.8 && b > -1.2 && k > 0.05 && k < 0.95) meio++;
      }
      // Há água, terra longe e uma faixa de transição (não um degrau).
      expect(agua, `${semente} ${gx},${gz}`).toBeGreaterThan(100);
      expect(longe).toBeGreaterThan(100);
      expect(inteira / longe, `${semente} ${gx},${gz}`).toBeGreaterThan(0.8);
      expect(meio, `${semente} ${gx},${gz}`).toBeGreaterThan(50);
      janelas++;
    }
    expect(janelas).toBeGreaterThan(4);
  });
});
