import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarBlocosDaSombra } from '../src/sombra_blocos';
import { GUARDAR_BLOCOS, Junta } from '../src/sombra_juntas';

const chaoMat = new THREE.MeshLambertMaterial(), moitaMat = new THREE.MeshBasicMaterial({ alphaTest: 0.5 });
function malha(nome: string, x: number, mat: THREE.Material = nome === 'terreno_gerado' ? chaoMat : moitaMat): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 4, 2, 2).rotateX(-Math.PI / 2).translate(x, x * 0.1, 0), mat);
  m.name = nome;
  m.castShadow = true;
  if (nome !== 'terreno_gerado') m.layers.set(1);
  return m;
}
/** Os triângulos do trecho desenhado, vértice a vértice. */
function triangulos(m: THREE.Mesh, atributo = 'position'): number[] {
  const g = m.geometry, i = g.index!, a = g.attributes[atributo], r: number[] = [];
  for (let k = g.drawRange.start; k < Math.min(i.count, g.drawRange.start + g.drawRange.count); k++) {
    for (let c = 0; c < a.itemSize; c++) r.push(a.getComponent(i.getX(k), c));
  }
  return r;
}
/** Uma volta do passe: devolve o que ficou para desenhar. */
function volta(g: ReturnType<typeof criarBlocosDaSombra>, malhas: THREE.Mesh[], cortadas: THREE.Mesh[] = []): THREE.Object3D[] {
  g.comecar();
  for (const m of malhas) g.candidata(m, '0,0');
  const desligados: THREE.Object3D[] = [];
  for (const m of cortadas) {
    m.castShadow = false;
    desligados.push(m);
  }
  g.ativar(desligados);
  const vai = [...malhas, ...(g.grupo.visible ? g.grupo.children : [])].filter((m) => m.castShadow);
  const retrato = vai.map((m) => ({ m, tri: triangulos(m as THREE.Mesh) }));
  g.terminar();
  for (const m of desligados) m.castShadow = true;
  retratos = retrato.map((r) => r.tri);
  return vai;
}
let retratos: number[][] = [];

describe('sombra do chão e das moitas junta por bloco (DO1)', () => {
  it.each(['terreno_gerado', 'sombra-moita-beira'])('%s: na volta seguinte, uma malha com os mesmos triângulos', (nome) => {
    const g = criarBlocosDaSombra({ agora: () => 0 });
    const quatro = [0, 4, 8, 12].map((x) => malha(nome, x));
    const antes = quatro.flatMap((m) => triangulos(m)), uv = quatro.flatMap((m) => triangulos(m, 'uv'));
    expect(volta(g, quatro)).toEqual(quatro);
    const vai = volta(g, quatro);
    expect(vai).toHaveLength(1);
    expect(retratos[0]).toEqual(antes);
    const junta = vai[0] as THREE.Mesh;
    expect(junta.layers.mask).toBe(quatro[0].layers.mask);
    expect(junta.material).toBe(quatro[0].material);
    if (nome !== 'terreno_gerado') expect(triangulos(junta, 'uv')).toEqual(uv);
    // Fora do passe ela não projeta, e as originais voltam.
    expect(junta.castShadow || g.grupo.visible).toBe(false);
    expect(quatro.every((m) => m.castShadow)).toBe(true);
  });

  it('com as das pontas cortadas, só o trecho das que ficam', () => {
    const g = criarBlocosDaSombra({ agora: () => 0 });
    const quatro = [0, 4, 8, 12].map((x) => malha('terreno_gerado', x));
    volta(g, quatro);
    expect(volta(g, quatro, [quatro[0], quatro[3]])).toHaveLength(1);
    expect(retratos[0]).toEqual([...triangulos(quatro[1]), ...triangulos(quatro[2])]);
    expect(g.estado.juntas.trisAMais).toBe(0);
    // Uma só não paga junta.
    expect(volta(g, quatro, quatro.slice(1))).toEqual([quatro[0]]);
  });

  it('posição que mudou no lugar vai junto no mesmo passe; malha ou geometria nova refaz', () => {
    const g = criarBlocosDaSombra({ agora: () => 0 });
    const duas = [malha('sombra-moita-beira', 0), malha('sombra-moita-beira', 4)];
    volta(g, duas);
    const p = duas[1].geometry.attributes.position as THREE.BufferAttribute;
    p.setY(0, 99);
    p.needsUpdate = true;
    expect(volta(g, duas)).toHaveLength(1);
    expect(retratos[0]).toEqual(duas.flatMap((m) => triangulos(m)));

    duas[0].geometry = malha('sombra-moita-beira', 20).geometry;
    expect(volta(g, duas)).toEqual(duas);
    expect(volta(g, duas)).toHaveLength(1);
    expect(retratos[0]).toEqual(duas.flatMap((m) => triangulos(m)));

    const outra = [duas[0], malha('sombra-moita-beira', 8)];
    expect(volta(g, outra)).toEqual(outra);
    expect(volta(g, outra)).toHaveLength(1);
  });

  it('esmaecendo, vão as originais e a junta espera; saindo todas, ela é solta', () => {
    const g = criarBlocosDaSombra({ agora: () => 0 });
    const duas = [malha('terreno_gerado', 0), malha('terreno_gerado', 4)];
    volta(g, duas);
    duas[0].customDepthMaterial = new THREE.MeshDepthMaterial();
    expect(volta(g, duas)).toEqual(duas);
    duas[0].customDepthMaterial = undefined;
    expect(volta(g, duas)).toHaveLength(1);
    expect(g.estado.juntas.refeitas).toBe(1);
    volta(g, []);
    expect([g.estado.juntas.juntas, g.estado.juntas.bytes, g.grupo.children.length]).toEqual([0, 0, 0]);
  });

  it('sem orçamento, copia uma malha por passe e só entra completa; o conjunto que muda no meio recomeça', () => {
    let t = 0;
    const g = criarBlocosDaSombra({ agora: () => (t += 10) });
    const quatro = [0, 4, 8, 12].map((x) => malha('terreno_gerado', x));
    for (let i = 0; i < 2; i++) {
      expect(volta(g, quatro)).toEqual(quatro);
      expect(g.estado.juntas.faltam).toBe(1);
    }
    // Outra malha com duas já copiadas: do zero, quatro passes.
    quatro[0] = malha('terreno_gerado', 16);
    for (let i = 0; i < 4; i++) {
      expect(volta(g, quatro)).toEqual(quatro);
      expect(g.estado.juntas.faltam).toBe(i < 3 ? 1 : 0);
    }
    expect(volta(g, quatro)).toHaveLength(1);
    expect(g.estado.juntas.faltam).toBe(0);
    expect(retratos[0]).toEqual(quatro.flatMap((m) => triangulos(m)));
    expect([g.estado.juntas.juntas, g.estado.juntas.refeitas]).toEqual([1, 1]);
  });

  it.each([true, false])('fora da vista por uns passes, com GUARDAR_BLOCOS %s: bloco e junta voltam no primeiro passe só se guardados', (guarda) => {
    const g = criarBlocosDaSombra({ agora: () => 0 });
    const geo = new THREE.BoxGeometry(), mat = new THREE.MeshLambertMaterial();
    const troncos = [0, 4].map((x) => {
      const m = new THREE.InstancedMesh(geo, mat, 2);
      m.name = 'flora:Troncos_Mata_0';
      m.castShadow = true;
      m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(x, 0, 0));
      return m as THREE.Mesh;
    });
    const tudo = [...troncos, ...[0, 4].map((x) => malha('sombra-moita-beira', x))];
    for (let i = 0; i < 3; i++) volta(g, tudo);
    const antes = volta(g, tudo);
    expect(antes).toHaveLength(2);
    try {
      GUARDAR_BLOCOS.value = guarda;
      for (let i = 0; i < 3; i++) expect(volta(g, [])).toEqual([]);
      const depois = volta(g, tudo);
      if (guarda) expect(depois).toEqual(antes);
      else expect(depois).toEqual(tudo);
    } finally {
      GUARDAR_BLOCOS.value = false;
    }
    // Desligada a chave, o que saiu da vista é solto na volta seguinte.
    volta(g, []);
    expect([g.estado.blocos, g.estado.juntas.juntas, g.grupo.children.length]).toEqual([0, 0, 0]);
  });

  it('a recusa de passagem é tentada de novo', () => {
    const g = criarBlocosDaSombra({ agora: () => 0 });
    const duas = [malha('terreno_gerado', 0), malha('terreno_gerado', 4, new THREE.MeshLambertMaterial())];
    volta(g, duas);
    // Recusada não falta: ninguém espera por ela.
    expect(g.estado.juntas.faltam).toBe(0);
    duas[1].material = chaoMat;
    let n = 0;
    while (volta(g, duas).length !== 1 && n < 200) n++;
    expect(n).toBeLessThan(130);
  });

  it('não junta o que não é igual: material, matriz ou sem índice', () => {
    const a = malha('terreno_gerado', 0);
    expect(Junta.de([a], 'k')).toBeNull();
    expect(Junta.de([a, malha('terreno_gerado', 4, new THREE.MeshLambertMaterial())], 'k')).toBeNull();
    const girada = malha('terreno_gerado', 4);
    girada.position.x = 1;
    girada.updateMatrixWorld();
    expect(Junta.de([a, girada], 'k')).toBeNull();
    const solta = malha('terreno_gerado', 4);
    solta.geometry = solta.geometry.toNonIndexed();
    expect(Junta.de([a, solta], 'k')).toBeNull();
  });
});
