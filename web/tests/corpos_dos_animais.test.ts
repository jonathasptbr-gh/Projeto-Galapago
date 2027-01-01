/** Os corpos em formas simples (`src/corpos/`): o que o olho não confere sozinho numa foto parada. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CorpoAnimal, dadosDoCorpo, FORMAS, marchaDe, poseDe, sobeNaNeve, type CodigoCorpo } from '../src/corpos/corpo_animal';
import { misturarPoses, type NomePose } from '../src/corpos/pose';
import { lerVolume } from '../src/sim/relevo';

const CODIGOS = Object.keys(FORMAS) as CodigoCorpo[];
const POSES: NomePose[] = ['parado', 'andar', 'correr', 'abaixado', 'golpe'];
const FASES = Array.from({ length: 24 }, (_, i) => i / 24);

const noMundo = (c: CorpoAnimal, junta: string): THREE.Vector3 => (c.juntas[junta] ?? c.root.getObjectByName(junta)!).getWorldPosition(new THREE.Vector3());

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
    // Nenhum passa do lobo do jogo (3.924); o pelo e as penas são quase a malha inteira de quem os tem.
    expect(c.triangulos).toBeLessThan({ bola: 1500, cobra: 1000, bisao: 3800, garca: 2300 }[codigo]);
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

it('a bola tem um terço do comprimento do lobo, e a neve levanta a cobra inteira', () => {
  const c = new CorpoAnimal('bola'), z = pele(c).map((p) => p.z);
  // O lobo do jogo mede 1,32 m.
  expect(Math.max(...z) - Math.min(...z)).toBeCloseTo(0.44, 1);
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

describe('a cobra e a cabeça dela', () => {
  it('vista de cima, a cabeça é um triângulo de cantos redondos: larga na mandíbula, estreita no focinho, e a nuca abre aos poucos', () => {
    const c = new CorpoAnimal('cobra');
    c.aplicar({ juntas: {} });
    const p = pele(c), largura = (de: number, ate: number): number => Math.max(...p.filter((v) => v.z >= de && v.z <= ate).map((v) => Math.abs(v.x)));
    const mandibula = largura(-0.02, 0.05), porte = dadosDoCorpo('cobra').porte;
    const em = (z: number): number => largura((z - 0.012) * porte, (z + 0.012) * porte) / mandibula;
    expect(em(0.265)).toBeLessThan(0.45);
    for (const [z, de, ate] of [[0.135, 0.65, 0.9], [-0.085, 0.55, 0.8]]) {
      expect(em(z), `${z}`).toBeGreaterThan(de);
      expect(em(z), `${z}`).toBeLessThan(ate);
    }
    // O pescoço continua mais fino que ela.
    expect(largura(-0.25, -0.17)).toBeLessThan(mandibula * 0.5);
  });
});

describe('a asa da garça', () => {
  const c = new CorpoAnimal('garca'), porte = dadosDoCorpo('garca').porte;
  const ate = Array.from({ length: 200 }, (_, i) => i / 200);
  const alturas = (junta: string, sobre: string): number[] => ate.map((f) => { c.posar('voar', f); return noMundo(c, junta).y - noMundo(c, sobre).y; });
  const doMaior = (v: number[]): number => ate[v.indexOf(Math.max(...v))], doMenor = (v: number[]): number => ate[v.indexOf(Math.min(...v))];

  it('aberta, é cheia: nenhum vão do ombro à ponta das penas, visto de cima', () => {
    c.root.position.set(0, 0, 0);
    c.posar('voar', 0.21);
    const p = pele(c), osso = (n: string): THREE.Vector3 => noMundo(c, n);
    const coberto = (x: number, z: number): boolean => {
      for (let i = 0; i < p.length; i += 3) {
        const [a, b, d] = [p[i], p[i + 1], p[i + 2]], lado = (u: THREE.Vector3, v: THREE.Vector3): number => (v.x - u.x) * (z - u.z) - (v.z - u.z) * (x - u.x), s = [lado(a, b), lado(b, d), lado(d, a)];
        if (s.every((k) => k >= 0) || s.every((k) => k <= 0)) return true;
      }
      return false;
    };
    // Do braço para trás, até onde a pena mais curta chega; na mão, até o meio dela: as pontas abrem em dedos.
    const nos = [osso('asaE'), osso('cotoveloE'), osso('punhoE'), osso('pena18E')];
    let olhados = 0;
    for (let k = 0; k < 3; k++) for (let u = 0; u <= 1; u += 0.05) for (let d = 0; d <= (k < 2 ? 0.3 : 0.2) * porte; d += 0.02) {
      expect(coberto(nos[k].x + (nos[k + 1].x - nos[k].x) * u, nos[k].z + (nos[k + 1].z - nos[k].z) * u - d), `${k} ${u.toFixed(2)} ${d.toFixed(2)}`).toBe(true);
      olhados++;
    }
    expect(olhados).toBeGreaterThan(600);
  });

  it('desce mais rápido do que sobe, e a onda corre do ombro à ponta', () => {
    const braco = alturas('cotoveloE', 'asaE'), mao = alturas('pena18E', 'punhoE');
    expect(doMenor(braco)).toBeLessThan(0.46);
    expect(doMaior(mao)).toBeGreaterThan(doMaior(braco) + 0.05);
    expect(doMenor(mao)).toBeGreaterThan(doMenor(braco) + 0.03);
  });

  it('desce esticada e sobe dobrada no punho, com o leque fechado', () => {
    const longe = (a: string, b: string, f: number): number => { c.posar('voar', f); return noMundo(c, a).distanceTo(noMundo(c, b)); };
    const doOmbroAMao = (f: number): number => longe('asaE', 'pena18E', f);
    expect(doOmbroAMao(0.75)).toBeLessThan(0.85 * doOmbroAMao(0.21));
    const leque = (f: number): number => { c.posar('voar', f); const q = new THREE.Quaternion(), r = new THREE.Quaternion(); return c.juntas.pena11E.getWorldQuaternion(q).angleTo(c.juntas.pena18E.getWorldQuaternion(r)); };
    // No molde o leque já está aberto: girar uma pena contra a outra é fechá-lo.
    expect(leque(0.77)).toBeGreaterThan(leque(0.21) + 0.4);
  });

  it('o corpo sobe com a descida da asa', () => {
    const y = ate.map((f) => { c.posar('voar', f); return noMundo(c, 'tronco').y; });
    expect(doMaior(y)).toBeGreaterThan(0.4);
    expect(doMaior(y)).toBeLessThan(0.6);
    expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(0.03);
  });

  it('pousada, a asa se guarda junto ao corpo, sem pena abaixo da barriga nem além do rabo', () => {
    c.root.position.set(0, 0, 0);
    c.posar('parado', 0);
    const { skinIndex } = c.malha.geometry.attributes, nomes = c.malha.skeleton.bones.map((b) => b.name), p = pele(c);
    const daAsa = p.filter((_, i) => /^(asa|ombro|cotovelo|punho|pena\d+)[ED]$/.test(nomes[skinIndex.getX(i)])), daCauda = p.filter((_, i) => nomes[skinIndex.getX(i)] === 'cauda');
    expect(Math.max(...daAsa.map((v) => Math.abs(v.x)))).toBeLessThan(0.2 * porte);
    expect(Math.min(...daAsa.map((v) => v.y))).toBeGreaterThan(0.58 * porte);
    expect(Math.min(...daAsa.map((v) => v.z))).toBeGreaterThan(Math.min(...daCauda.map((v) => v.z)));
  });
});

it('a garça voa com as pernas esticadas para trás, na altura do corpo, e pousa de qualquer ponto da batida sem furar o chão', () => {
  const c = new CorpoAnimal('garca'), porte = dadosDoCorpo('garca').porte;
  c.root.position.set(0, 0, 0);
  for (const f of FASES) {
    c.posar('voar', f);
    for (const l of ['E', 'D']) {
      const pe = noMundo(c, `pe${l}`), corpo = noMundo(c, 'tronco');
      expect(corpo.z - pe.z, `${f} ${l}`).toBeGreaterThan(0.35 * porte);
      expect(Math.abs(corpo.y - pe.y), `${f} ${l}`).toBeLessThan(0.3 * porte);
    }
    for (const t of [0.25, 0.5, 0.75]) {
      c.aplicar(misturarPoses(poseDe('garca', 'voar', f), poseDe('garca', 'parado', 0), t));
      expect(Math.min(...pele(c).map((p) => p.y)), `${f} ${t}`).toBeGreaterThan(-0.01);
    }
  }
});

it('o bisão parado tem as pernas da frente grossas, retas e a prumo', () => {
  const c = new CorpoAnimal('bisao');
  for (const f of FASES) for (const l of ['FE', 'FD']) {
    c.root.position.set(0, 0, 0);
    c.posar('parado', f);
    const [ombro, joelho, pe] = ['coxa', 'canela', 'pe'].map((n) => noMundo(c, n + l));
    for (const p of [joelho, pe]) expect(Math.hypot(p.x - ombro.x, p.z - ombro.z), `${l} ${f}`).toBeLessThan(0.02);
  }
  // Medida na frente, no joelho e no meio do braço.
  c.posar('parado', 0);
  const p = pele(c), { skinIndex } = c.malha.geometry.attributes, nomes = c.malha.skeleton.bones.map((b) => b.name), porte = dadosDoCorpo('bisao').porte;
  const grossura = (de: number, ate: number): number => { const z = p.filter((v, i) => /^(coxa|canela)FE$/.test(nomes[skinIndex.getX(i)]) && v.y > de * porte && v.y < ate * porte).map((v) => v.z / porte); return Math.max(...z) - Math.min(...z); };
  expect(grossura(0.35, 0.5)).toBeGreaterThan(0.15);
  expect(grossura(0.5, 0.75)).toBeGreaterThan(0.24);
});

it('a cabeça do bisão não entra nas pernas da frente, em pose nenhuma', () => {
  const c = new CorpoAnimal('bisao'), { skinIndex } = c.malha.geometry.attributes, nomes = c.malha.skeleton.bones.map((b) => b.name);
  const daCabeca = Array.from({ length: c.triangulos * 3 }, (_, i) => i).filter((i) => nomes[skinIndex.getX(i)] === 'cabeca');
  const perto = new THREE.Vector3(), canela = new THREE.Line3();
  for (const nome of POSES) for (const f of FASES) {
    c.root.position.set(0, 0, 0);
    c.posar(nome, f);
    const p = pele(c);
    for (const l of ['FE', 'FD']) {
      canela.set(noMundo(c, `canela${l}`), noMundo(c, `pe${l}`));
      const folga = Math.min(...daCabeca.map((i) => canela.closestPointToPoint(p[i], true, perto).distanceTo(p[i])));
      expect.soft(folga, `${nome} ${f} ${l}`).toBeGreaterThan(0.07);
    }
  }
});

it('as proporções do bisão: a corcova sobre as patas da frente, a cabeça baixa e larga, e a canela de trás quase a prumo', () => {
  const c = new CorpoAnimal('bisao'), porte = dadosDoCorpo('bisao').porte;
  c.root.position.set(0, 0, 0);
  c.posar('parado', 0);
  const p = pele(c), topo = (de: number, ate: number): number => Math.max(...p.filter((v) => v.z >= de * porte && v.z <= ate * porte).map((v) => v.y)) / porte;
  const pico = p.reduce((a, b) => (b.y > a.y ? b : a));
  expect(Math.abs(pico.z - noMundo(c, 'peFE').z)).toBeLessThan(0.15);
  // Antes do meio do corpo ela já caiu quase toda.
  expect(topo(-0.2, -0.1)).toBeLessThan(topo(0.3, 0.6) - 0.3);
  expect(noMundo(c, 'ponto-boca').y).toBeLessThan(0.65 * porte);
  const focinho = p.filter((v) => v.z > 1.22 * porte && v.y < 0.75 * porte);
  expect(Math.max(...focinho.map((v) => Math.abs(v.x)))).toBeGreaterThan(0.14 * porte);
  for (const l of ['TE', 'TD']) expect(Math.abs(noMundo(c, `canela${l}`).z - noMundo(c, `pe${l}`).z)).toBeLessThan(0.05);
});
