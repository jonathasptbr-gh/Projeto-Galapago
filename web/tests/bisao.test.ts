/** O bisão: a forma dele, o que o peso muda no corpo, e as quatro patas no chão. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import ACOES from '../../dados/acoes.json';
import AUDIO from '../../dados/audio.json';
import DADOS from '../../dados/corpos.json';
import { CENTRO_DO_CORPO, RAIO_DO_CORPO } from '../src/agua_reflexo_corpo';
import { nadoDe } from '../src/corpo_view';
import type { Movimento } from '../src/corpos/ator';
import { AtorDeForma } from '../src/corpos/ator_forma';
import { BISAO } from '../src/corpos/bisao';
import type { NomePose } from '../src/corpos/pose';
import { fatorVau } from '../src/sim/agua';
import { ANIMAIS, medidasDe, type Animal } from '../src/sim/animal';
import type { PataNoChao } from '../src/sim/pegadas';
import { BatidaPassada } from '../src/sim/som';
import { Mesa } from './apoio/mesa';

const D = DADOS.bisao, M = medidasDe('bisao'), DT = 1 / 60, FASES = Array.from({ length: 48 }, (_, i) => i / 48), PATAS = ['FE', 'FD', 'TE', 'TD'] as const;
const nova = (): AtorDeForma => new AtorDeForma('bisao', BISAO, D);
const TROTE = (ACOES.mover.velocidade / 32) * D.medidas.trote, CORRIDA = (ACOES.mover.velocidade / 32) * ACOES.sprint.fator, ANDA = ACOES.mover.velocidade_caminhada / 32;
function posar(a: AtorDeForma, n: NomePose, f: number, alvo = 0): void {
  const m = n === 'andar' || n === 'correr' ? D.marchas[n] : null;
  a.corpo.aplicar(BISAO.pose(n, f, { marcha: m ? { passada: m.passada_m, apoio: m.apoio, alto: m.alto_m } : undefined, alvo }));
}
function pele({ corpo: c }: AtorDeForma): THREE.Vector3[] {
  c.root.updateMatrixWorld(true);
  c.malha.skeleton.update();
  return Array.from({ length: c.triangulos * 3 }, (_, i) => c.malha.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(c.malha.matrixWorld));
}
const em = (a: AtorDeForma, n: string, p: readonly [number, number, number] = [0, 0, 0]): THREE.Vector3 => a.corpo.juntas[n].localToWorld(new THREE.Vector3(...p));
/** A ponta do focinho, e quanto o joelho (ou o jarrete) dobra, em graus. */
const boca = (a: AtorDeForma): THREE.Vector3 => em(a, 'cabeca', [0, -0.53, 0.52]);
function dobra(a: AtorDeForma, l: string): number {
  const c = em(a, `coxa${l}`), j = em(a, `canela${l}`), p = em(a, `pe${l}`);
  return j.clone().sub(c).angleTo(p.sub(j)) * (180 / Math.PI);
}
const volta = (f: number): number => f - Math.floor(f);
interface Pede { trota?: boolean; come?: { quanto: number; alto: number } }
/** Um quadro, como o sistema o conta ao desenho, com ele indo para o z que cresce. */
function quadro(a: AtorDeForma, q: Partial<Movimento> & Pede = {}): PataNoChao[] {
  const andou = q.andou ?? 0, r = a.root.position;
  r.z += q.recua ? -andou : andou;
  return a.mover({
    dt: DT, andando: andou > 0, andou, vel: andou / DT, recua: false, noPlano: 1, chaoEm: () => 0, noChao: q.salto === undefined, nada: false, salto: null, voo: null, ar: 0, surgiu: false, folga: () => 1,
    em: { x: 0, z: r.z }, rumo: Math.PI / 2, chao: { acima: 0, x: 0, z: 0 } as never, ...q,
    corpo: q.corpo ?? { fazendo: () => (q.come ? { oque: 'comer', ...q.come, noAlto: false } : null), correndo: () => false, trotando: () => !!q.trota, velocidade: TROTE * 32, golpes: { pose: null }, forca: { postura: () => null } } as never,
  });
}

describe('a forma', () => {
  it('é uma malha só, com menos do dobro dos triângulos do lobo, a altura dos dados e cor em todo tom', () => {
    const a = nova(), { color } = a.corpo.malha.geometry.attributes, y = pele(a).map((p) => p.y);
    expect(a.corpo.triangulos).toBeLessThan(3924);
    expect(Math.max(...y)).toBeCloseTo(M.alto_m, 1);
    for (let v = 0; v < color.count; v++) expect(Number.isFinite(color.getX(v) + color.getY(v) + color.getZ(v))).toBe(true);
  });

  it('o alto das pernas e do rabo fica dentro do corpo em toda pose: a tampa não aparece', () => {
    const a = nova(), { position, skinIndex, skinWeight } = a.corpo.malha.geometry.attributes, { index } = a.corpo.malha.geometry;
    const nomes = a.corpo.malha.skeleton.bones.map((b) => Object.keys(a.corpo.juntas).find((n) => a.corpo.juntas[n] === b)!);
    const so = (v: number, n: string): boolean => nomes[skinIndex.getX(v)] === n && skinWeight.getX(v) > 0.99, todos = Array.from({ length: position.count }, (_, v) => v);
    // Da coxa de trás, também o anel abaixo da tampa: a tira entre os dois pega a luz do mesmo jeito.
    const tampas = ['coxaFE', 'coxaFD', 'coxaTE', 'coxaTD', 'rabo1'].map((n) => {
      const dele = todos.filter((v) => so(v, n)), alto = Math.max(...dele.map((v) => position.getY(v))), frente = Math.max(...dele.map((v) => position.getZ(v)));
      return { n, v: dele.filter((v) => (n === 'rabo1' ? position.getZ(v) > frente - 0.05 : position.getY(v) > alto - (n[4] === 'T' ? 0.12 : 0.03))) };
    });
    const canto = (i: number): number => (index ? index.getX(i) : i), tronco: number[][] = [];
    // Só a casca do tronco, a primeira do molde (14 lados, 10 gomos e as duas tampas): o tufo não esconde nada.
    for (let i = 0; i < 3 * (14 * 2 * 10 + 14 * 2); i += 3) { const t = [canto(i), canto(i + 1), canto(i + 2)]; if (t.every((v) => ['tronco', 'peito', 'cabeca'].includes(nomes[skinIndex.getX(v)]))) tronco.push(t); }
    const fora = new Set<string>(), raio = new THREE.Ray(), onde = new THREE.Vector3();
    for (const n of ['parado', 'andar', 'correr', 'pular', 'pousar', 'comer', 'nadar', 'dormir'] as const) for (const f of [0, 0.2, 0.4, 0.6, 0.8]) {
      posar(a, n, f);
      const p = pele(a), malha = tronco.map((t) => t.map((v) => p[v]));
      for (const t of tampas) for (const v of t.v) for (const para of [[Math.sign(p[v].x) || 1, 0, 0], [0, 1, 0]] as const) {
        raio.origin.copy(p[v]);
        raio.direction.fromArray(para);
        if (!malha.some(([x, y, z]) => raio.intersectTriangle(x, y, z, false, onde))) fora.add(`${n} ${f} ${t.n}`);
      }
    }
    expect([...fora]).toEqual([]);
  });

  it('onde a coxa sai do corpo, ela recebe a luz de lado, sem clarear como o que se vira para cima', () => {
    const a = nova(), { position: p, normal: n, skinIndex } = a.corpo.malha.geometry.attributes, coxa = a.corpo.malha.skeleton.bones.indexOf(a.corpo.juntas.coxaTE);
    // Os anéis da coxa na emenda, sem os tufos, que não têm a altura deles.
    const emenda = Array.from({ length: p.count }, (_, v) => v).filter((v) => skinIndex.getX(v) === coxa && Math.abs(p.getY(v) - 0.92) < 0.01 && p.getX(v) > 0.3);
    const lisos = emenda.filter((v) => Math.abs(n.getY(v)) < 0.01);
    expect(lisos.length).toBeGreaterThanOrEqual(10);
    for (const v of lisos) expect(n.getX(v)).toBeGreaterThan(0);
  });

  it('nenhuma pose fura o chão, e as que se repetem são contínuas na volta do ciclo', () => {
    const a = nova();
    for (const n of ['parado', 'andar', 'correr', 'pular', 'pousar', 'comer'] as const) for (const f of FASES) {
      posar(a, n, f);
      expect(Math.min(...pele(a).map((p) => p.y)), `${n} ${f}`).toBeGreaterThan(-0.03);
    }
    for (const n of ['parado', 'andar', 'correr', 'nadar', 'comer'] as const) {
      posar(a, n, 0);
      const p = pele(a);
      posar(a, n, 0.9999);
      expect(Math.max(...pele(a).map((v, i) => v.distanceTo(p[i]))), n).toBeLessThan(0.02);
    }
  });

  it('andando, a perna da frente vai quase reta no apoio e pouco se dobra no ar; a de trás dobra mais', () => {
    const a = nova(), apoio: number[] = [], noAr: number[] = [], jarrete: number[] = [];
    for (const f of FASES) {
      posar(a, 'andar', f);
      a.root.updateMatrixWorld(true);
      (volta(f - 0.25) < D.marchas.andar.apoio ? apoio : noAr).push(dobra(a, 'FE'));
      jarrete.push(dobra(a, 'TE'));
    }
    expect(Math.max(...apoio)).toBeLessThan(42);
    expect(apoio.reduce((s, v) => s + v, 0) / apoio.length).toBeLessThan(28);
    expect(Math.max(...noAr)).toBeLessThan(55);
    expect(Math.max(...jarrete)).toBeGreaterThan(Math.max(...noAr) + 15);
  });

  it('correndo, a cabeça vai baixa; a nado, o focinho e a corcova ficam fora da água', () => {
    const a = nova(), bocas = (n: NomePose): number[] => FASES.map((f) => { posar(a, n, f); a.root.updateMatrixWorld(true); return boca(a).y; });
    expect(Math.max(...bocas('correr'))).toBeLessThan(M.meio_m);
    const agua = nadoDe(M.porte);
    expect(Math.min(...bocas('nadar'))).toBeGreaterThan(agua + 0.05);
    posar(a, 'nadar', 0);
    expect(Math.max(...pele(a).map((p) => p.y))).toBeGreaterThan(agua + 0.5);
  });

  it.each([0, 0.3, 0.8, 1.2])('comendo a %s m do chão, a boca chega lá', (alto) => {
    const a = nova();
    let perto = Infinity;
    for (let i = 1; i <= 60; i++) { quadro(a, { come: { quanto: Math.min(1, i / 24), alto } }); a.root.updateMatrixWorld(true); perto = Math.min(perto, Math.abs(boca(a).y - alto)); }
    expect(perto).toBeLessThan(0.12);
  });

  it('na cabeçada e empurrando, a testa vai até o chão da frente, que desce ou sobe, sem entrar nele', () => {
    for (const ladeira of [-0.25, -0.1, 0, 0.1]) for (const qual of ['cabecada', 'empurra'] as const) {
      const a = nova(), golpes = { pose: qual === 'cabecada' ? { qual, quanto: 1, indo: true } : null }, forca = { postura: () => (qual === 'empurra' ? { qual, quanto: 1 } : null) };
      // O corpo ainda no plano, e a ladeira só na frente dele.
      const chao = (_x: number, z: number): number => ladeira * Math.max(0, z);
      for (let k = 0; k < 40; k++) quadro(a, { chaoEm: chao, corpo: { fazendo: () => null, correndo: () => false, trotando: () => false, velocidade: TROTE * 32, golpes, forca } as never });
      const frente = pele(a).filter((p) => p.z > 0.6), vao = Math.min(...frente.map((p) => p.y - chao(0, p.z)));
      expect(vao, `${qual}, ladeira ${ladeira}`).toBeLessThan(0.16);
      expect(vao, `${qual}, ladeira ${ladeira}`).toBeGreaterThan(-0.06);
    }
  });

  it('o reflexo na água o contém em toda pose', () => {
    const a = nova(), c = a.comprimento(), centro = new THREE.Vector3();
    for (const n of ['parado', 'andar', 'correr', 'pular', 'pousar', 'nadar', 'comer'] as const) for (const f of [0, 0.25, 0.5, 0.75]) {
      posar(a, n, f, 1.3);
      const p = pele(a);
      a.meio.getWorldPosition(centro).y += CENTRO_DO_CORPO * c;
      expect(Math.max(...p.map((v) => v.distanceTo(centro))), n).toBeLessThan(RAIO_DO_CORPO * c);
    }
  });
});

describe('as quatro patas', () => {
  /** A altura da junta do pé com a sola toda no chão (m), com a folga da conta. */
  const ASSENTADA = 0.1 * D.escala + 0.001;
  it.each([[ANDA, 'andar'], [TROTE, 'andar'], [CORRIDA, 'correr']] as const)('a %s m/s a pata no chão não desliza, e cada uma marca onde pousou', (vel, marcha) => {
    const a = nova(), antes = new Map<string, THREE.Vector3>(), marcas: PataNoChao[] = [], ciclo = D.marchas[marcha].passada_m * D.escala, sola = [0, 1, 2, 3].map(() => new THREE.Vector3());
    let parados = 0, n = 0;
    for (let i = 0; i < (ciclo * 6) / vel / DT; i++) {
      const dele = quadro(a, { andou: vel * DT });
      a.root.updateMatrixWorld(true);
      if (i > 30) n++;
      if (i > 30) marcas.push(...dele);
      expect(a.pes(sola)).toBe(true);
      for (const m of dele) expect(Math.min(...sola.map((s) => Math.hypot(s.x - m.x, s.z - m.z))), 'a marca fica sob uma pata').toBeLessThan(0.03);
      for (const l of PATAS) {
        const p = em(a, `pe${l}`), de = antes.get(l);
        if (i > 30 && de && p.y < ASSENTADA && de.y < ASSENTADA) { expect(Math.abs(p.z - de.z), l).toBeLessThan(0.1 * vel * DT + 1e-3); parados++; }
        antes.set(l, p);
      }
    }
    expect(parados).toBeGreaterThan(20);
    expect(Math.abs(marcas.length - (4 * n * vel * DT) / ciclo)).toBeLessThanOrEqual(3);
    // Dos dois lados, e atrás e à frente do ponto do jogo.
    for (const s of [-1, 1]) expect(marcas.filter((m) => Math.sign(m.x) === s).length).toBeGreaterThan(marcas.length / 3);
  });

  it('no chão torto cada pata pisa no que tem embaixo; a nado e no ar, não', () => {
    const torto = (x: number, z: number): number => 0.09 * Math.sin(3 * x + 1) + 0.08 * Math.cos(2.3 * z), sola = [0, 1, 2, 3].map(() => new THREE.Vector3());
    const pior = (q: Partial<Movimento>): number => { const a = nova(); for (let i = 0; i < 20; i++) quadro(a, { chaoEm: torto, ...q }); a.root.updateMatrixWorld(true); a.pes(sola); return Math.max(...sola.map((s) => Math.abs(s.y - torto(s.x, s.z)))); };
    // A perna da frente, quase reta, não desce tudo: falta pouco.
    expect(pior({})).toBeLessThan(0.02);
    expect(pior({ nada: true, noChao: false })).toBeGreaterThan(0.05);
    expect(pior({ ar: 0.3 })).toBeGreaterThan(0.05);
  });

  it('dormindo, ele se deita no chão, com as patas embaixo, e fecha os olhos', () => {
    const a = nova(), deDia = pele(a);
    a.corpo.aplicar(BISAO.pose('dormir', 0.3, {}));
    const deita = pele(a), olhos = (p: THREE.Vector3[]): number => { const { skinIndex } = a.corpo.malha.geometry.attributes, k = a.corpo.malha.skeleton.bones.findIndex((b) => b === a.corpo.juntas.olhos), y = p.filter((_, i) => skinIndex.getX(i) === k).map((v) => v.y); return Math.max(...y) - Math.min(...y); };
    const alto = (p: THREE.Vector3[]): number => Math.max(...p.map((v) => v.y));
    expect(alto(deita)).toBeLessThan(0.7 * alto(deDia));
    expect(olhos(deita)).toBeLessThan(0.4 * olhos(deDia));
  });

  it('em cima do tronco, as patas vão quase em linha, e voltam ao lugar no chão', () => {
    const a = nova(), lado = (chaoEm: Movimento['chaoEm']): number => { for (let i = 0; i < 20; i++) quadro(a, { chaoEm }); a.root.updateMatrixWorld(true); return Math.max(...PATAS.map((l) => Math.abs(em(a, `pe${l}`).x))); };
    const solto = lado(() => 0);
    expect(lado(null)).toBeLessThan(0.45 * solto);
    expect(lado(() => 0)).toBeCloseTo(solto, 3);
  });

  it('o mato se abre em todo o comprimento dele, e não a nado', () => {
    const a = nova();
    quadro(a);
    const z = a.deitado!().map((p) => p.z), dele = pele(a).map((p) => p.z);
    expect(Math.min(...z)).toBeLessThan(Math.min(...dele) + 0.5);
    expect(Math.max(...z)).toBeGreaterThan(0);
    for (let i = 1; i < z.length; i++) expect(z[i - 1] - z[i]).toBeLessThan(2 * 0.28 * M.abre);
    quadro(a, { nada: true, noChao: false });
    expect(a.deitado!()).toHaveLength(0);
  });

  it('a barriga e as patas que a água sente ficam onde o corpo as tem', () => {
    const a = nova(), v = new THREE.Vector3();
    a.ventre(v);
    expect(v.y).toBeGreaterThan(0.35);
    expect(v.y).toBeLessThan(0.6);
    const sola = PATAS.map(() => new THREE.Vector3());
    quadro(a);
    a.root.updateMatrixWorld(true);
    expect(a.pes(sola)).toBe(true);
    for (const s of sola) expect(Math.abs(s.y)).toBeLessThan(0.01);
    const [fe, fd, te, td] = sola;
    expect(fe.x).toBeGreaterThan(fd.x + 0.2);
    expect(te.x).toBeGreaterThan(td.x + 0.2);
    expect(Math.min(fe.z, fd.z)).toBeGreaterThan(Math.max(te.z, td.z) + 0.8);
  });

  it('recuando para comer, cada pata marca uma vez por ciclo, e para a frente também', () => {
    for (const recua of [false, true]) {
      const a = nova(), anda = { andou: ANDA * DT, recua };
      let marcas = 0, andado = 0;
      for (let i = 0; i < 240; i++) { marcas += quadro(a, anda).length; andado += ANDA * DT; }
      expect(Math.abs(marcas - (4 * andado) / (D.marchas.andar.passada_m * D.escala)), `recua ${recua}`).toBeLessThanOrEqual(3);
    }
  });

  it('no pouso do pulo as quatro patas marcam, cada uma no lugar dela', () => {
    const a = nova();
    for (let i = 1; i <= 20; i++) expect(quadro(a, { andou: TROTE * DT, salto: i / 20 })).toHaveLength(0);
    const marcas = quadro(a);
    expect(marcas).toHaveLength(4);
    a.root.updateMatrixWorld(true);
    for (const l of PATAS) { const p = em(a, `pe${l}`); expect(Math.min(...marcas.map((m) => Math.hypot(m.x - p.x, m.z - p.z))), l).toBeLessThan(0.02); }
    for (const [i, p] of marcas.entries()) for (const o of marcas.slice(i + 1)) expect(Math.hypot(p.x - o.x, p.z - o.z)).toBeGreaterThan(0.15);
  });

  it('trocado em cima do tronco, ele volta com as patas abertas', () => {
    const a = nova(), lado = (): number => { a.root.updateMatrixWorld(true); return Math.abs(em(a, 'peFE').x); };
    quadro(a);
    const solto = lado();
    for (let i = 0; i < 20; i++) quadro(a, { chaoEm: null });
    a.recomecar();
    quadro(a, { surgiu: true });
    expect(lado()).toBeCloseTo(solto, 2);
  });

  it('de um quadro ao outro nada salta: no plano, na ladeira, no tronco, na água, deitando e acordando', () => {
    const a = nova(), ladeira = (x: number, z: number): number => 0.4 * x + 0.05 * Math.sin(2 * z);
    let antes = pele(a), de = a.root.position.z, pior = 0, onde = '';
    const faz = (oque: string, s: number, q: (u: number) => Partial<Movimento> & Pede): void => {
      const n = Math.round(s / DT);
      for (let i = 0; i < n; i++) {
        quadro(a, q((i + 1) / n));
        const agora = pele(a), d = a.root.position.z - de, salto = Math.max(...agora.map((p, k) => Math.hypot(p.x - antes[k].x, p.y - antes[k].y, p.z - antes[k].z - d)));
        if (salto > pior) { pior = salto; onde = oque; }
        antes = agora;
        de = a.root.position.z;
      }
    };
    faz('parado', 0.3, () => ({}));
    faz('andar', 0.7, () => ({ andou: ANDA * DT }));
    faz('trotar', 0.5, () => ({ andou: TROTE * DT, trota: true }));
    faz('pular', 0.45, (u) => ({ andou: TROTE * DT, trota: true, salto: u }));
    faz('pousar', 0.5, () => ({}));
    faz('comer', 0.7, (u) => ({ come: { quanto: u, alto: 0 } }));
    faz('parado', 0.7, () => ({}));
    faz('nadar', 0.5, () => ({ andou: ANDA * DT, nada: true, noChao: false }));
    faz('parado', 0.3, () => ({}));
    faz('deitar', 1.5, () => ({ dorme: true }));
    faz('acordar', 1.5, () => ({}));
    // O chão do teste troca de uma vez: esse quadro não conta.
    for (let i = 0; i < 20; i++) quadro(a, { chaoEm: ladeira });
    antes = pele(a);
    faz('parado na ladeira', 0.3, () => ({ chaoEm: ladeira }));
    faz('pular na ladeira', 0.45, (u) => ({ andou: TROTE * DT, trota: true, salto: u, ar: 0.3, chaoEm: ladeira }));
    faz('pousar na ladeira', 0.5, () => ({ chaoEm: ladeira }));
    faz('nadar', 0.4, () => ({ andou: ANDA * DT, nada: true, noChao: false, chaoEm: ladeira }));
    faz('sair da água', 0.4, () => ({ chaoEm: ladeira }));
    faz('tronco', 0.4, () => ({ chaoEm: null }));
    faz('descer do tronco', 0.4, () => ({ chaoEm: ladeira }));
    expect(pior, onde).toBeLessThan(0.115);
  });

  it('o passo soa quatro vezes por ciclo, mais grave e mais forte que o dos outros', () => {
    const a = nova(), batida = new BatidaPassada();
    let passos = 0;
    for (let i = 0; i < 300; i++) { quadro(a, { andou: ANDA * DT }); const p = a.passo()!; if (batida.quadro(p.clipe, p.fase, AUDIO.passos.batidas)) passos++; }
    expect(Math.abs(passos - (4 * 5 * ANDA) / (D.marchas.andar.passada_m * D.escala))).toBeLessThanOrEqual(2);
    expect(a.passo()!.taxa).toBeLessThan(0.8);
    expect(a.passo()!.ganho).toBeGreaterThan(1);
  });
});

describe('o peso', () => {
  const mesa = (animal: Animal): Mesa => { const m = new Mesa(); m.corpo.vestir(animal); return m; };
  /** A velocidade cheia (px/s) no caminho. */
  const cheia = (animal: Animal, corre: boolean): number => { const m = mesa(animal); let v = 0; for (let i = 0; i < 140; i++) { m.comandos.dirigir({ x: 1, y: 0 }, 'trote'); if (corre && i === 20) m.comandos.correr(); m.corpo.passo(DT, m.mundo, []); v = Math.max(v, m.corpo._vel); } return v; };
  /** Os segundos até ele olhar para trás, na direção direta. */
  const vira = (animal: Animal): number => { const m = mesa(animal); for (let i = 0; i < 30; i++) { m.comandos.dirigir({ x: 1, y: 0 }, 'trote'); m.corpo.passo(DT, m.mundo, []); } let t = 0; for (; m.corpo.olhar.x > -0.9 && t < 5; t += DT) { m.comandos.dirigir({ x: -1, y: 0.05 }, 'trote'); m.corpo.passo(DT, m.mundo, []); } return t; };
  const pula = (animal: Animal): { longe: number; alto: number } => { const m = mesa(animal), anda = (): void => void m.comandos.dirigir({ x: 1, y: 0 }, 'trote'); for (let i = 0; i < 40; i++) { anda(); m.corpo.passo(DT, m.mundo, []); } const de = { ...m.corpo.pos }; let alto = 0; expect(m.comandos.pular()).toMatch(/^ok/); while (m.corpo.noAr()) { anda(); m.corpo.passo(DT, m.mundo, []); alto = Math.max(alto, m.corpo.z); } return { longe: Math.hypot(m.corpo.pos.x - de.x, m.corpo.pos.y - de.y), alto }; };

  it('trota mais devagar que o lobo, e correndo vai igual', () => {
    expect(cheia('bisao', false) / cheia('lobo', false)).toBeCloseTo(M.trote!, 1);
    expect(cheia('bisao', true)).toBeCloseTo(cheia('lobo', true), 0);
  });
  it('vira mais devagar que qualquer outro', () => {
    for (const outro of ANIMAIS.filter((a) => a !== 'bisao')) expect(vira('bisao'), outro).toBeGreaterThan(1.5 * vira(outro));
    expect(vira('bisao')).toBeLessThan(2.1);
  });
  it('pula mais baixo e mais curto que o lobo', () => {
    const b = pula('bisao'), l = pula('lobo');
    expect(l.alto).toBeGreaterThan(0.9 * ACOES.pular.altura);
    expect(b.alto / l.alto).toBeCloseTo(M.pulo!.alto!, 2);
    expect(b.longe / l.longe).toBeCloseTo(M.pulo!.longo!, 2);
  });
  it('dois toques parado firmam as patas; andando, correndo ou num caminho, ele pula', () => {
    const p = mesa('bisao');
    expect(p.comandos.pular()).toBe('ok: firmou');
    expect(p.corpo.noAr()).toBe(false);
    expect(mesa('lobo').comandos.pular()).toMatch(/^ok/);
    for (const como of ['anda', 'corre', 'caminho'] as const) {
      const m = mesa('bisao'), de = { ...m.corpo.pos };
      if (como === 'caminho') m.comandos.seguir([de, { x: de.x + 200, y: de.y }]);
      for (let i = 0; i < 30; i++) { if (como !== 'caminho') m.comandos.dirigir({ x: 1, y: 0 }, 'trote'); if (como === 'corre' && i === 10) m.comandos.correr(); m.corpo.passo(DT, m.mundo, []); }
      expect(m.comandos.pular(), como).toMatch(/^ok/);
      expect(m.corpo.noAr(), como).toBe(true);
    }
    // O pedido no ar de um pulo automático, com ele já sem rumo ao pousar, também não vale.
    const m = mesa('bisao');
    for (let i = 0; i < 30; i++) { m.comandos.dirigir({ x: 1, y: 0 }, 'livre'); m.corpo.passo(DT, m.mundo, []); }
    m.corpo._iniciarPulo();
    for (let i = 0; i < 12; i++) m.corpo.passo(DT, m.mundo, []);
    expect(m.comandos.pular()).toBe('ok: pulo na fila');
    m.comandos.dirigir({ x: 0, y: 0 }, 'livre');
    for (let i = 0; i < 90; i++) m.corpo.passo(DT, m.mundo, []);
    expect(m.corpo.drenarEventos().filter((e) => e === 'pulo:on')).toHaveLength(1);
  });
  it('tem pé onde o lobo já nada, e a mesma água o freia menos', () => {
    expect(nadoDe(M.porte)).toBeGreaterThan(1.5 * nadoDe(1));
    for (const prof of [0.1, 0.3, 0.5]) expect(fatorVau(prof, M.porte)).toBeGreaterThan(fatorVau(prof, 1) + 0.05);
  });
});
