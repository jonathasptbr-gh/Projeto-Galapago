import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BAIXADA, descreverBacia, distanciaALinha, esquecerBacias, tetoNivelAguaEm, type Bacia, type Passagem } from '../src/sim/mapa/hidrografia';
import { aguaComBordaEm, alturaProcedural, baseJogo } from '../src/sim/mapa/relevo';
import { LAMINA_A_VISTA, laminaDaBaixada, lugarComLaminaNoAr, type Lamina } from '../src/sim/mapa/lamina_no_ar';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { laminaDoCampo } from '../src/sim/mapa/margem_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * B60: a baixada cheia no caminho do rio. Com a opção ligada, nenhuma lagoa
 * fica no nível de cima sobre o chão de baixo, e o chão não tem degrau onde a
 * baixada mais perto muda. As bacias são varridas inteiras: a regra, não um lugar.
 */
const SEMENTES = [2, 9, 12, 14];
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

/** O pior ponto de cada semente com a opção desligada (a varredura é cara: uma vez só). */
const piores = new Map<number, Lamina>();
function piorDesligada(s: number): Lamina {
  let p = piores.get(s);
  if (!p) piores.set(s, p = maiorLaminaNoAr(s));
  return p;
}

describe('B60 — baixada encaixada', () => {
  beforeEach(() => esquecerBacias());
  afterEach(() => {
    BAIXADA.encaixada = false;
    esquecerBacias();
  });

  it.each(SEMENTES)('semente %i: desligada, há lâmina no ar; ligada, a lagoa acaba na soleira', (s) => {
    const antes = piorDesligada(s);
    expect(antes.alto).toBeGreaterThan(0.9);
    BAIXADA.encaixada = true;
    esquecerBacias();
    const depois = maiorLaminaNoAr(s);
    expect(depois.alto, `${depois.x},${depois.z}`).toBeLessThan(0.5);
    // A lagoa não some: só perde a água pendurada.
    expect(depois.molhados).toBeGreaterThan(antes.molhados * 0.8);
  }, 60_000); // ~8 s; a varredura inteira passa dos 20 s com a máquina ocupada

  it.each([200, 204])('semente %i: a lagoa sem lâmina no ar não some debaixo do aterro de outra baixada', (s) => {
    const antes = laminasNoAr(s);
    BAIXADA.encaixada = true;
    esquecerBacias();
    const depois = laminasNoAr(s);
    let sadias = 0;
    antes.forEach((l, i) => {
      if (l.alto > 0.35 || l.molhados < 20) return;
      sadias++;
      expect(depois[i].molhados, `${l.x},${l.z}`).toBeGreaterThan(l.molhados * 0.6);
    });
    expect(sadias).toBeGreaterThan(3);
  }, 60_000);

  it.each([2, 12, 14])('semente %i: o botão leva à lâmina no ar, a mesma com a opção ligada ou não', (s) => {
    const { x, z } = piorDesligada(s);
    const desligada = lugarComLaminaNoAr(x, z, s)!;
    expect(desligada.alto).toBeGreaterThanOrEqual(LAMINA_A_VISTA);
    BAIXADA.encaixada = true;
    esquecerBacias();
    // A água do jogo já consultada no lugar não muda com a procura.
    const { x: px, z: pz } = desligada;
    const antes = [alturaProcedural(px, pz, s), aguaComBordaEm(px, pz, s).agua];
    expect(lugarComLaminaNoAr(x, z, s)).toEqual(desligada);
    expect(BAIXADA.encaixada).toBe(true);
    expect([alturaProcedural(px, pz, s), aguaComBordaEm(px, pz, s).agua]).toEqual(antes);
  }, 60_000);

  it('o chão desce em rampa de um aterro ao outro, sem degrau na troca', () => {
    const grandes = (): [number, number] => {
      const d = SEMENTES.flatMap(degrausNaTroca);
      return [d.length, d.filter((v) => v > 0.3).length];
    };
    const [n, antes] = grandes();
    expect(n).toBeGreaterThan(100);
    expect(antes).toBeGreaterThan(20);
    BAIXADA.encaixada = true;
    esquecerBacias();
    expect(grandes()).toEqual([n, 0]);
  });

  it('a malha desenhada também não tem água no ar, e o teto do nível segue valendo', () => {
    // O chunk do pior ponto da semente 12 com a opção desligada, achado pela regra.
    const s = 12;
    const { x, z } = piorDesligada(s);
    const maior = (): number => {
      const c = gerarChunkRelevo(Math.floor(x / TAMANHO_CHUNK), Math.floor(z / TAMANHO_CHUNK), s);
      const l = laminaDoCampo(c)!;
      let alto = 0;
      for (let i = 0; i < l.prof.length; i++) {
        if (!l.anel[i]) continue;
        alto = Math.max(alto, l.prof[i]);
        const wx = l.pos[i * 3], wz = l.pos[i * 3 + 2];
        expect(tetoNivelAguaEm(wx, wz, s, baseJogo)).toBeGreaterThanOrEqual(aguaComBordaEm(wx, wz, s).agua!.nivel);
      }
      return alto;
    };
    expect(maior()).toBeGreaterThan(1.5);
    BAIXADA.encaixada = true;
    esquecerBacias();
    expect(maior()).toBeLessThan(0.8);
  });
});
