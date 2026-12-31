/** Os corpos em formas simples (`src/corpos/`): o que o olho não confere sozinho numa foto parada. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CorpoAnimal, dadosDoCorpo, FORMAS, marchaDe, poseDe, sobeNaNeve, type CodigoCorpo } from '../src/corpos/corpo_animal';
import { misturarPoses, type NomePose } from '../src/corpos/pose';
import { lerVolume } from '../src/sim/relevo';

const CODIGOS = Object.keys(FORMAS) as CodigoCorpo[];
const POSES: NomePose[] = ['parado', 'andar', 'correr', 'abaixado', 'golpe'];
const FASES = Array.from({ length: 24 }, (_, i) => i / 24);

const noMundo = (c: CorpoAnimal, junta: string): THREE.Vector3 => c.juntas[junta].getWorldPosition(new THREE.Vector3());

/** Os vértices na pose de agora, no mundo. */
function pele(c: CorpoAnimal): THREE.Vector3[] {
  c.root.updateMatrixWorld(true);
  c.malha.skeleton.update();
  return Array.from({ length: c.triangulos * 3 }, (_, i) => c.malha.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(c.malha.matrixWorld));
}

/** O corpo depois de andar `m` metros em linha reta, na pose de marcha. */
function andado(c: CorpoAnimal, nome: NomePose, m: number): void {
  c.root.position.z = m;
  c.posar(nome, m / (marchaDe(c.codigo, nome)!.passada * dadosDoCorpo(c.codigo).porte));
  c.root.updateMatrixWorld(true);
}

describe.each(CODIGOS)('o corpo de formas simples: %s', (codigo) => {
  const c = new CorpoAnimal(codigo);

  it('é uma malha só, de poucos triângulos, e cada vértice preso a uma junta', () => {
    const malhas: THREE.Object3D[] = [];
    c.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) malhas.push(o); });
    expect(malhas).toHaveLength(1);
    // A bola é toda de pelo: os tufos são quase a malha inteira.
    expect(c.triangulos).toBeLessThan(codigo === 'bola' ? 1500 : 1000);
    const { skinIndex, skinWeight } = c.malha.geometry.attributes, n = c.malha.skeleton.bones.length;
    for (let v = 0; v < skinIndex.count; v++) {
      expect(skinIndex.getX(v)).toBeLessThan(n);
      expect(skinIndex.getY(v)).toBeLessThan(n);
      expect(skinWeight.getX(v) + skinWeight.getY(v)).toBeCloseTo(1, 5);
    }
  });

  it('nenhuma pose fura o chão nem deixa o corpo no ar sem ser salto ou voo', () => {
    for (const nome of POSES) for (const f of FASES) {
      c.root.position.set(0, 0, 0);
      c.posar(nome, f);
      const baixo = Math.min(...pele(c).map((p) => p.y));
      expect(baixo, `${nome} ${f}`).toBeGreaterThan(-0.1);
      if (nome === 'parado' || nome === 'abaixado') expect(baixo, `${nome} ${f}`).toBeLessThan(0.035);
    }
  });

  it('a pose é contínua na volta do ciclo', () => {
    for (const nome of POSES) {
      c.posar(nome, 0);
      const a = pele(c);
      c.posar(nome, 0.9999);
      const b = pele(c);
      expect(Math.max(...a.map((p, i) => p.distanceTo(b[i]))), nome).toBeLessThan(0.02);
    }
  });

  it('os pontos de adereço ficam na superfície do corpo', () => {
    c.root.position.set(0, 0, 0);
    // No descanso do molde, onde os dados os escreveram.
    c.aplicar({ juntas: {} });
    const vertices = pele(c);
    for (const [nome, o] of Object.entries(c.pontos)) {
      const p = o.getWorldPosition(new THREE.Vector3());
      expect(Math.min(...vertices.map((v) => v.distanceTo(p))), nome).toBeLessThan(0.2);
    }
  });

  it('a mistura de duas poses vai de uma à outra', () => {
    const a = poseDe(codigo, 'parado', 0), b = poseDe(codigo, 'golpe', 0.5);
    expect(misturarPoses(a, b, 0)).toBe(a);
    expect(misturarPoses(a, b, 1)).toBe(b);
    c.aplicar(misturarPoses(a, b, 0.5));
    for (const p of pele(c)) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
  });
});

describe.each(CODIGOS)('onde a grama se abre: %s', (codigo) => {
  const c = new CorpoAnimal(codigo), porte = dadosDoCorpo(codigo).porte;

  it('os contatos cobrem tudo o que encosta no chão, em toda pose, com o corpo virado e fora da origem', () => {
    c.root.position.set(12, 3, -7);
    c.root.rotation.y = 0.8;
    for (const nome of POSES) for (const f of FASES) {
      // Na bicada, o bico entra na grama sem a abrir: a garça abre só com os pés.
      if (codigo === 'garca' && nome === 'golpe') continue;
      c.posar(nome, f);
      const toques = c.contatos(nome);
      for (const p of pele(c)) {
        if (p.y - 3 > 0.03) continue;
        const sobra = Math.min(...toques.map((t) => Math.hypot(t.x - p.x, t.z - p.z) - t.raio));
        expect(sobra, `${nome} ${f}`).toBeLessThan(0.1);
      }
    }
  });

  it('e não abrem além do corpo: todo disco tem corpo em cima, até perto da beira', () => {
    c.root.position.set(0, 0, 0);
    c.root.rotation.y = 0;
    for (const nome of POSES) for (const f of FASES) {
      c.posar(nome, f);
      const vertices = pele(c);
      for (const t of c.contatos(nome)) for (let i = 0; i < 8; i++) {
        const x = t.x + Math.cos((i * Math.PI) / 4) * t.raio, z = t.z + Math.sin((i * Math.PI) / 4) * t.raio;
        expect(Math.min(...vertices.map((v) => Math.hypot(v.x - x, v.z - z))), `${nome} ${f}`).toBeLessThan(0.2 * porte);
      }
    }
  });
});

it('no salto da bola e no voo da garça, a grama não se abre', () => {
  const bola = new CorpoAnimal('bola'), garca = new CorpoAnimal('garca');
  bola.posar('andar', 0.5);
  expect(bola.contatos('andar')).toHaveLength(0);
  bola.posar('andar', 0);
  expect(bola.contatos('andar')).toHaveLength(1);
  for (const nome of ['voar', 'correr'] as const) for (const f of FASES) {
    garca.posar(nome, f);
    expect(garca.contatos(nome)).toHaveLength(0);
  }
});

it('a garça abre só sob os pés, e andando sob o que está no chão', () => {
  const c = new CorpoAnimal('garca');
  expect(c.contatos('parado')).toHaveLength(2);
  c.posar('andar', 0.31);
  expect(c.contatos('andar').length).toBeGreaterThan(0);
  expect(new Set(FASES.map((f) => { c.posar('andar', f); return c.contatos('andar').length; }))).toEqual(new Set([1, 2]));
});

it('a bola tem metade do comprimento do lobo, e a neve levanta a cobra inteira', () => {
  const c = new CorpoAnimal('bola'), z = pele(c).map((p) => p.z);
  // O lobo do jogo mede 1,32 m.
  expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(0.66, 1);
  const v = lerVolume(undefined);
  expect(sobeNaNeve('cobra', 1, v)).toBe(v.neve_altura);
  expect(sobeNaNeve('cobra', 0, v)).toBe(0);
  expect(sobeNaNeve('bisao', 1, v)).toBe(0);
});

describe('o que toca o chão não desliza', () => {
  it.each([['bisao', 'andar'], ['bisao', 'correr'], ['garca', 'andar']] as const)('%s, %s: o pé no apoio fica no lugar', (codigo, nome) => {
    const c = new CorpoAnimal(codigo), porte = dadosDoCorpo(codigo).porte, ciclo = marchaDe(codigo, nome)!.passada * porte;
    const { apoio } = marchaDe(codigo, nome)!;
    let apoios = 0;
    for (const { pe } of Object.values(FORMAS[codigo].pernas!)) {
      let antes: THREE.Vector3 | null = null;
      andado(c, nome, 0);
      for (let i = 0; i <= 120; i++) {
        andado(c, nome, (i / 120) * ciclo);
        const p = noMundo(c, pe), noChao = p.y < 0.1001 * porte && (codigo === 'bisao' || p.y < 0.0301 * porte);
        if (noChao && antes) {
          expect(Math.abs(p.z - antes.z), `${pe} ${i}`).toBeLessThan(0.006);
          expect(Math.abs(p.x - antes.x), `${pe} ${i}`).toBeLessThan(0.004);
          apoios++;
        }
        antes = noChao ? p : null;
      }
    }
    // E ele chega ao chão: a perna alcança a passada inteira.
    expect(apoios).toBeGreaterThan(0.93 * 120 * apoio * Object.keys(FORMAS[codigo].pernas!).length);
  });

  it('a bola só anda no ar: assentada, fica onde pousou', () => {
    const c = new CorpoAnimal('bola'), m = marchaDe('bola', 'andar')!, ciclo = m.passada * dadosDoCorpo('bola').porte, z: number[] = [];
    for (let i = 0; i <= 60; i++) {
      const f = i / 60;
      andado(c, 'andar', f * ciclo);
      if (f < m.apoio / 2 - 0.01) z.push(noMundo(c, 'raiz').z);
    }
    expect(Math.max(...z) - Math.min(...z)).toBeLessThan(1e-6);
    andado(c, 'andar', ciclo);
    expect(noMundo(c, 'raiz').z).toBeCloseTo(ciclo, 5);
  });

  it.each(['andar', 'correr'] as const)('a cobra, %s: cada gomo passa por onde o da frente passou', (nome) => {
    const c = new CorpoAnimal('cobra'), rastro: THREE.Vector3[] = [];
    for (let i = 0; i <= 400; i++) {
      andado(c, nome, i * 0.005);
      rastro.push(noMundo(c, 'c4'));
    }
    for (const gomo of ['c6', 'c8', 'c10']) {
      const p = noMundo(c, gomo), longe = Math.min(...rastro.map((r) => Math.hypot(r.x - p.x, r.z - p.z)));
      expect(longe, gomo).toBeLessThan(0.02);
    }
  });
});
