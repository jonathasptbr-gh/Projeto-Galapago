/** A garça: a forma, quando ela voa, e por onde. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import DADOS from '../../dados/corpos.json';
import ACOES from '../../dados/acoes.json';
import GESTOS from '../../dados/gestos.json';
import { CENTRO_DO_CORPO, RAIO_DO_CORPO } from '../src/agua_reflexo_corpo';
import type { Movimento } from '../src/corpos/ator';
import { AtorDeForma } from '../src/corpos/ator_forma';
import { GARCA } from '../src/corpos/garca';
import { criarComandos } from '../src/sim/comandos';
import { colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Gestos } from '../src/sim/gestos';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { SUPERFICIE, type Mundo } from '../src/sim/mundo';
import type { PataNoChao } from '../src/sim/pegadas';
import type { Vec2 } from '../src/sim/vec';
import { GOLPE_NO_ALTO, Voo, type JeitoDeVoar, type PedidoDeVoo, type Relevo } from '../src/sim/voo';
import { AlturaDoCorpo } from '../src/sim/altura_corpo';
import { chaoEmVolta } from './apoio/janela_do_jogo';
import { chaoDoLugar } from './apoio/subida_barranco';

const GRAU = Math.PI / 180;
const V = DADOS.garca.medidas.voo, DT = 1 / 60;
const pede = (p: Partial<PedidoDeVoo> = {}): PedidoDeVoo => ({ falta: null, dirigida: false, paraPouso: false, traco: null, corre: false, vel: 3.4, vento: 0, livre: true, pousa: () => true, chao: 0, fim: () => 0, medio: () => 0, relevo: () => plano(0), ...p });
/** O chão liso nesta altitude, com isto de alto logo à frente. */
const plano = (chao: number, topo = chao): Relevo => { const minima = Math.max(chao + V.cruza_m[0], topo + 0.25); return { minima, sobe: -9, topo, rente: chao + V.rasante.rente_m, segue: -9, copa: false }; };
const por = (v: Voo, s: number, p: PedidoDeVoo): void => { for (let t = 0; t < s; t += DT) { v.passo(DT, V, p); v.velocidade(DT, p.vel, p.falta); } };

const D = DADOS.garca, nova = (): AtorDeForma => new AtorDeForma('garca', GARCA, D);
function pele({ corpo: c }: AtorDeForma): THREE.Vector3[] {
  c.root.updateMatrixWorld(true);
  c.malha.skeleton.update();
  return Array.from({ length: c.triangulos * 3 }, (_, i) => c.malha.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(c.malha.matrixWorld));
}
interface Pede { corre?: boolean; trote?: boolean; come?: { quanto: number; alto: number } }
/** Um quadro, como o sistema o conta ao desenho, com ela indo para o z que cresce. */
function quadro(a: AtorDeForma, q: Partial<Movimento> & Pede = {}): PataNoChao[] {
  const andou = q.andou ?? 0, r = a.root.position;
  r.z += andou;
  r.y = q.ar ?? 0;
  return a.mover({
    dt: DT, andando: andou > 0, andou, vel: andou / DT, recua: false, noPlano: 1, chaoEm: null, noChao: !q.voo && q.salto === undefined, nada: false, salto: null, voo: null, ar: 0, surgiu: false, folga: () => 1,
    em: { x: 0, z: r.z }, rumo: Math.PI / 2, chao: { acima: 0, x: 0, z: 0 } as never, ...q,
    corpo: { fazendo: () => (q.come ? { oque: 'comer', ...q.come, noAlto: false } : null), correndo: () => !!q.corre, trotando: () => !!q.trote || !!q.corre, velocidade: 110, golpes: { pose: null } } as never,
  });
}
const voando = (jeito: JeitoDeVoar, quanto = 1, sobe = 0, inclina = 0): Partial<Movimento> => ({ voo: { quanto, jeito, fecha: +(jeito === 'rasante'), inclina, sobe }, ar: quanto * V.cruza_m[0] });
/** Tudo o que ela faz, um quadro por vez. */
function tudo(a: AtorDeForma, olha: (oque: string) => void): void {
  const faz = (oque: string, s: number, q: (u: number) => Partial<Movimento> & Pede): void => { const n = Math.round(s / DT); for (let i = 0; i < n; i++) { quadro(a, q((i + 1) / n)); olha(oque); } };
  faz('parada', 1, () => ({}));
  faz('andar', 2, () => ({ andou: DT }));
  faz('impulso', 0.15, (u) => ({ andou: DT, impulso: u < 0.6 ? u / 0.6 : 1 - 1.5 * ((u - 0.6) / 0.4) }));
  faz('decolar', 0.8, (u) => ({ andou: 3.4 * DT, ...voando('bate', u, 1.6) }));
  faz('voar', 2, () => ({ andou: 3.4 * DT, ...voando('bate', 1, 0.8) }));
  faz('planar', 1, () => ({ andou: 3.4 * DT, ...voando('plana', 1, -0.26) }));
  for (const lado of [1, -1]) faz('curva', 0.8, () => ({ andou: 3.4 * DT, ...voando('plana', 1, 0, 0.7 * lado) }));
  faz('correr no ar', 1, () => ({ andou: 5.8 * DT, corre: true, ...voando('bate') }));
  faz('empinar', 0.5, () => ({ andou: 3.4 * DT, ...voando('empina', 1, 2.9) }));
  faz('investir', V.rasante.golpe_s, (u) => ({ andou: 5 * DT, voo: { quanto: 1, jeito: 'golpe', golpe: u - 1e-6, inclina: 0, sobe: 0 }, ar: V.cruza_m[0] }));
  faz('rasante', 0.9, () => ({ andou: 6 * DT, ...voando('rasante', 1, -8) }));
  faz('abrir', 0.15, (u) => ({ andou: 6 * DT, voo: { quanto: 1, jeito: 'rente', fecha: 1 - u, inclina: 0, sobe: -5 * (1 - u) }, ar: 0.3 + 0.7 * (1 - u) }));
  faz('rente', V.rasante.rente_s, () => ({ andou: 6 * DT, voo: { quanto: 1, jeito: 'rente', inclina: 0, sobe: 0 }, ar: V.rasante.rente_m }));
  faz('nivelar', 0.6, () => ({ andou: 6 * DT, ...voando('plana', 1, -0.3) }));
  faz('mergulhar', 0.8, () => ({ andou: 4 * DT, ...voando('mergulha', 1, -3) }));
  faz('pousar', 1.6, (u) => ({ andou: (3.4 - 2 * u) * DT, ...voando('pousa', 1 - u, -0.8) }));
  faz('parada', 1, () => ({}));
  faz('correr', 1.5, () => ({ andou: 3.4 * DT, trote: true }));
  faz('pular', 0.5, (u) => ({ andou: 3.4 * DT, trote: true, salto: u, ar: 4 * u * (1 - u) * 0.5 }));
  faz('andar', 1, () => ({ andou: DT }));
  faz('nadar', 1, () => ({ andou: DT, nada: true, noChao: false }));
  faz('sair da água', 0.3, () => ({}));
  faz('parada', 1, () => ({}));
  faz('comer', 1, (u) => ({ come: { quanto: Math.min(1, u), alto: 0.1 } }));
  faz('parada', 1, () => ({}));
}

describe('a garça', () => {
  it('é uma malha só, de poucos triângulos, com cor em todo tom', () => {
    const a = nova(), { color } = a.corpo.malha.geometry.attributes;
    expect(a.corpo.triangulos).toBeLessThan(3500);
    for (let v = 0; v < color.count; v++) expect(Number.isFinite(color.getX(v) + color.getY(v) + color.getZ(v))).toBe(true);
  });

  it('no chão os pés pousam nele e nada o fura; no ar também não', () => {
    const a = nova();
    tudo(a, (oque) => {
      const y = Math.min(...pele(a).map((p) => p.y));
      // Comendo no chão, a ponta do bico entra nele.
      if (oque !== 'nadar' && oque !== 'sair da água') expect(y, oque).toBeGreaterThan(oque === 'comer' ? -0.08 : -0.035);
      if (oque === 'parada' || oque === 'andar') expect(y, oque).toBeLessThan(0.12);
    });
  });

  it('o pescoço é uma curva sem quina em tudo o que ela faz: nenhum gomo dobra muito sobre o vizinho', () => {
    const a = nova(), gomos = Object.keys(GARCA.juntas).filter((n) => /^p\d/.test(n));
    let maior = 0;
    tudo(a, (oque) => {
      a.root.updateMatrixWorld(true);
      const p = [...gomos, 'cabeca'].map((n) => a.corpo.juntas[n].getWorldPosition(new THREE.Vector3())), rumo = p.slice(1).map((q, i) => q.clone().sub(p[i]));
      for (let i = 1; i < rumo.length; i++) { const d = rumo[i].angleTo(rumo[i - 1]) * (180 / Math.PI); maior = Math.max(maior, d); expect(d, oque).toBeLessThan(40); }
    });
    expect(maior).toBeGreaterThan(8);
  });

  it.each([[0.6, {}], [1, {}], [3.4, { trote: true }]])('a %s m/s o pé no chão não desliza, e cada pé marca a lama na sua vez', (vel, q) => {
    const a = nova(), marcas: PataNoChao[] = [], pes = ['peE', 'peD'], antes = new Map<string, THREE.Vector3>();
    let parados = 0;
    for (let i = 0; i < 6 / vel / DT; i++) {
      marcas.push(...quadro(a, { andou: vel * DT, ...q }));
      a.root.updateMatrixWorld(true);
      for (const n of pes) {
        const p = a.corpo.juntas[n].getWorldPosition(new THREE.Vector3()), de = antes.get(n);
        if (i > 30 && de && p.y < 0.035 && de.y < 0.035) { expect(Math.abs(p.z - de.z), n).toBeLessThan(0.25 * vel * DT + 1e-3); parados++; }
        antes.set(n, p);
      }
    }
    expect(parados).toBeGreaterThan(40);
    expect(marcas.length).toBeGreaterThan(5);
    for (let i = 1; i < marcas.length; i++) expect(Math.sign(marcas[i].x)).toBe(-Math.sign(marcas[i - 1].x));
  });

  it('planando, o corpo, o bico e as pernas vão na horizontal, e a frente da asa não fica abaixo de trás', () => {
    const a = nova(), em = (n: string, p: [number, number, number] = [0, 0, 0]): THREE.Vector3 => a.corpo.juntas[n].localToWorld(new THREE.Vector3(...p));
    for (let i = 0; i < 90; i++) quadro(a, { andou: 3.4 * DT, ...voando('plana', 1, -0.26) });
    a.root.updateMatrixWorld(true);
    const graus = (de: THREE.Vector3, ate: THREE.Vector3): number => Math.atan2(ate.y - de.y, Math.abs(ate.z - de.z)) * (180 / Math.PI);
    // Do rabo ao peito, pelo eixo do molde.
    expect(Math.abs(graus(em('tronco', [0, -0.05, -0.36]), em('tronco', [0, 0.12, 0.25])))).toBeLessThan(5);
    expect(Math.abs(graus(em('cabeca'), em('cabeca', [0, 0, 0.5])))).toBeLessThan(12);
    for (const l of ['E', 'D']) {
      expect(em(`coxa${l}`).z - em(`pe${l}`).z).toBeGreaterThan(0.5);
      expect(Math.abs(graus(em(`coxa${l}`), em(`pe${l}`)))).toBeLessThan(10);
      for (const n of ['ombro', 'cotovelo', 'punho']) expect(graus(em(n + l, [0, 0, -0.3]), em(n + l)), n).toBeGreaterThan(0);
    }
  });

  it('no impulso o corpo baixa e depois se estica, com os pés onde estavam', () => {
    // A altura da junta do pé posto no chão (m).
    const PISA = 0.028;
    for (const trote of [false, true]) for (let fase = 5; fase < 60; fase += 5) {
      const em = (impulso: number): { corpo: number; pes: THREE.Vector3[] } => {
        const a = nova();
        for (let i = 0; i < 60 + fase; i++) quadro(a, { andou: (trote ? 3.4 : 1) * DT, trote });
        quadro(a, { andou: 0, andando: true, vel: trote ? 3.4 : 1, trote, impulso });
        a.root.updateMatrixWorld(true);
        const y = (n: string): THREE.Vector3 => a.corpo.juntas[n].getWorldPosition(new THREE.Vector3());
        return { corpo: y('tronco').y, pes: [y('peE'), y('peD')] };
      };
      const sem = em(0), baixo = em(1), alto = em(-0.5);
      expect(sem.corpo - baixo.corpo).toBeGreaterThan(0.08);
      expect(alto.corpo - sem.corpo).toBeGreaterThan(0.04);
      // O pé posto no chão não sai do lugar; o que a perna esticada não punha nele ainda, encosta.
      sem.pes.forEach((p, i) => {
        if (p.y < PISA + 0.002) expect(p.distanceTo(baixo.pes[i]), `fase ${fase}`).toBeLessThan(0.002);
        expect(baixo.pes[i].y).toBeGreaterThan(PISA - 0.002);
        expect(baixo.pes[i].y).toBeLessThan(p.y + 0.002);
      });
    }
  });

  it('no salto as pernas vão do chão para trás, sem pender nem passar à frente, e o corpo aponta para cima e para a frente', () => {
    for (let fase = 0; fase < 40; fase += 5) {
      const a = nova(), em = (n: string, p: [number, number, number] = [0, 0, 0]): THREE.Vector3 => a.corpo.juntas[n].localToWorld(new THREE.Vector3(...p));
      for (let i = 0; i < 60 + fase; i++) quadro(a, { andou: 3.4 * DT, trote: true });
      let antes = -Infinity;
      for (let i = 0; i < 30; i++) {
        quadro(a, { andou: 4 * DT, ...voando('bate', Math.min(1, i / 24), 2) });
        a.root.updateMatrixWorld(true);
        if (i < 9) continue;
        const atras = Math.min(...['E', 'D'].map((l) => em(`coxa${l}`).z - em(`pe${l}`).z));
        expect(atras, `fase ${fase} quadro ${i}`).toBeGreaterThan(Math.max(0.1, antes - 0.01));
        antes = atras;
        const rabo = em('tronco', [0, -0.05, -0.36]), peito = em('tronco', [0, 0.12, 0.25]);
        expect(Math.atan2(peito.y - rabo.y, peito.z - rabo.z)).toBeLessThan(0.7);
        if (i < 16) expect(peito.y - rabo.y).toBeGreaterThan(0.05);
      }
      expect(antes).toBeGreaterThan(0.5);
    }
  });

  it('batendo, o corpo sobe quando a asa desce, e o contrário; planando, não balança', () => {
    const a = nova(), faixa = (jeito: JeitoDeVoar): { balanco: number; juntos: number } => {
      const corpo: number[] = [], ponta: number[] = [];
      for (let i = 0; i < 180; i++) {
        quadro(a, { andou: 3.4 * DT, ...voando(jeito) });
        if (i < 60) continue;
        a.root.updateMatrixWorld(true);
        corpo.push(a.corpo.juntas.tronco.getWorldPosition(new THREE.Vector3()).y);
        ponta.push(a.corpo.juntas.punhoE.getWorldPosition(new THREE.Vector3()).y - corpo[corpo.length - 1]);
      }
      const meio = (l: number[]): number => l.reduce((s, y) => s + y, 0) / l.length, mc = meio(corpo), mp = meio(ponta);
      return { balanco: Math.max(...corpo) - Math.min(...corpo), juntos: corpo.reduce((s, y, i) => s + (y - mc) * (ponta[i] - mp), 0) };
    };
    const bate = faixa('bate');
    expect(bate.balanco).toBeGreaterThan(0.12);
    expect(bate.juntos).toBeLessThan(0);
    expect(faixa('plana').balanco).toBeLessThan(0.01);
  });

  it('no rasante ela é uma flecha: o punho junto ao corpo, as pontas ao lado da cauda e as pernas na linha do corpo; o golpe antes dele ergue e baixa as asas de uma vez', () => {
    const larga = (a: AtorDeForma): number => { const x = pele(a).map((p) => p.x); return Math.max(...x) - Math.min(...x); };
    const a = nova(), em = (n: string, p: [number, number, number] = [0, 0, 0]): THREE.Vector3 => a.corpo.juntas[n].localToWorld(new THREE.Vector3(...p));
    const vai = (s: number, jeito: JeitoDeVoar, sobe: number): void => { for (let t = 0; t < s; t += DT) quadro(a, { andou: 5 * DT, ...voando(jeito, 1, sobe) }); };
    // Planando, batendo no alto e batendo embaixo: de qualquer ponto o golpe sobe e desce.
    for (const [jeito, s] of [['plana', 1.5], ['bate', 1.5], ['bate', 1.65], ['bate', 1.8], ['empina', 1.3]] as const) {
      vai(s, jeito, 0);
      const n = Math.round(V.rasante.golpe_s / DT), alto: number[] = [];
      for (let i = 1; i <= n; i++) {
        quadro(a, { andou: 5 * DT, voo: { quanto: 1, jeito: 'golpe', golpe: i / n - 1e-6, inclina: 0, sobe: 0 }, ar: V.cruza_m[0] });
        a.root.updateMatrixWorld(true);
        alto.push(em('punhoE').y - em('tronco').y);
      }
      const topo = alto.indexOf(Math.max(...alto));
      expect(Math.max(...alto), jeito).toBeGreaterThan(0.35);
      expect(alto[n - 1], jeito).toBeLessThan(-0.1);
      expect(topo, jeito).toBeLessThan(n * 0.6);
    }
    vai(1.5, 'plana', 0);
    const aberta = larga(a);
    vai(0.25, 'rasante', -7);
    expect(larga(a)).toBeLessThan(aberta * 0.35);
    vai(0.3, 'rasante', -7);
    expect(larga(a)).toBeLessThan(aberta * 0.27);
    a.root.updateMatrixWorld(true);
    const corpo = em('tronco', [0, 0.12, 0.25]).sub(em('tronco', [0, -0.05, -0.36])), perna = em('coxaE').sub(em('peE'));
    expect(corpo.angleTo(perna) * (180 / Math.PI)).toBeLessThan(15);
    vai(0.8, 'plana', 0);
    expect(larga(a)).toBeGreaterThan(aberta * 0.9);
  });

  it('rente ao chão, o bico alcança o que está nele, e nem o corpo, nem as asas, nem as pernas o tocam; a boca é a ponta do bico', () => {
    const a = nova(), boca = new THREE.Vector3(), vai = (s: number, jeito: JeitoDeVoar, sobe: number, ar: number): void => { for (let t = 0; t < s; t += DT) quadro(a, { andou: 6 * DT, voo: { quanto: 1, jeito, fecha: +(jeito === 'rasante'), inclina: 0, sobe }, ar }); };
    for (const [inclina, antes] of [[0, 'rasante'], [0.5, 'golpe'], [-0.5, 'plana']] as const) {
      vai(0.6, antes, -3, 1.2);
      vai(0.3, 'rente', -1, 0.4);
      for (let t = 0; t < V.rasante.rente_s; t += DT) {
        quadro(a, { andou: 6 * DT, voo: { quanto: 1, jeito: 'rente', inclina, sobe: 0 }, ar: V.rasante.rente_m });
        if (t < 0.2) continue;
        expect(a.boca(boca)).toBe(true);
        const tudo = pele(a), ponta = tudo.reduce((m, p) => (p.z > m.z ? p : m));
        expect(boca.distanceTo(ponta)).toBeLessThan(0.05);
        expect(boca.y).toBeGreaterThan(0.02);
        expect(boca.y).toBeLessThan(0.25);
        // Tudo o que não é o pescoço nem a cabeça passa mais alto.
        const resto = Math.min(...tudo.filter((p) => p.z < a.root.position.z + 0.2).map((p) => p.y));
        if (!inclina) expect(resto).toBeGreaterThan(0.3);
        else expect(resto).toBeGreaterThan(0.1);
      }
    }
  });

  it('subindo, no nível e no rasante, as pernas passam por baixo da cauda, sem furá-la', () => {
    const cauda = new THREE.Vector3(...GARCA.juntas.cauda.em), de = new THREE.Vector3(), ate = new THREE.Vector3();
    /** O menor vão (m do molde) entre o eixo das pernas e o plano da cauda, onde uma passa sob a outra. */
    const vao = (a: AtorDeForma): number => {
      const { juntas, root } = a.corpo;
      let menor = Infinity;
      root.updateMatrixWorld(true);
      for (const l of ['E', 'D']) for (const [x, y] of [['coxa', 'canela'], ['canela', 'pe']]) for (let u = 0; u <= 1; u += 0.1) {
        const p = juntas.cauda.worldToLocal(juntas[x + l].getWorldPosition(de).lerp(juntas[y + l].getWorldPosition(ate), u)).add(cauda);
        if (p.z < -0.3 && p.z > -0.53) menor = Math.min(menor, 0.7 + (p.z + 0.26) * 0.24 - p.y);
      }
      return menor;
    };
    const jeitos: readonly (readonly [JeitoDeVoar | null, JeitoDeVoar, number, boolean, number])[] = [
      [null, 'bate', 2.3, false, 0.8], ['plana', 'bate', 0.85, false, 1], ['bate', 'empina', 2.7, true, 2], ['rente', 'bate', 2.2, false, 1], ['rente', 'rente', 2.5, false, 0.7],
      ['plana', 'plana', -0.26, false, 1], ['plana', 'bate', 0, false, 1], ['plana', 'golpe', 0, false, V.rasante.golpe_s], ['plana', 'rasante', -8, false, 1], ['rasante', 'rente', 0, false, 0.7],
    ];
    for (const [antes, jeito, sobe, corre, s] of jeitos) {
      const a = nova(), vai = (j: JeitoDeVoar, quanto: number, velSobe: number, golpe: number | null): void => { quadro(a, { andou: 5 * DT, corre, voo: { quanto, jeito: j, golpe, fecha: +(j === 'rasante'), inclina: 0, sobe: velSobe }, ar: 1 }); };
      if (antes) for (let t = 0; t < 1.5; t += DT) vai(antes, 1, 0, null);
      for (let t = 0; t < s; t += DT) {
        vai(jeito, antes ? 1 : Math.min(1, t / 0.6), sobe, jeito === 'golpe' ? Math.min(0.999, t / s) : null);
        expect(vao(a), `${antes ?? 'do chão'} > ${jeito} a ${sobe} m/s, aos ${t.toFixed(2)} s`).toBeGreaterThan(0.035);
      }
    }
  });

  it('de um quadro ao outro nada salta, também ao decolar, virar, mergulhar, pousar e comer', () => {
    const a = nova();
    let antes = pele(a), de = a.root.position.clone(), pior = 0, onde = '';
    tudo(a, (oque) => {
      const agora = pele(a), dela = a.root.position.clone().sub(de), salto = Math.max(...agora.map((p, i) => p.distanceTo(antes[i].add(dela))));
      // O golpe da investida é a batida mais rápida que há.
      if (oque === 'investir') expect(salto).toBeLessThan(0.5);
      else if (salto > pior) { pior = salto; onde = oque; }
      antes = agora;
      de = a.root.position.clone();
    });
    // O mais depressa é a ponta da asa na batida.
    expect(pior, onde).toBeLessThan(0.35);
  });

  it.each([0.1, 0.7, 1.4])('comendo a %s m de altura, o bico chega lá', (alto) => {
    const a = nova();
    let perto = Infinity;
    for (let i = 0; i < 30; i++) quadro(a);
    for (let i = 1; i <= 30; i++) {
      quadro(a, { come: { quanto: i / 30, alto } });
      a.root.updateMatrixWorld(true);
      perto = Math.min(perto, Math.abs(a.corpo.juntas.cabeca.localToWorld(new THREE.Vector3(0, -0.014, 0.4)).y - alto));
    }
    expect(perto).toBeLessThan(0.14);
  });

  it('na água funda só a parte de baixo da perna rema, uma de cada vez, no ritmo dela: empurra fundo e para trás e volta encolhida; parada, de leve', () => {
    const nada = (vel: number): { voltas: number; vai: number; corpo: number } => {
      const a = nova(), l: { e: THREE.Vector3; d: THREE.Vector3; joelho: THREE.Vector3; quadril: THREE.Vector3; corpo: number }[] = [], em = (n: string): THREE.Vector3 => a.corpo.juntas[n].getWorldPosition(new THREE.Vector3()).sub(a.root.position);
      for (let i = 0; i < 300; i++) {
        quadro(a, { andou: vel * DT, andando: vel > 0, nada: true, noChao: false });
        a.root.updateMatrixWorld(true);
        if (i >= 60) l.push({ e: em('peE'), d: em('peD'), joelho: em('canelaE'), quadril: em('coxaE'), corpo: em('tronco').y });
      }
      let juntos = 0, voltas = 0, fundoAtras = 0, fundoFrente = 0;
      const meio = l.reduce((s, q) => s + q.e.z, 0) / l.length;
      for (let i = 1; i < l.length; i++) {
        const de = l[i - 1].e, e = l[i].e;
        juntos += (e.z - meio) * (l[i].d.z - meio);
        if (de.z < meio && e.z >= meio) voltas++;
        if (e.z < de.z) fundoAtras += e.y * (de.z - e.z); else fundoFrente += e.y * (e.z - de.z);
      }
      expect(juntos, `${vel} m/s`).toBeLessThan(0);
      expect(fundoAtras, `${vel} m/s`).toBeLessThan(fundoFrente);
      const faixa = (f: (q: (typeof l)[number]) => number): number => Math.max(...l.map(f)) - Math.min(...l.map(f));
      for (const q of l) {
        const coxa = q.joelho.clone().sub(q.quadril), canela = q.e.clone().sub(q.joelho);
        // A coxa vai deitada para trás, e a junta nunca se estica.
        expect(-coxa.z / coxa.length(), `${vel} m/s`).toBeGreaterThan(0.95);
        expect(coxa.angleTo(canela) / GRAU, `${vel} m/s`).toBeGreaterThan(30);
      }
      expect(faixa((q) => q.joelho.z) + faixa((q) => q.joelho.y), `${vel} m/s`).toBeLessThan(0.07);
      return { voltas, vai: faixa((q) => q.e.z), corpo: faixa((q) => q.corpo) };
    };
    const parada = nada(0), devagar = nada(0.7), depressa = nada(1.5);
    expect(parada.vai).toBeGreaterThan(0.1);
    expect(parada.vai).toBeLessThan(0.3);
    expect(depressa.vai).toBeGreaterThan(0.3);
    expect(parada.voltas).toBeGreaterThan(0);
    expect(devagar.voltas).toBeGreaterThan(parada.voltas);
    expect(depressa.voltas).toBeGreaterThan(devagar.voltas);
    for (const q of [parada, devagar, depressa]) expect(q.corpo).toBeLessThan(0.05);
  });

  it('o reflexo na água a contém de asa aberta e fechada', () => {
    const a = nova(), centro = new THREE.Vector3(), c = a.comprimento();
    // O toque nela e as gotas do elemento seguem o corpo, não a envergadura.
    expect(a.espinha()).toBeLessThan(0.6 * c);
    tudo(a, (oque) => {
      a.meio.getWorldPosition(centro).y += CENTRO_DO_CORPO * c;
      expect(Math.max(...pele(a).map((v) => v.distanceTo(centro))), oque).toBeLessThan(RAIO_DO_CORPO * c);
    });
  });
});

describe('o voo baixo', () => {
  const [baixa, alta] = V.cruza_m;
  it('o caminho até o dobro do de antes se faz a pé; o comprido se voa, depois de uma corridinha', () => {
    expect(V.curto_m).toBeGreaterThan(5);
    const v = new Voo();
    por(v, 2, pede({ falta: V.curto_m * 0.95 }));
    expect(v.voando).toBe(false);
    v.passo(DT, V, pede({ falta: V.curto_m * 1.1, vel: 0 }));
    por(v, 0.1, pede({ falta: V.curto_m * 1.1 }));
    expect(v.voando).toBe(false);
    por(v, 0.3, pede({ falta: V.curto_m * 1.1 }));
    expect(v.voando).toBe(true);
  });
  it('levada pela direção, ela anda o mesmo tanto antes de voar, a passo ou depressa; parar recomeça a conta', () => {
    for (const vel of [0.9, 3.4]) {
      const v = new Voo();
      let m = 0;
      while (!v.voando && m < 20) { v.passo(DT, V, pede({ dirigida: true, vel })); m += vel * DT; }
      expect(Math.abs(m - V.curto_direto_m)).toBeLessThan(0.3);
    }
    // Um pouquinho antes do que no caminho traçado (operador).
    expect(V.curto_direto_m / V.curto_m).toBeGreaterThan(0.8);
    expect(V.curto_direto_m / V.curto_m).toBeLessThan(0.9);
    const v = new Voo();
    for (let i = 0; i < 6; i++) { por(v, 1.2, pede({ dirigida: true })); v.passo(DT, V, pede({ dirigida: true, vel: 0 })); expect(v.voando).toBe(false); }
  });
  it('antes de sair do chão ela se agacha e estica as pernas, andando e sem demora; no caminho curto e no ar, não', () => {
    for (const vel of [0.9, 3.4, 5.8]) for (const falta of [null, 20]) {
      const v = new Voo(), p = pede({ falta, dirigida: falta === null, vel, corre: vel > 5 }), vistos: number[] = [];
      let andou = 0;
      for (let t = 0; t < 12 && !v.voando; t += DT) { v.passo(DT, V, p); andou += vel * DT; if (v.impulso && !v.voando) vistos.push(v.impulso); }
      expect(v.voando).toBe(true);
      const topo = vistos.indexOf(Math.max(...vistos));
      expect(vistos[topo]).toBeGreaterThan(0.95);
      expect(vistos[vistos.length - 1]).toBeLessThan(-0.2);
      for (let i = 1; i < vistos.length; i++) expect((vistos[i] - vistos[i - 1]) * (i <= topo ? 1 : -1)).toBeGreaterThanOrEqual(0);
      expect(vistos.length * DT).toBeLessThan(0.2);
      // A corridinha é a de sempre, ou o tempo do impulso, se ela o cobre antes.
      const quer = falta === null ? V.curto_direto_m : 0.7;
      expect(andou).toBeLessThan(Math.max(quer, vel * 0.15) + 2.5 * vel * DT);
      // O salto a joga também para a frente, e isso se gasta logo.
      expect(v.sobe).toBeGreaterThan(2);
      expect(v.velocidade(DT, vel, falta)).toBeGreaterThan(vel + 0.8);
      for (let t = 0; t < 0.6; t += DT) v.velocidade(DT, vel, falta);
      expect(v.velocidade(DT, vel, falta)).toBe(vel);
      por(v, 1, p);
      expect(v.rasante()).toBe(true);
      for (let t = 0; t < 3; t += DT) { v.passo(DT, V, p); expect(v.impulso).toBe(0); }
    }
    const v = new Voo();
    for (let t = 0; t < 1.5; t += DT) { v.passo(DT, V, pede({ falta: V.curto_m - 3.4 * t })); expect(v.impulso).toBe(0); }
  });

  it('no caminho ela sobe batendo as asas, plana perdendo altura e repete; correndo, não plana', () => {
    const v = new Voo(), jeitos: string[] = [];
    let caiu = 0;
    for (let t = 0; t < 12; t += DT) {
      const antes = v.acima;
      v.passo(DT, V, pede({ falta: 99 }));
      if (jeitos[jeitos.length - 1] !== v.jeito) jeitos.push(v.jeito);
      if (v.jeito === 'plana' && t > 2) { expect(v.acima).toBeGreaterThan(baixa - 0.1); caiu += Math.max(0, antes - v.acima); }
      expect(v.acima).toBeLessThan(alta + 0.25);
    }
    expect(jeitos.slice(0, 5)).toEqual(['bate', 'plana', 'bate', 'plana', 'bate']);
    expect(caiu).toBeGreaterThan(0.8);
    por(v, 1, pede({ falta: 99, corre: true }));
    for (let t = 0; t < 4; t += DT) { v.passo(DT, V, pede({ falta: 99, corre: true })); expect(v.jeito).toMatch(/bate|empina/); }
  });
  it.each([2, 3.4, 5.8])('o pouso é uma rampa que se alonga com a velocidade: a %s m/s ela freia, desce sem salto e toca andando', (vel) => {
    const v = new Voo();
    por(v, 4, pede({ falta: 99, vel }));
    const longo = v.paraPousar(vel);
    let falta = longo + 0.5, antes = v.acima, tocou = 0, anda = vel;
    while (falta > 0.05 && !tocou) {
      v.passo(DT, V, pede({ falta, vel: anda }));
      anda = v.velocidade(DT, vel, falta);
      falta -= anda * DT;
      expect(antes - v.acima).toBeLessThan(2.7 * DT);
      antes = v.acima;
      if (!v.voando) tocou = falta;
    }
    expect(tocou).toBeGreaterThan(0.3);
    expect(tocou).toBeLessThan(1);
    expect(anda).toBeLessThan(1.8);
    expect(longo).toBeGreaterThan(vel * 1.1);
  });
  it('o vento forte não a deixa decolar e põe no chão a que voa; no meio-termo ela não sobe e desce sem parar', () => {
    const longo = pede({ falta: 50 }), [levanta, aguenta] = V.vento, meio = { ...longo, vento: (levanta + aguenta) / 2 };
    expect(aguenta).toBeGreaterThan(levanta);
    const v = new Voo();
    por(v, 1, meio);
    expect(v.voando).toBe(false);
    por(v, 2, longo);
    por(v, 2, meio);
    expect(v.voando && !v.pousando).toBe(true);
    por(v, 4, { ...longo, vento: aguenta + 0.1 });
    expect(v.voando).toBe(false);
  });
  it('onde não cabe, a rampa se estica: ela passa rente até haver lugar, e então pousa', () => {
    const v = new Voo();
    por(v, 2, pede({ falta: 50 }));
    por(v, 3, pede({ falta: 50, vento: 9, pousa: () => false, relevo: () => plano(0, 0.5) }));
    expect(v.acima).toBeCloseTo(0.75, 1);
    por(v, 1, pede({ falta: 50, vento: 9 }));
    expect(v.voando).toBe(false);
  });
  it('barrada no ar, ela desce e não torna a subir até andar ou ganhar caminho novo', () => {
    const v = new Voo(), caminho = pede({ falta: 10 });
    por(v, 1, caminho);
    por(v, 2, { ...caminho, vel: 0 });
    expect(v.voando).toBe(false);
    por(v, 2, { ...caminho, vel: 0 });
    expect(v.voando).toBe(false);
    por(v, 0.5, pede({ falta: 8 }));
    expect(v.voando).toBe(true);
  });
  it('a corrida segurada a sobe sem parar até o teto, e ela fica nele batendo as asas; solta, plana até o voo comum', () => {
    const v = new Voo(), corre = pede({ falta: 999, corre: true, vel: 5.8 }), solta = pede({ falta: 999 });
    por(v, 3, solta);
    let antes = v.acima, sobe = v.sobe, t = 0;
    for (; v.acima < V.teto_m - 0.5; t += DT) {
      v.passo(DT, V, corre);
      if (t > 0.3) { expect(v.sobe).toBeGreaterThan(0.8); expect(v.jeito).toMatch(/empina|bate/); }
      expect(Math.abs(v.sobe - sobe)).toBeLessThan(0.5);
      sobe = v.sobe;
    }
    expect(t).toBeLessThan(4);
    por(v, 1.5, corre);
    for (t = 0; t < 8; t += DT) { v.passo(DT, V, corre); expect(v.jeito).toBe('bate'); expect(Math.abs(v.acima - V.teto_m)).toBeLessThan(0.1); }
    let planou = 0;
    for (; v.acima > alta && planou < 40; planou += DT) {
      antes = v.acima;
      v.passo(DT, V, solta);
      expect(v.jeito).toBe('plana');
      expect(antes - v.acima).toBeLessThan(0.7 * DT);
    }
    // Um planeio comprido, que se vê descer.
    expect(planou).toBeGreaterThan(8);
    expect(planou).toBeLessThan(20);
    por(v, 6, solta);
    expect(v.acima).toBeLessThan(alta + 0.3);
    expect(v.acima).toBeGreaterThan(baixa - 0.1);
  });
  /** O rasante de agora até ele acabar: o que se viu, e quanto levou. */
  const cai = (v: Voo, p: PedidoDeVoo, vel: number): { s: number; maior: number; acima: number[]; recolhida: number; bateu: number; antes: number } => {
    const r = { s: 0, maior: vel, acima: [v.acima], recolhida: 0, bateu: 0, antes: vel };
    let sobe = v.sobe, antes = vel;
    for (; r.s < 5; r.s += DT) {
      v.passo(DT, V, p);
      const agora = v.velocidade(DT, vel, p.falta);
      expect(Math.abs(v.sobe - sobe)).toBeLessThan(0.45);
      expect(Math.abs(agora - antes)).toBeLessThan(0.3);
      sobe = v.sobe;
      antes = agora;
      r.maior = Math.max(r.maior, agora);
      r.acima.push(v.acima);
      if (v.jeito === 'rasante') r.recolhida += DT;
      if (v.jeito === 'golpe') {
        expect(r.recolhida).toBe(0);
        r.bateu += DT;
        if (v.golpe! < GOLPE_NO_ALTO) r.antes = agora;
      }
      if (v['cai'] === null) break;
    }
    return r;
  };
  /** O que se viu do rasante: a queda, o trecho rente e a volta. */
  const trechos = (acima: number[]): { chegou: number; rente: number } => {
    const perto = acima.map((y) => y < V.rasante.rente_m + 0.15), chegou = perto.indexOf(true);
    return { chegou: chegou * DT, rente: perto.filter(Boolean).length * DT };
  };
  it.each([3.4, 5.8])('a %s m/s, o rasante do teto cai cada vez mais depressa até rente ao chão, segue assim e volta em curva à altura comum, sem pousar; a velocidade a mais passa', (vel) => {
    const v = new Voo(), p = pede({ falta: 999, vel });
    por(v, 9, { ...p, corre: true });
    expect(v.rasante()).toBe(true);
    const r = cai(v, p, vel), passos = r.acima.slice(1).map((y, i) => (y - r.acima[i]) / DT), { chegou, rente } = trechos(r.acima);
    expect(Math.min(...passos)).toBeLessThan(-7);
    expect(passos.indexOf(Math.min(...passos))).toBeGreaterThan(20);
    expect(chegou).toBeGreaterThan(1);
    expect(chegou).toBeLessThan(1.8);
    expect(rente).toBeGreaterThan(V.rasante.rente_s);
    expect(rente).toBeLessThan(V.rasante.rente_s + 0.45);
    expect(Math.min(...r.acima)).toBeGreaterThan(V.rasante.rente_m - 0.05);
    // A volta ganha altura aos poucos, e acaba na do voo comum.
    expect(Math.max(...passos)).toBeLessThan(2.4);
    expect(r.acima[r.acima.length - 1]).toBeGreaterThan(baixa - 0.05);
    expect(r.acima[r.acima.length - 1]).toBeLessThan(alta);
    expect(r.recolhida).toBeGreaterThan(0.7);
    expect(r.bateu).toBe(0);
    expect(r.maior).toBeCloseTo(vel + V.rasante.ganha_m_s, 1);
    for (let t = 0; t < 1.5; t += DT) { v.passo(DT, V, p); v.velocidade(DT, vel, 999); expect(v.voando && !v.pousando).toBe(true); expect(v.acima).toBeGreaterThan(baixa - 0.1); expect(v.acima).toBeLessThan(alta + 0.25); }
    expect(v.velocidade(DT, vel, 999)).toBe(vel);
  });
  it('do voo comum também desce rente: bate as asas no mesmo quadro, sem descer, a velocidade nasce quando elas baixam, e só então mergulha', () => {
    for (let espera = 2; espera < 7; espera += 0.35) {
      const v = new Voo(), p = pede({ falta: 999 });
      por(v, espera, p);
      const de = v.acima;
      expect(v.rasante()).toBe(true);
      v.passo(DT, V, p);
      expect(v.jeito).toBe('golpe');
      const r = cai(v, p, 3.4), { golpe_s, rente_m, rente_s } = V.rasante, { chegou, rente } = trechos(r.acima);
      expect(Math.abs(r.bateu - golpe_s)).toBeLessThan(0.04);
      expect(r.antes).toBeCloseTo(3.4, 6);
      for (const y of r.acima.slice(0, Math.floor(golpe_s / DT))) expect(Math.abs(y - de)).toBeLessThan(0.15);
      expect(chegou).toBeLessThan(1);
      expect(rente).toBeGreaterThan(rente_s);
      expect(Math.min(...r.acima)).toBeGreaterThan(rente_m - 0.05);
      expect(r.maior).toBeCloseTo(3.4 + V.rasante.ganha_m_s, 1);
      expect(r.acima[r.acima.length - 1]).toBeGreaterThan(baixa - 0.05);
    }
  });
  it.each([0, 1, 2, 3.5, 9])('o toque único cabe no trecho rente: dado quando se vê a garça embaixo, chega enquanto ela alcança o chão (subindo %s s antes)', (sobe) => {
    const v = new Voo(), p = pede({ falta: 999 }), g = new Gestos({ ...GESTOS.limiares }), onde = { x: 300, y: 300 }, toca = (t: number): void => { g.iniciar(1, onde, t); g.soltar(1, onde, t + 60); };
    por(v, 3, p);
    por(v, sobe, { ...p, corre: true });
    const T = 5000;
    toca(T - 200);
    g.iniciar(1, onde, T - 60);
    expect(g.soltar(1, onde, T).map((e) => e.gesto)).toEqual(['toque_duplo']);
    expect(v.rasante()).toBe(true);
    let rente = NaN, chegou = NaN;
    for (let t = 0; t < 4000 && Number.isNaN(chegou); t += DT * 1000) {
      v.passo(DT, V, p);
      // Ela fica ao alcance; 0,25 s depois o dedo desce.
      if (Number.isNaN(rente) && v.aoAlcance) rente = t;
      if (t >= rente + 250 && t < rente + 250 + DT * 1000) toca(T + t);
      if (g.tick(T + t).some((e) => e.gesto === 'toque')) { chegou = t; expect(v.aoAlcance, `rente aos ${rente}, toque aos ${t}`).toBe(true); }
    }
    // Ela só fica rente depois que o toque emendado no duplo já vale.
    expect(rente).toBeGreaterThan(GESTOS.limiares.toque_duplo_janela_ms);
    expect(chegou).toBeGreaterThan(rente);
  });
  it('o rasante em curso não recomeça, há uma pausa até o outro, e sem voar ou pousando não há', () => {
    const v = new Voo(), p = pede({ falta: 999 });
    expect(v.rasante()).toBe(false);
    por(v, 9, { ...p, corre: true });
    let deu = 0, ultimo = -9;
    for (let t = 0; t < 14; t += DT) {
      if (v.rasante()) { expect(t - ultimo).toBeGreaterThan(V.rasante.golpe_s + V.rasante.rente_s + V.rasante.pausa_s); ultimo = t; deu++; }
      v.passo(DT, V, p);
    }
    expect(deu).toBeGreaterThan(4);
    por(v, 2, p);
    v.passo(DT, V, pede({ falta: 3 }));
    expect(v.pousando).toBe(true);
    expect(v.rasante()).toBe(false);
  });
  it('com a corrida segurada o rasante vence, e depois ela torna a subir', () => {
    const v = new Voo(), p = pede({ falta: 999, corre: true, vel: 5.8 });
    por(v, 9, p);
    expect(v.rasante()).toBe(true);
    const r = cai(v, p, 5.8);
    expect(r.acima[r.acima.length - 1]).toBeLessThan(alta + 0.3);
    por(v, 5, p);
    expect(v.acima).toBeCloseTo(V.teto_m, 1);
  });
  it.each([3.4, 5.8])('a %s m/s a meia-volta é um arco de raio que cresce com a velocidade; nela ela plana, também correndo, se inclina para dentro e não perde a altura', (vel) => {
    const v = new Voo(), p = pede({ dirigida: true, corre: vel > 4, vel });
    por(v, 5, p);
    for (let volta = 0; volta < 6; volta++) {
      let falta = Math.PI, x = 0, z = 0, lado = 0, planou = 0, n = 0, antes = 0, deitou = 0;
      for (let t = 0; t < 2; t += DT) {
        const g = v.virar(DT, falta, vel, Infinity, false);
        expect(Math.abs(g - antes)).toBeLessThan(0.02);
        antes = g;
        falta -= g;
        v.passo(DT, V, p);
        x += Math.cos(Math.PI - falta) * vel * DT;
        z += Math.sin(Math.PI - falta) * vel * DT;
        lado = Math.max(lado, z);
        if (falta > 0.7 && falta < 2.4) { n++; if (v.jeito === 'plana') planou++; deitou = Math.max(deitou, v.inclina); }
        expect(v.acima).toBeGreaterThan(baixa - 0.15);
      }
      expect(falta).toBeCloseTo(0, 1);
      expect(lado / 2).toBeGreaterThan(vel * 0.3);
      expect(lado / 2).toBeLessThan(vel * 0.6);
      expect(planou / n).toBeGreaterThan(0.8);
      expect(deitou).toBeGreaterThan(0.35);
      expect(Math.abs(v.inclina)).toBeLessThan(0.06);
    }
  });
  it('o ponto dentro da curva a faz apertar: ela chega a ele em vez de o rodar', () => {
    for (const [px, pz] of [[0.3, 0.8], [0.6, -1], [-1, 0.6], [1.5, 1.5]]) {
      const v = new Voo();
      por(v, 2, pede({ falta: 99 }));
      let x = 0, z = 0, r = 0, perto = 9, t = 0;
      for (; t < 4 && perto > 0.25; t += DT) {
        const a = Math.atan2(pz - z, px - x) - r, falta = Math.atan2(Math.sin(a), Math.cos(a)), longe = Math.hypot(px - x, pz - z);
        perto = Math.min(perto, longe);
        r += v.virar(DT, falta, 3.4, longe, false);
        x += Math.cos(r) * 3.4 * DT;
        z += Math.sin(r) * 3.4 * DT;
      }
      expect(perto, `${px}, ${pz}`).toBeLessThan(0.25);
    }
  });
  it('quem vira outro bicho no ar desce aos poucos, no primeiro lugar em que cabe', () => {
    const v = new Voo();
    por(v, 2, pede({ falta: 50 }));
    const de = v.acima;
    v.passo(DT, undefined, pede({ falta: 50 }));
    expect(v.acima).toBeGreaterThan(de * 0.9);
    for (let t = 0; t < 4; t += DT) v.passo(DT, undefined, pede({ falta: 50 }));
    expect(v.voando).toBe(false);
  });
});

const novo = (): Corpo => { const c = new Corpo(ACOES as unknown as Defs); c.vestir('garca'); return c; };
/** Vai por `pontos`; `olha` vê cada passo. Para quando ela para, ou em `s` segundos. */
function vai(corpo: Corpo, mundo: Mundo, pontos: readonly Vec2[], olha: (antes: Vec2) => void, s = 14): void {
  const c = criarComandos(() => ({ corpo, mundo, alvos: [] }));
  c.seguir(pontos.map((p) => ({ ...p })));
  for (let t = 0; t < s; t += DT) {
    const antes = { ...corpo.pos };
    corpo.passo(DT, mundo, []);
    olha(antes);
    if (!corpo.emRota() && corpo.z === 0 && t > 1) break;
  }
}
const JANELAS: readonly (readonly [number, number, number])[] = [[118, 64, 7], [-210, 340, 21], [900, -420, 99], [420, 150, 42]];

describe('por onde ela voa', () => {
  it.each(JANELAS)('o caminho comprido ela voa, sem passar por dentro de árvore, de pedra nem do chão, e pousa no fim (janela %i, %i, semente %i)', (x, z, semente) => {
    const { mundo } = chaoEmVolta(x, z, semente), px = mundo.celulaPx, alto = V.cruza_m[0], col = colisoresDe(mundo);
    let voos = 0, porCima = 0;
    for (let k = 0; k < 24; k++) {
      const de = { x: (20 + (k % 6) * 8) * px, y: (22 + Math.floor(k / 6) * 11) * px }, rumo = k * 2.4, q = novo();
      if (mundo.bloqueio(mundo.celulaDe(de), SUPERFICIE) || mundo.falesiaEm(de) || col.perto(de, de, px).some((c) => distanciaAoEixo(de, c) < c.raio + 0.4 * px)) continue;
      q.pos = { ...de };
      let maior = 0, parada = 0, parou = 0;
      vai(q, mundo, [1, 2, 3, 4].map((i) => ({ x: de.x + Math.cos(rumo) * 3 * i * px, y: de.y + Math.sin(rumo) * 3 * i * px })), (antes) => {
        const h = q.z / px, onde = `k ${k} em ${(q.pos.x / px).toFixed(1)}, ${(q.pos.y / px).toFixed(1)}`;
        maior = Math.max(maior, h);
        parada = q.voando() && Math.hypot(q.pos.x - antes.x, q.pos.y - antes.y) < 0.3 * DT * px ? parada + DT : 0;
        parou = Math.max(parou, parada);
        expect(q.noAr() && q.voando(), onde).toBe(false);
        if (h < alto * 0.99) return;
        for (const c of col.perto(q.pos, q.pos, px)) {
          if (distanciaAoEixo(q.pos, c) >= c.raio) continue;
          expect(h, onde).toBeGreaterThan((c.tipo === 'arvore' ? c.copa! : c.altura) - 0.3);
          porCima++;
        }
      });
      if (maior < alto * 0.99) continue;
      voos++;
      // Do fim do caminho ela nunca fica no ar, nem para nele.
      expect(q.z, `k ${k}`).toBe(0);
      expect(parou, `k ${k}`).toBeLessThan(1.5);
      expect(mundo.falesiaEm(q.pos)).toBe(false);
      expect(col.perto(q.pos, q.pos, px).some((c) => c.altura > 0.15 && distanciaAoEixo(q.pos, c) < c.raio)).toBe(false);
    }
    expect(voos).toBeGreaterThan(5);
  });
});

describe('na montanha', () => {
  it.each([7, 21, 42, 99])('o paredão a barra para cima, e para baixo nada a barra; barrada, ela pousa; e em ladeira nenhuma os pés entram no chão (semente %i)', (semente) => {
    const mt = primeiraMontanha(semente), mundo = chaoDoLugar(semente % 2 ? mt.x - 200 : mt.x + 60, semente % 2 ? mt.z + 120 : mt.z - 260, 48, semente), px = mundo.celulaPx;
    let voos = 0, beiras = 0, presos = 0;
    for (let k = 0; k < 60; k++) {
      const de = { x: (14 + (k % 10) * 2.2) * px, y: (14 + Math.floor(k / 10) * 4) * px }, rumo = k * 2.4, q = novo(), h = new AlturaDoCorpo();
      if (mundo.bloqueio(mundo.celulaDe(de), SUPERFICIE) || mundo.falesiaEm(de)) continue;
      q.pos = { ...de };
      let voou = false, noAr = false, parada = 0, pior = 0;
      vai(q, mundo, [1, 2, 3, 4].map((i) => ({ x: de.x + Math.cos(rumo) * 2.5 * i * px, y: de.y + Math.sin(rumo) * 2.5 * i * px })), (antes) => {
        const y = mundo.alturaEm(q.pos), onde = `k ${k} em ${(q.pos.x / px).toFixed(1)}, ${(q.pos.y / px).toFixed(1)}`;
        if (noAr && !q.voando()) expect(mundo.falesiaEm(q.pos), onde).toBe(false);
        noAr = q.voando();
        voou ||= noAr;
        if (q.voando() && mundo.falesiaEm(q.pos)) beiras++;
        const voa = q.altitude(1);
        expect(h.quadro(DT, voa !== null ? 'voo' : 'chao', voa !== null ? voa - q.z / px : y, q.pos.x / px, q.pos.y / px, q.z / px) + q.z / px - y, onde).toBeGreaterThan(-0.02);
        parada = q.voando() && q['_daPouso'](mundo, q.pos) && Math.hypot(q.pos.x - antes.x, q.pos.y - antes.y) < 0.002 * px ? parada + DT : 0;
        pior = Math.max(pior, parada);
      });
      expect(q.z, `k ${k}`).toBe(0);
      if (voou) voos++;
      if (pior > 1.6) presos++;
    }
    expect(voos).toBeGreaterThan(8);
    expect(beiras).toBeGreaterThan(20);
    expect(presos).toBe(0);
  });
});

describe('onde não há como pousar, e o que a tira do ar', () => {
  /** Um campo livre da janela, plano e sem nada em volta. */
  const campo = (): { mundo: Mundo; de: Vec2; px: number } => {
    const { mundo } = chaoEmVolta(420, 150, 42), px = mundo.celulaPx;
    for (let y = 20; y < 60; y++) for (let x = 15; x < 50; x++) {
      const em = (i: number): Vec2 => ({ x: (x + i) * px, y: y * px });
      if (Array.from({ length: 13 }, (_, i) => em(i)).every((p) => !mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) && !mundo.falesiaEm(p) && !colisoresDe(mundo).perto(p, p, 1.5 * px).some((c) => distanciaAoEixo(p, c) < c.raio + px))) return { mundo, de: em(0), px };
    }
    throw new Error('sem campo na janela');
  };
  const adiante = (de: Vec2, px: number, m: number): Vec2[] => [0.4, 0.7, 1].map((k) => ({ x: de.x + m * k * px, y: de.y }));

  it('sobre a água funda ela pousa e boia, e dela torna a voar', () => {
    const { mundo, de, px } = campo(), q = novo();
    mundo.agua = { lamina: (p) => (p.x > de.x + 5 * px && p.x < de.x + 12 * px ? mundo.alturaEm(p) + 1.5 : null), profNado: () => 0.4 } as Mundo['agua'];
    q.pos = { ...de };
    vai(q, mundo, adiante(de, px, 8), () => {}, 8);
    expect(mundo.sustentadoEm(q.pos)).toBe(true);
    expect(q.z).toBe(0);
    let voou = false;
    vai(q, mundo, [1, 2, 3].map((k) => ({ x: q.pos.x - 2.5 * k * px, y: q.pos.y })), () => { voou ||= q.voando(); }, 8);
    expect(voou).toBe(true);
    expect(mundo.sustentadoEm(q.pos)).toBe(false);
    expect(q.z).toBe(0);
  });

  it('o caminho curto e o vento forte a deixam no chão; no ar ela não bate, e os dois toques são a investida', () => {
    const { mundo, de, px } = campo(), alto = (m: number, vento: number): number => {
      const q = novo();
      q.terreno = { fatorVelocidade: () => 1, vento: () => vento } as Corpo['terreno'];
      q.pos = { ...de };
      let maior = 0;
      vai(q, mundo, adiante(de, px, m), () => { maior = Math.max(maior, q.z / px); });
      expect(Math.hypot(q.pos.x - de.x, q.pos.y - de.y) / px).toBeGreaterThan(m - 1);
      return maior;
    };
    expect(alto(V.curto_m * 0.9, 0)).toBe(0);
    expect(alto(11, V.vento[1] + 0.1)).toBe(0);
    expect(alto(11, 0)).toBeGreaterThan(V.cruza_m[0]);
    const q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
    q.pos = { ...de };
    const h: number[] = [];
    for (let t = 0; t < 7; t += DT) {
      c.dirigir({ x: Math.cos(t * 0.8), y: Math.sin(t * 0.8) }, 'livre');
      if (Math.abs(t - 3.5) < DT / 2) { expect(q.comandar({ acao: 'ataque' }, mundo)).toContain('recusado: voando'); expect(q.comandar({ acao: 'pular' }, mundo)).toBe('ok: rasante'); }
      q.passo(DT, mundo, []);
      if (t > 3.5) h.push(q['_vel'] / px);
    }
    const topo = Math.max(...h);
    expect(topo).toBeGreaterThan(h[0] + V.rasante.ganha_m_s * 0.8);
    expect(h[h.length - 1]).toBeLessThan(topo - V.rasante.ganha_m_s * 0.8);
  });

  it('na direção ela anda um tanto e voa, também devagar; solta, segue em frente e pousa sozinha, mais longe se vem correndo', () => {
    const { mundo, de, px } = campo(), longe: number[] = [];
    for (const [quanto, corre] of [[0.4, false], [1, false], [1, true]] as const) {
      const q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
      q.pos = { ...de };
      let a = 0, t = 0, pousou: Vec2 | null = null;
      for (; t < 14 && !q.voando(); t += DT) { c.dirigir({ x: quanto, y: 0 }, 'livre'); if (corre) q.comandar({ acao: 'segurar' }, mundo); q.passo(DT, mundo, []); }
      expect((q.pos.x - de.x) / px).toBeGreaterThan(V.curto_direto_m * 0.9);
      for (let k = 0; k < 0.8; k += DT) { c.dirigir({ x: quanto, y: 0 }, 'livre'); q.passo(DT, mundo, []); }
      expect(q['_vel'] / px).toBeGreaterThan(2.4);
      const solta = { ...q.pos };
      c.dirigir({ x: 0, y: 0 }, 'livre');
      for (; a < 6; a += DT) {
        q.passo(DT, mundo, []);
        if (q.voando()) expect(q['_vel'] / px).toBeGreaterThan(1);
        else pousou ??= { ...q.pos };
      }
      expect(q.voando() || q.emDeslocamento()).toBe(false);
      longe.push(Math.hypot(pousou!.x - solta.x, pousou!.y - solta.y) / px);
    }
    expect(longe[1]).toBeGreaterThan(2);
    expect(longe[2]).toBeGreaterThan(longe[1] * 1.3);
  });

  it('atirando no ar ela não para, e chega ao fim do caminho', () => {
    const { mundo, de, px } = campo(), q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
    q.pos = { ...de };
    c.seguir(adiante(de, px, 12));
    let pediu = false, saiu = false;
    for (let t = 0; t < 9; t += DT) {
      if (!pediu && q.voando() && q.z > px) { pediu = true; expect(c.atirar({ x: q.pos.x, y: q.pos.y + 4 * px })).toContain('ok'); }
      q.passo(DT, mundo, []);
      saiu ||= q.drenarEventos().includes('tiro:disparo');
      if (q.voando()) expect(q['_vel'] / px).toBeGreaterThan(1);
    }
    expect([pediu, saiu]).toEqual([true, true]);
    expect(Math.hypot(q.pos.x - de.x - 12 * px, q.pos.y - de.y) / px).toBeLessThan(1);
  });

  it('soltar o joystick logo depois de atirar no ar não perde o tiro', () => {
    const { mundo, de, px } = campo();
    for (const depois of [0.05, 0.2, 0.6, 0.1]) {
      const q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
      q.pos = { ...de };
      let saiu = false;
      for (let t = 0; t < 5; t += DT) {
        // O último solta e torna a empurrar.
        c.dirigir({ x: t < 2.8 + depois || (depois === 0.1 && t > 3) ? 1 : 0, y: 0 }, 'livre');
        if (Math.abs(t - 2.8) < DT / 2) expect(c.atirar({ x: q.pos.x + 9 * px, y: q.pos.y })).toContain('ok');
        q.passo(DT, mundo, []);
        saiu ||= q.drenarEventos().includes('tiro:disparo');
      }
      expect(saiu, `${depois} s`).toBe(true);
    }
  });

  it('parado o dedo depois de uma volta fechada, ela pousa junto do fim, sem desistir do pouso', () => {
    const { mundo, de, px } = campo();
    for (const volta of [2.2, 2.6, 3]) {
      const q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
      q.pos = { ...de };
      const pts = [{ ...de }];
      let feito = 0, pousava = false, voou = false;
      for (let t = 0; t < 14; t += DT) {
        if (feito < 11) {
          const n = 6 * DT, a = feito > 9.5 ? volta : 0, u = pts[pts.length - 1];
          feito += n;
          pts.push({ x: u.x + Math.cos(a) * n * px, y: u.y + Math.sin(a) * n * px });
        }
        c.tracar(pts, pts.length === 2);
        q.dedoNoTraco = true;
        q.passo(DT, mundo, []);
        voou ||= q.voando();
        if (feito >= 11 && pousava && q.voando()) expect(q['_voo'].pousando, `volta de ${volta}, ${t.toFixed(2)} s`).toBe(true);
        pousava = q.voando() && q['_voo'].pousando;
      }
      const fim = pts[pts.length - 1];
      expect([voou, q.voando()]).toEqual([true, false]);
      expect(Math.hypot(q.pos.x - fim.x, q.pos.y - fim.y) / px, `volta de ${volta}`).toBeLessThan(0.8);
    }
  });

  it('o dedo que desenha à frente, mais devagar que ela, não a faz começar o pouso', () => {
    for (const dedo of [2, 2.5, 3, 3.4]) {
      const v = new Voo();
      por(v, 2, pede({ falta: 20 }));
      let falta = 3, traco = 3;
      for (let t = 0; t < 8; t += DT) {
        const vel = v.velocidade(DT, 3.44, falta);
        falta += (dedo - vel) * DT;
        v.passo(DT, V, pede({ falta, traco: traco += dedo * DT, vel }));
        expect(v.pousando, `dedo a ${dedo} m/s, ${t.toFixed(2)} s`).toBe(false);
      }
      for (let t = 0; t < 1 && !v.pousando; t += DT) v.passo(DT, V, pede({ falta: falta -= 3.44 * DT, traco }));
      expect(v.pousando).toBe(true);
    }
  });

  it('o caminho que o dedo desenha de novo no ar a mantém voando, atrás dele; parado o dedo, ela pousa', () => {
    const { mundo, de, px } = campo();
    for (const dedo of [3, 6]) {
      const q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
      q.pos = { ...de };
      for (let t = 0; t < 3; t += DT) { c.dirigir({ x: 1, y: 0 }, 'livre'); q.passo(DT, mundo, []); }
      expect(q.voando()).toBe(true);
      c.dirigir({ x: 0, y: 0 }, 'livre');
      const pts = [{ ...q.pos }], anda = (ate: number): void => { pts.push({ x: pts[0].x - ate * px, y: pts[0].y }); c.tracar(pts, pts.length === 2); q.dedoNoTraco = true; };
      let t = 0;
      for (; t * dedo < 7; t += DT) { anda(dedo * t + 0.1); q.passo(DT, mundo, []); expect(q.z / px, `dedo a ${dedo} m/s, ${t} s`).toBeGreaterThan(V.cruza_m[0] * 0.8); }
      for (let p = 0; p < 7; p += DT) q.passo(DT, mundo, []);
      expect(q.voando()).toBe(false);
    }
  });

  it('todo agachar acaba em voo, também no caminho pouco mais longo que o que ela anda', () => {
    const { mundo, de, px } = campo();
    for (let m = V.curto_m - 0.4; m < V.curto_m + 2; m += 0.1) {
      const q = novo();
      q.pos = { ...de };
      let agachou = false, voou = false;
      vai(q, mundo, adiante(de, px, m), () => { agachou ||= q.impulso() > 0.05; voou ||= q.voando(); }, 6);
      expect(agachou, `${m} m`).toBe(voou);
    }
  });

  it('quem voa pelo joystick não guarda o caminho de antes, e volta ao chão na velocidade em que vem', () => {
    const { mundo } = chaoEmVolta(118, 64, 7), px = mundo.celulaPx, q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
    q.pos = { x: 40 * px, y: 40 * px };
    let vento = 0, pousos = 0;
    q.terreno = { fatorVelocidade: () => 1, vento: () => vento } as Corpo['terreno'];
    for (let t = 0, voou = 0; t < 14; t += DT) {
      // No chão a passo largo; no ar, devagar, até o vento a pousar.
      const k = q.voando() ? 0.3 : 1, a = t * 0.6, antes = q['_vel'], voava = q.voando();
      if (voava && voou > 0.5 && voou < 0.5 + 2 * DT) q['_trilho']!.preso = true;
      vento = voou > 1.5 ? 99 : 0;
      c.dirigir({ x: Math.cos(a) * k, y: Math.sin(a) * k }, 'livre');
      q.passo(DT, mundo, []);
      if (voava && q.voando()) { expect(q.rota.length).toBe(0); expect(q.emTravessia()).toBe(false); }
      if (voava && !q.voando()) pousos++;
      if (!voava && voou > 0) { expect(Math.abs(q['_vel'] - antes) / px, `t ${t}`).toBeLessThan(0.6); voou = 0; }
      if (q.voando()) voou += DT;
    }
    expect(pousos).toBeGreaterThan(0);
  });

  it('pousando, a velocidade de um empurrão não vira a dela', () => {
    const v = new Voo();
    v.velocidade(DT, 3.4, null);
    por(v, V.curto_direto_m / 3.4 + 2, pede({ dirigida: true }));
    expect(v.voando).toBe(true);
    for (let t = 0; t < 4 && v.voando; t += DT) {
      v.passo(DT, V, pede({ dirigida: false, vel: 90 }));
      if (v.voando) expect(v.velocidade(DT, 3.4, null)).toBeLessThan(5);
    }
    expect(v.voando).toBe(false);
  });

  it('o resto de um bote ou de um empurrão não vira velocidade do voo', () => {
    const v = new Voo();
    v.velocidade(DT, 3.4, null);
    por(v, V.curto_direto_m / 3.4 + 0.2, pede({ dirigida: true }));
    v.parar();
    for (let t = 0; t < 3 && !v.voando; t += DT) v.passo(DT, V, pede({ dirigida: true, vel: 90 }));
    expect(v.voando).toBe(true);
    expect(v.velocidade(DT, 3.4, null)).toBeLessThan(5);
  });

  it.each(['trote', 'livre'] as const)('com a direção firme contra uma árvore ela desvia, voando, e segue no rumo pedido, sem parar no ar (%s)', (marcha) => {
    const { mundo } = chaoEmVolta(118, 64, 7), px = mundo.celulaPx;
    let desvios = 0;
    for (let k = 0; k < 40; k++) {
      const q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] })), de = { x: (20 + (k % 10) * 4) * px, y: (20 + Math.floor(k / 10) * 9) * px };
      if (mundo.bloqueio(mundo.celulaDe(de), SUPERFICIE) || mundo.falesiaEm(de) || colisoresDe(mundo).perto(de, de, px).some((o) => distanciaAoEixo(de, o) < o.raio + 0.4 * px)) continue;
      q.pos = { ...de };
      for (let t = 0, parada = 0; t < 6; t += DT) {
        c.dirigir({ x: Math.cos(k * 2.4), y: Math.sin(k * 2.4) }, marcha);
        q.passo(DT, mundo, []);
        if (q.pos.x < 9 * px || q.pos.y < 9 * px || q.pos.x > (mundo.largura - 9) * px || q.pos.y > (mundo.largura - 9) * px) break;
        parada = q.voando() && q['_vel'] / px < 0.3 ? parada + DT : 0;
        expect(parada, `k ${k}`).toBeLessThan(0.3);
        if (q['_desvia'] && q.voando()) desvios++;
      }
    }
    expect(desvios).toBeGreaterThan(60);
  });

  it('o vento forte e a troca de animal em cima de uma pedra a levam ao chão ao lado, nunca dentro dela', () => {
    const { mundo, px } = chaoEmVolta(118, 64, 7).mundo && { mundo: chaoEmVolta(118, 64, 7).mundo, px: 32 }, pedras = colisoresDe(mundo).perto({ x: 40 * px, y: 40 * px }, { x: 40 * px, y: 40 * px }, 30 * px).filter((c) => c.tipo !== 'arvore' && c.altura > 0.4 && c.altura < 1.05);
    expect(pedras.length).toBeGreaterThan(3);
    let provas = 0;
    for (const p of pedras.slice(0, 12)) for (const oque of ['vento', 'lobo'] as const) {
      const q = novo();
      let vento = 0;
      q.terreno = { fatorVelocidade: () => 1, vento: () => vento } as Corpo['terreno'];
      q.pos = { x: (p.a.x + p.b.x) / 2, y: (p.a.y + p.b.y) / 2 };
      q.olhar = { x: 1, y: 0 };
      por(q['_voo'], 1.5, pede({ falta: 50 }));
      if (oque === 'vento') vento = 9; else q.vestir('lobo');
      for (let t = 0; t < 8 && (q.voando() || t < 0.1); t += DT) q.passo(DT, mundo, []);
      expect(q.voando(), oque).toBe(false);
      expect(q['_daPouso'](mundo, q.pos), oque).toBe(true);
      provas++;
    }
    expect(provas).toBeGreaterThan(6);
  });
});
