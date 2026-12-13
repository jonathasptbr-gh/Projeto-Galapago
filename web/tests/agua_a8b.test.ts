import { describe, expect, it } from 'vitest';
import { LARGURA_BANCO, descreverBacia } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, aguaFixaEm, baseJogo, decorDaMargemDoRelevo, margemVivaDoRelevo } from '../src/sim/mapa/relevo';
import { pertoDaAguaNaArea } from '../src/sim/mapa/grama_chunk';

/** Água A8b — margem viva: olho d'água, praia × barranco, pedras da beira, grama sem degrau. */
const SEMENTES = [42, 7];
const BACIAS = [-1, 0, 1];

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
          // O meio da corda fica do lado de DENTRO da curva.
          const mx = (ax + cx) / 2 - bx0, mz = (az + cz) / 2 - bz0, lm = Math.hypot(mx, mz);
          const raio = 1.5 + (r.raios[Math.round((i / nf) * (r.raios.length - 1))] ?? 1) * 0.7;
          const dentro = margemVivaDoRelevo(bx + (mx / lm) * raio, bz + (mz / lm) * raio, semente);
          const fora = margemVivaDoRelevo(bx - (mx / lm) * raio, bz - (mz / lm) * raio, semente);
          // Curva fraca: o sinal pode vir de outro trecho mais perto; só a curva clara conta.
          if (Math.max(Math.abs(dentro.curva), Math.abs(fora.curva)) < 0.25) continue;
          curvas++;
          // O lado de fora de um meandro pode estar mais perto de OUTRO trecho
          // (a alça vizinha): vale o sinal do lado em que a curva é clara.
          if (Math.abs(dentro.curva) >= 0.25) expect(dentro.curva, `${semente} ${gx},${gz} i=${i}`).toBeGreaterThan(0);
          if (Math.abs(fora.curva) >= 0.25) expect(fora.curva, `${semente} ${gx},${gz} i=${i}`).toBeLessThan(0);
        }
      }
    }
    expect(curvas).toBeGreaterThan(20);
  });

  it('pedras e seixos ficam na beira, e o olho d\'água tem o seu anel de pedras', () => {
    const decor = decorDaMargemDoRelevo(-160, -160, 320, 320, 42);
    const rochas = decor.filter((d) => d.tipo === 'rocha');
    expect(rochas.length).toBeGreaterThan(150);
    for (const d of rochas) {
      // Nem longe na terra nem no meio do canal: a até ~1,2 u da linha d'água
      // — ou até o fim do banco de cascalho (R2), na curva de dentro.
      const b = aguaComBordaEm(d.x, d.z, 42).borda;
      expect(b, `${d.x},${d.z}`).toBeLessThan(0.45);
      expect(b, `${d.x},${d.z}`).toBeGreaterThan(-1.3 - LARGURA_BANCO);
      if (b < -1.3) expect(margemVivaDoRelevo(d.x, d.z, 42).curva, `${d.x},${d.z}`).toBeGreaterThanOrEqual(0);
    }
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
    const perto = pertoDaAguaNaArea(80, 160, 64, 48, 42)!;
    expect(perto).toBeDefined();
    let agua = 0, longe = 0, meio = 0;
    for (let z = 160; z < 208; z += 0.37) for (let x = 80; x < 144; x += 0.41) {
      const b = aguaComBordaEm(x, z, 42).borda;
      const k = perto(x, z);
      // R1: no gramado uns fios entram até ~0,45 u na água rasa; mais
      // fundo, nenhum nasce (`GRAMA_SOME` = 0,3).
      if (b > 0.65) { expect(k).toBeLessThan(0.3); agua++; }
      if (b < -3) { expect(k).toBe(1); longe++; }
      if (b < -0.8 && b > -1.2 && k > 0.05 && k < 0.95) meio++;
    }
    // Há água, terra longe e uma faixa de transição (não um degrau).
    expect(agua).toBeGreaterThan(100);
    expect(longe).toBeGreaterThan(100);
    expect(meio).toBeGreaterThan(50);
  });
});
