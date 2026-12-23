import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { baciasDescritasNaArea, descreverBacia, distanciaALinha, esquecerBacias, tetoNivelAguaEm, type Bacia, type Passagem } from '../src/sim/mapa/hidrografia';
import { MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaComBordaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { laminaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { laminaDaBaixada, type Lamina } from './apoio/lamina';

/**
 * B60: a baixada cheia no caminho do rio. Nenhuma lagoa fica no nível de cima
 * sobre o chão de baixo, e o chão não tem degrau onde a baixada mais perto
 * muda. As bacias são varridas inteiras: a regra, não um lugar.
 */
/** Semente → pontos molhados das lagoas antes da regra, quando a pior ficava 1,5 a 2,6 u no ar. */
const MOLHADOS_ANTES: ReadonlyMap<number, number> = new Map([[2, 3914], [9, 12474], [12, 9518], [14, 6247]]);
const SEMENTES = [...MOLHADOS_ANTES.keys()];
const GRADES = [[0, 0], [0, 1], [1, 1], [0, 2], [1, 2]] as const;

function comBaixadas(s: number): Array<{ b: Bacia; pas: Passagem[] }> {
  return GRADES.flatMap(([gx, gz]) => {
    const b = descreverBacia(gx, gz, s, baseJogo);
    return b.rios.map((r) => ({ b, pas: r.passagens }));
  });
}

/** A lâmina no ar em volta de cada lagoa de baixada. */
function laminasNoAr(s: number): Lamina[] {
  return comBaixadas(s).flatMap(({ pas }) => pas.filter((pa) => pa.lagoa || pa.lagoas.length).map((pa) => laminaDaBaixada(pa, s)));
}

/** A pior lagoa da semente, com os pontos molhados de todas. */
function maiorLaminaNoAr(s: number): Lamina {
  const todas = laminasNoAr(s);
  const pior = todas.reduce((a, b) => (b.alto > a.alto ? b : a));
  return { ...pior, molhados: todas.reduce((n, l) => n + l.molhados, 0) };
}

/** Degraus do chão (u, em 1/512 de u) onde a baixada mais perto troca, longe do corte do rio. */
function degrausNaTroca(s: number): number[] {
  const out: number[] = [];
  for (const { b, pas } of comBaixadas(s)) {
    const rio = b.rios.find((r) => r.passagens === pas)!;
    for (let k = 1; k < pas.length; k++) {
      const [a, c] = [pas[k - 1], pas[k]];
      const dif = (x: number, z: number): number => distanciaALinha(a.linha, x, z) - distanciaALinha(c.linha, x, z);
      const x0 = Math.max(a.caixa[0], c.caixa[0]), x1 = Math.min(a.caixa[2], c.caixa[2]);
      const z0 = Math.max(a.caixa[1], c.caixa[1]), z1 = Math.min(a.caixa[3], c.caixa[3]);
      for (let z = z0; z < z1; z += 2) for (let x = x0; x < x1; x += 1) {
        if (dif(x, z) * dif(x + 1, z) > 0) continue;
        let e = x, d = x + 1;
        while (d - e > 1 / 512) {
          const m = (e + d) / 2;
          if (dif(e, z) * dif(m, z) <= 0) d = m; else e = m;
        }
        if (distanciaALinha(a.linha, e, z) > Math.min(a.alcance, c.alcance) || distanciaALinha(rio.fino, e, z) < 4) continue;
        out.push(Math.abs(alturaProcedural(e, z, s) - alturaProcedural(d, z, s)));
      }
    }
  }
  return out;
}

describe('B60 — baixada encaixada', () => {
  beforeEach(() => esquecerBacias());
  afterEach(() => {
    MONTANHA.ligada = false;
    esquecerBacias();
  });

  it.each(SEMENTES)('semente %i: a lagoa acaba na soleira, sem lâmina no ar, e não some', (s) => {
    const agora = maiorLaminaNoAr(s);
    expect(agora.alto, `${agora.x},${agora.z}`).toBeLessThan(0.5);
    // Só perde a água pendurada.
    expect(agora.molhados).toBeGreaterThan(MOLHADOS_ANTES.get(s)! * 0.8);
  }, 60_000); // ~8 s; a varredura inteira passa dos 20 s com a máquina ocupada

  // Os pontos molhados de cada lagoa antes da regra; nenhuma tinha lâmina no ar.
  it.each([
    [200, [403, 545, 278, 503, 1798, 797, 520, 461, 674, 1031]],
    [204, [590, 868, 815, 655, 421, 495, 335, 404, 761, 746, 749]],
  ] as const)('semente %i: a lagoa sem lâmina no ar não some debaixo do aterro de outra baixada', (s, antes) => {
    const agora = laminasNoAr(s);
    expect(agora).toHaveLength(antes.length);
    antes.forEach((molhados, i) => expect(agora[i].molhados, `${agora[i].x},${agora[i].z}`).toBeGreaterThan(molhados * 0.6));
  }, 60_000);

  it.each([22, 42, 12].flatMap((s) => [[s, 0], [s, 1], [s, 2]]))('semente %i: com a MONTANHA ligada, as lagoas das bacias em volta dela também acabam na soleira (terço %i)', (s, terco) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), R = RAIO_MACICO;
    const lagoas = baciasDescritasNaArea(m.x - R, m.z - R, m.x + R, m.z + R, s, baseJogo)
      .flatMap((b) => b.rios.flatMap((r) => r.passagens)).filter((pa) => pa.lagoa || pa.lagoas.length).filter((_, i) => i % 3 === terco);
    expect(lagoas.length).toBeGreaterThan(0);
    for (const pa of lagoas) {
      const l = laminaDaBaixada(pa, s);
      expect(l.alto, `${l.x},${l.z}`).toBeLessThan(0.6);
    }
  }, 60_000);

  it('o chão desce em rampa de um aterro ao outro, sem degrau na troca', () => {
    const d = SEMENTES.flatMap(degrausNaTroca);
    expect(d.length).toBeGreaterThan(100);
    expect(d.filter((v) => v > 0.3)).toEqual([]);
  });

  it('a malha desenhada também não tem água no ar, e o teto do nível segue valendo', () => {
    // O chunk da semente 12 em que a lâmina ficava 2,58 u no ar antes da regra.
    const s = 12, x = 335.5, z = 601.5;
    const l = laminaDoCampo(gerarChunkRelevo(Math.floor(x / TAMANHO_CHUNK), Math.floor(z / TAMANHO_CHUNK), s))!;
    let alto = 0, anel = 0;
    for (let i = 0; i < l.prof.length; i++) {
      if (!l.anel[i]) continue;
      anel++;
      alto = Math.max(alto, l.prof[i]);
      const wx = l.pos[i * 3], wz = l.pos[i * 3 + 2];
      expect(tetoNivelAguaEm(wx, wz, s, baseJogo)).toBeGreaterThanOrEqual(aguaComBordaEm(wx, wz, s).agua!.nivel);
    }
    expect(anel).toBeGreaterThan(10);
    expect(alto).toBeLessThan(0.8);
  });
});
