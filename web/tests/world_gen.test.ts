import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  PISO_NIVEL_1,
  Y_AGUA,
  alturaLocal,
  construirMata,
  construirTerreno,
  inicioLocal,
  type MataGerada,
} from '../src/world_gen';
import { Mundo, SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { SEMENTE, X0, Z0, arvores, celulaLocal, mundoDict } from '../src/sim/natureza';
import terrenosJson from '../src/data/terrenos.json';

const terrenos = terrenosJson as unknown as Terrenos;

function mapaPequeno(): Mundo {
  // 3×3: terra em cima e embaixo, o rio no meio e a trilha no canto de baixo.
  return Mundo.criar({ celula_px: 32, celulas: [',,,', '~~~', ',,p'] }, terrenos);
}

function mapaNatureza(): Mundo {
  return Mundo.criar(mundoDict(), terrenos);
}

function vento(): { time: { value: number }; dir: { value: THREE.Vector2 }; force: { value: number } } {
  return {
    time: { value: 0 },
    dir: { value: new THREE.Vector2(1, 0.18).normalize() },
    force: { value: 0.38 },
  };
}

describe('gerador da cena (world_gen)', () => {
  it('constrói o terreno em blocos: topos, paredes e saia, sem NaN', () => {
    const m = mapaPequeno();
    const { mesh, triangulos } = construirTerreno(m);
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    const nor = geo.getAttribute('normal');
    const cor = geo.getAttribute('color');

    // 9 topos (18 tri) + 36 tri de parede (desníveis e borda) + 2 do chão de fundo.
    expect(triangulos).toBe(56);
    expect(pos.count).toBe(triangulos * 3);
    expect(nor.count).toBe(pos.count);
    expect(cor.count).toBe(pos.count);

    const arr = pos.array as Float32Array;
    for (let i = 0; i < arr.length; i++) expect(Number.isFinite(arr[i])).toBe(true);

    geo.computeBoundingBox();
    const caixa = geo.boundingBox;
    expect(caixa).not.toBeNull();
    expect(caixa!.max.y).toBeCloseTo(PISO_NIVEL_1);
    expect(caixa!.min.y).toBeCloseTo(-0.8);

    // O topo de cada célula existe na altura do seu nível.
    const alturas = new Set<number>();
    for (let i = 0; i < arr.length; i += 3) alturas.add(Math.round(arr[i + 1] * 100) / 100);
    expect(alturas.has(0)).toBe(true);
    expect(alturas.has(PISO_NIVEL_1)).toBe(true);
    expect(alturas.has(-0.8)).toBe(true);

    // Nenhum topo de célula pode estar virado para baixo (winding errado):
    // são 2 triângulos por célula, e a normal deles é sempre +Y.
    const n = nor.array as Float32Array;
    let topos = 0;
    for (let t = 0; t < triangulos; t++) {
      const o = t * 9;
      const ay = arr[o + 1];
      const by = arr[o + 4];
      const cy = arr[o + 7];
      const plano = ay === by && by === cy;
      const topo = Math.abs(ay) < 1e-6 || Math.abs(ay - PISO_NIVEL_1) < 1e-6;
      if (plano && topo) {
        expect(n[o + 1]).toBeCloseTo(1);
        topos++;
      }
    }
    expect(topos).toBe(9 * 2);
  });

  it('é determinístico: a mesma sim gera a mesma malha', () => {
    const a = construirTerreno(mapaPequeno());
    const b = construirTerreno(mapaPequeno());
    const pa = a.mesh.geometry.getAttribute('position').array as Float32Array;
    const pb = b.mesh.geometry.getAttribute('position').array as Float32Array;
    expect(a.triangulos).toBe(b.triangulos);
    expect(Array.from(pa)).toEqual(Array.from(pb));
  });

  it('põe a água abaixo do barranco e acima do leito', () => {
    expect(Y_AGUA).toBeCloseTo(0.28);
    expect(Y_AGUA).toBeLessThan(PISO_NIVEL_1);
    expect(Y_AGUA).toBeGreaterThan(0);
  });

  it('começa na célula de início da sim, no chão do nível 1', () => {
    const [sx, sz] = inicioLocal();
    const ini = mundoDict().inicio;
    expect(sx).toBeCloseTo(X0 + ini[0] + 0.5);
    expect(sz).toBeCloseTo(Z0 + ini[1] + 0.5);

    const m = mapaNatureza();
    expect(m.andavel(celulaLocal(sx, sz), SUPERFICIE)).toBe(true);
    expect(alturaLocal(m, sx, sz)).toBeCloseTo(PISO_NIVEL_1);
  });

  it('gera a mata inteira, com mais copas que árvores e chão no nível certo', () => {
    const m = mapaNatureza();
    const mata = construirMata(m, vento());
    const lista = arvores(SEMENTE);

    expect(mata.arvores).toBe(lista.length);
    expect(mata.copas).toBeGreaterThan(mata.arvores);
    expect(mata.rochas).toBeGreaterThan(0);
    expect(mata.triangulos).toBeGreaterThan(0);
    expect(mata.grupo.children.length).toBeGreaterThanOrEqual(3);

    const instanciadas = mata.grupo.children.filter(
      (o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh === true,
    );
    expect(instanciadas.length).toBeGreaterThanOrEqual(2);
    expect(instanciadas[0].count).toBe(lista.length);
    expect(instanciadas.every((o) => o.castShadow)).toBe(true);
  });

  it('mantém o orçamento de triângulos do terreno + vegetação', () => {
    const m = mapaNatureza();
    const terreno = construirTerreno(m);
    const mata: MataGerada = construirMata(m, vento());
    expect(terreno.triangulos + mata.triangulos).toBeLessThan(40000);
  });
});
