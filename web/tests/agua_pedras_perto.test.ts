import { describe, expect, it } from 'vitest';
import { ALCANCE_MAX_PEDRA, LADO_MAX_AGUA, MAX_OBSTACULOS_AGUA } from '../src/agua_correnteza';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { aguaFixaEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';
import { Glsl, trecho } from './apoio/glsl';
import { obstaculoNaAgua, type Seg } from './apoio/obstaculo_agua';
import { FONTE_MINIMO_AGUA, compilar } from './apoio/shader';

const { vertexShader: VERT, fragmentShader: FRAG } = compilar(materialAguaRasa(), FONTE_MINIMO_AGUA);

/** Sorteio fixo (xorshift): o mesmo a cada rodada. */
function sorteio(semente: number): (a: number, b: number) => number {
  let s = semente;
  return (a, b) => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return a + ((s >>> 0) / 2 ** 32) * (b - a); };
}

/** A lista de um vértice, como índices. */
function listaEm(circulos: readonly (readonly [number, number, number])[]): (x: number, z: number) => number[] {
  const u = Array.from({ length: MAX_OBSTACULOS_AGUA }, (_, i) => circulos[i] ?? [0, 0, 0]).flat();
  const g = new Glsl(trecho(VERT, 'uniform float uAguaObstN;', 'uniform sampler2D tAguaSplat;'))
    .por({ uAguaObstN: circulos.length, uAguaObstCirculo: u });
  const f = g.funcao<number[]>('pedrasDoVertice');
  return (x, z) => {
    const [a, b] = f([x, z]);
    const vagas = Array.from({ length: MAX_OBSTACULOS_AGUA }, (_, v) => ((v < 8 ? a : b) >> (4 * (v & 7))) & 15);
    const fim = vagas.indexOf(0);
    return (fim < 0 ? vagas : vagas.slice(0, fim)).map((v) => v - 1);
  };
}

describe('as pedras perto na água', () => {
  it('o que o pixel descarta como longe não desenharia nada, em qualquer corrente', () => {
    const r = sorteio(77);
    const g = new Glsl(`${trecho(FRAG, '#include <common>', '#include <color_fragment>')}
      bool longe(vec3 o, float corre) { return aguaLongeDaPedra(o, vec2(1.0, 0.0), aguaAlcanceDaPedra(corre)); }`, ['BEIRA_VIVA']);
    let longe = 0, desenha = 0, maisLonge = 0;
    for (let i = 0; i < 60; i++) {
      const ang = r(0, Math.PI), meio = i % 3 ? r(0, 2.5) : 0, ra = r(0.05, 1.2), rb = r(0.05, 1.2);
      const ax = -Math.cos(ang) * meio, az = -Math.sin(ang) * meio;
      const seg: Seg = [ax, az, -ax, -az, ra], raio = meio + Math.max(ra, rb);
      const v = i % 4 ? r(0, 1.6) : 0, f = obstaculoNaAgua(FRAG, seg, 1, v, [rb, 1, 1]);
      const corre = Math.min(1.2, v);
      for (let k = 0; k < 150; k++) {
        const x = r(-raio - 2, raio + 8), z = r(-raio - 5, raio + 5);
        const pinta = f(x, z).some((n) => n !== 0);
        const fora = g.por({ vAguaXZ: [x, z] }).funcao<boolean>('longe')([0, 0, raio], corre);
        if (pinta) { desenha++; maisLonge = Math.max(maisLonge, Math.hypot(x, z) - raio); }
        if (fora) longe++;
        expect(fora && pinta, `seg ${seg.join()} v ${v} em ${x},${z}`).toBe(false);
      }
    }
    expect(longe).toBeGreaterThan(500);
    expect(desenha).toBeGreaterThan(500);
    // O limite da lista do vértice cobre a pedra que desenha mais longe.
    expect(maisLonge).toBeGreaterThan(3);
    expect(maisLonge).toBeLessThan(ALCANCE_MAX_PEDRA);
  });

  it('a ponta do V na corrente mais forte fica dentro do alcance da lista', () => {
    let maisLonge = 0;
    for (const raio of [0.6, 1, 1.5]) {
      const f = obstaculoNaAgua(FRAG, [0, 0, 0, 0, raio], 1, 1.6);
      for (let x = 3; x < raio + 8; x += 0.1) for (let z = 0; z < raio + 6; z += 0.1) {
        if (f(x, z).some((n) => n !== 0)) maisLonge = Math.max(maisLonge, Math.hypot(x, z) - raio);
      }
    }
    expect(maisLonge).toBeGreaterThan(5);
    expect(maisLonge).toBeLessThan(ALCANCE_MAX_PEDRA);
  });

  it('a lista do vértice tem todas as pedras ao alcance do triângulo, na ordem e sem repetir', () => {
    const r = sorteio(5);
    const circulos = Array.from({ length: MAX_OBSTACULOS_AGUA }, () => [r(-20, 20), r(-20, 20), r(0.1, 2)] as const);
    const lista = listaEm(circulos);
    for (let i = 0; i < 300; i++) {
      const x = r(-25, 25), z = r(-25, 25);
      const perto = circulos.flatMap(([cx, cz, raio], k) =>
        (Math.hypot(x - cx, z - cz) <= raio + ALCANCE_MAX_PEDRA + LADO_MAX_AGUA ? [k] : []));
      expect(lista(x, z)).toEqual(perto);
    }
    // As doze juntas cabem nas duas metades; sem pedra nenhuma, lista vazia.
    const juntas = listaEm(circulos.map(([, , raio]) => [0, 0, raio] as const));
    expect(juntas(1, 1)).toEqual(circulos.map((_, k) => k));
    expect(listaEm([])(0, 0)).toEqual([]);
  });

  it('nenhum triângulo da lâmina tem lado maior que a folga da lista', () => {
    let medidos = 0;
    for (const semente of [42, 7, 20261130]) {
      let achados = 0;
      for (let cz = -8; cz <= 8 && achados < 3; cz++) for (let cx = -8; cx <= 8 && achados < 3; cx++) {
        if (!aguaFixaEm(cx * 16 + 8, cz * 16 + 8, semente)) continue;
        const geo = geometriaAguaInterior(gerarChunkRelevo(cx, cz, semente));
        if (!geo) continue;
        achados++;
        const p = geo.getAttribute('position'), idx = geo.getIndex()!;
        for (let i = 0; i < idx.count; i += 3) for (let k = 0; k < 3; k++) {
          const a = idx.getX(i + k), b = idx.getX(i + ((k + 1) % 3));
          const lado = Math.hypot(p.getX(a) - p.getX(b), p.getZ(a) - p.getZ(b));
          if (lado > LADO_MAX_AGUA) expect(lado).toBeLessThanOrEqual(LADO_MAX_AGUA);
          medidos++;
        }
      }
    }
    expect(medidos).toBeGreaterThan(1000);
  });
});
