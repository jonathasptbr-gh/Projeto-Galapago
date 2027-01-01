/** A garça: a forma, quando ela voa, e por onde. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import DADOS from '../../dados/corpos.json';
import ACOES from '../../dados/acoes.json';
import { CENTRO_DO_CORPO, RAIO_DO_CORPO } from '../src/agua_reflexo_corpo';
import type { Movimento } from '../src/corpos/ator';
import { AtorDeForma } from '../src/corpos/ator_forma';
import { GARCA } from '../src/corpos/garca';
import { criarComandos } from '../src/sim/comandos';
import { colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { SUPERFICIE, type Mundo } from '../src/sim/mundo';
import type { PataNoChao } from '../src/sim/pegadas';
import type { Vec2 } from '../src/sim/vec';
import { querVoar, Voo, type PedidoDeVoo } from '../src/sim/voo';
import { AlturaDoCorpo } from '../src/sim/altura_corpo';
import { chaoEmVolta } from './apoio/janela_do_jogo';
import { chaoDoLugar } from './apoio/subida_barranco';

const V = DADOS.garca.medidas.voo, DT = 1 / 60;
const pede = (p: Partial<PedidoDeVoo> = {}): PedidoDeVoo => ({ falta: null, cresce: false, depressa: false, vel: 3.4, vento: 0, livre: true, ...p });
const por = (v: Voo, s: number, p: PedidoDeVoo, pousa = (): boolean => true): void => { for (let t = 0; t < s; t += DT) v.passo(DT, V, p, pousa); };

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
    corpo: { fazendo: () => (q.come ? { oque: 'comer', ...q.come, noAlto: false } : null), correndo: () => !!q.corre, trotando: () => !!q.trote || !!q.corre, velocidade: 110 } as never,
  });
}
const voando = (quanto = 1, sobe = true): Partial<Movimento> => ({ voo: { quanto, sobe }, ar: quanto * V.altura_m });
/** Tudo o que ela faz, um quadro por vez. */
function tudo(a: AtorDeForma, olha: (oque: string) => void): void {
  const faz = (oque: string, s: number, q: (u: number) => Partial<Movimento> & Pede): void => { const n = Math.round(s / DT); for (let i = 0; i < n; i++) { quadro(a, q((i + 1) / n)); olha(oque); } };
  faz('parada', 1, () => ({}));
  faz('andar', 2, () => ({ andou: DT }));
  faz('decolar', V.sobe_s, (u) => ({ andou: 3.4 * DT, ...voando(u) }));
  faz('voar', 2, () => ({ andou: 3.4 * DT, ...voando() }));
  faz('rasar', 1, () => ({ andou: 5.8 * DT, corre: true, ...voando() }));
  faz('pairar', 1, () => voando());
  faz('pousar', V.desce_s, (u) => ({ andou: DT, ...voando(1 - u, false) }));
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

  it('de um quadro ao outro nada salta, também ao decolar, pairar, pousar e comer', () => {
    const a = nova();
    let antes = pele(a), de = a.root.position.clone(), pior = 0, onde = '';
    tudo(a, (oque) => {
      const agora = pele(a), dela = a.root.position.clone().sub(de), salto = Math.max(...agora.map((p, i) => p.distanceTo(antes[i].add(dela))));
      if (salto > pior) { pior = salto; onde = oque; }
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

  it('o reflexo na água a contém de asa aberta e fechada', () => {
    const a = nova(), centro = new THREE.Vector3(), c = a.comprimento();
    tudo(a, (oque) => {
      a.meio.getWorldPosition(centro).y += CENTRO_DO_CORPO * c;
      expect(Math.max(...pele(a).map((v) => v.distanceTo(centro))), oque).toBeLessThan(RAIO_DO_CORPO * c);
    });
  });
});

describe('o voo baixo', () => {
  it('o traço curto se anda, o comprido se voa; no ar, o voo segue até quase o fim dele', () => {
    expect(querVoar(V, pede({ falta: V.curto_m * 0.9 }), false)).toBe(false);
    expect(querVoar(V, pede({ falta: V.curto_m * 1.1 }), false)).toBe(true);
    expect(querVoar(V, pede({ falta: 3.4 * V.desce_s * 1.1 }), true)).toBe(true);
    expect(querVoar(V, pede({ falta: 3.4 * V.desce_s * 0.9 }), true)).toBe(false);
    expect(querVoar(V, pede({ falta: 0.1, cresce: true }), true)).toBe(true);
  });
  it('levada pela direção, devagar ela anda e depressa voa', () => {
    expect(querVoar(V, pede(), false)).toBe(false);
    expect(querVoar(V, pede({ depressa: true }), false)).toBe(true);
  });
  it('o vento forte não a deixa decolar e põe no chão a que voa; no meio-termo ela não sobe e desce sem parar', () => {
    const longo = pede({ falta: 20 }), [levanta, aguenta] = V.vento;
    expect(aguenta).toBeGreaterThan(levanta);
    expect(querVoar(V, { ...longo, vento: (levanta + aguenta) / 2 }, false)).toBe(false);
    expect(querVoar(V, { ...longo, vento: (levanta + aguenta) / 2 }, true)).toBe(true);
    const v = new Voo();
    por(v, 1, longo);
    por(v, 1, { ...longo, vento: aguenta + 0.1 }, () => false);
    expect(v.voando).toBe(false);
  });
  it('sobe e desce sem salto; sem chão para pousar, paira na altura do voo, e pousa assim que houver', () => {
    const v = new Voo();
    let antes = 0;
    for (const [s, p, pousa] of [[1, pede({ falta: 20 }), true], [2, pede(), false], [1, pede(), true]] as const) {
      for (let t = 0; t < s; t += DT) { v.passo(DT, V, p, () => pousa); expect(Math.abs(v.acima - antes)).toBeLessThan(0.1); antes = v.acima; }
      if (!pousa) expect(v.acima).toBeCloseTo(V.altura_m, 5);
    }
    expect(v.voando).toBe(false);
  });
  it('barrada no ar, ela pousa e não torna a subir até andar ou ganhar caminho novo', () => {
    const v = new Voo(), caminho = pede({ falta: 10 });
    por(v, 1, caminho);
    por(v, 2, { ...caminho, vel: 0 });
    expect(v.voando).toBe(false);
    por(v, 2, { ...caminho, vel: 0 });
    expect(v.voando).toBe(false);
    por(v, 0.2, pede({ falta: 8 }));
    expect(v.voando).toBe(true);
  });
  it('quem vira outro bicho no ar desce aos poucos', () => {
    const v = new Voo();
    por(v, 1, pede({ falta: 20 }));
    v.passo(DT, undefined, pede(), () => false);
    expect(v.acima).toBeGreaterThan(V.altura_m * 0.9);
    for (let t = 0; t < 1; t += DT) v.passo(DT, undefined, pede(), () => false);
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
  it.each(JANELAS)('o caminho comprido ela voa, sem passar por dentro de árvore, do que é mais alto que o voo nem de paredão, e pousa no fim (janela %i, %i, semente %i)', (x, z, semente) => {
    const { mundo } = chaoEmVolta(x, z, semente), px = mundo.celulaPx, alto = V.altura_m, col = colisoresDe(mundo);
    let voos = 0, porCima = 0, pousos = 0;
    for (let k = 0; k < 24; k++) {
      const de = { x: (20 + (k % 6) * 8) * px, y: (22 + Math.floor(k / 6) * 11) * px }, rumo = k * 2.4, q = novo();
      if (mundo.bloqueio(mundo.celulaDe(de), SUPERFICIE) || mundo.falesiaEm(de) || col.perto(de, de, px).some((c) => distanciaAoEixo(de, c) < c.raio + 0.4 * px)) continue;
      q.pos = { ...de };
      let maior = 0;
      vai(q, mundo, [1, 2, 3, 4].map((i) => ({ x: de.x + Math.cos(rumo) * 3 * i * px, y: de.y + Math.sin(rumo) * 3 * i * px })), (antes) => {
        const h = q.z / px, onde = `k ${k} em ${(q.pos.x / px).toFixed(1)}, ${(q.pos.y / px).toFixed(1)}`;
        maior = Math.max(maior, h);
        expect(q.noAr() && q.voando(), onde).toBe(false);
        if (h < alto * 0.99) return;
        for (const c of col.perto(q.pos, q.pos, px)) {
          if (distanciaAoEixo(q.pos, c) >= c.raio) continue;
          expect(c.tipo, onde).not.toBe('arvore');
          expect(c.altura, onde).toBeLessThanOrEqual(alto);
          porCima++;
        }
        expect(Math.abs(mundo.alturaEm(q.pos) - mundo.alturaEm(antes)), onde).toBeLessThan(alto);
      });
      if (maior < alto * 0.99) continue;
      voos++;
      if (q.z === 0) { pousos++; expect(mundo.falesiaEm(q.pos)).toBe(false); expect(col.perto(q.pos, q.pos, px).some((c) => c.altura > 0.15 && distanciaAoEixo(q.pos, c) < c.raio)).toBe(false); }
      else expect(mundo.sustentadoEm(q.pos) || mundo.falesiaEm(q.pos) || col.perto(q.pos, q.pos, 2 * px).length > 0).toBe(true);
    }
    expect(voos).toBeGreaterThan(5);
    expect(pousos).toBeGreaterThan(voos / 2);
  });
});

describe('na montanha', () => {
  it.each([7, 21, 42, 99])('o paredão a barra para cima e para baixo; barrada, ela pousa; e em ladeira nenhuma os pés entram no chão (semente %i)', (semente) => {
    const mt = primeiraMontanha(semente), mundo = chaoDoLugar(semente % 2 ? mt.x - 200 : mt.x + 60, semente % 2 ? mt.z + 120 : mt.z - 260, 48, semente), px = mundo.celulaPx, alto = V.altura_m;
    let voos = 0, beiras = 0, presos = 0;
    for (let k = 0; k < 60; k++) {
      const de = { x: (14 + (k % 10) * 2.2) * px, y: (14 + Math.floor(k / 10) * 4) * px }, rumo = k * 2.4, q = novo(), h = new AlturaDoCorpo();
      if (mundo.bloqueio(mundo.celulaDe(de), SUPERFICIE) || mundo.falesiaEm(de)) continue;
      q.pos = { ...de };
      let entrou: number | null = null, voou = false, noAr = false, parada = 0, pior = 0;
      vai(q, mundo, [1, 2, 3, 4].map((i) => ({ x: de.x + Math.cos(rumo) * 2.5 * i * px, y: de.y + Math.sin(rumo) * 2.5 * i * px })), (antes) => {
        const y = mundo.alturaEm(q.pos), onde = `k ${k} em ${(q.pos.x / px).toFixed(1)}, ${(q.pos.y / px).toFixed(1)}`;
        if (noAr && !q.voando()) expect(mundo.falesiaEm(q.pos), onde).toBe(false);
        noAr = q.voando();
        voou ||= noAr;
        entrou = q.voando() && mundo.falesiaEm(q.pos) ? entrou ?? mundo.alturaEm(antes) : null;
        if (entrou !== null) { beiras++; expect(Math.abs(y - entrou), onde).toBeLessThan(alto + 0.2); }
        expect(h.quadro(DT, q.voando() ? 'voo' : 'chao', y, q.pos.x / px, q.pos.y / px, q.z / px) + q.z / px - y, onde).toBeGreaterThan(-0.02);
        parada = q.voando() && q['_daPouso'](mundo) && Math.hypot(q.pos.x - antes.x, q.pos.y - antes.y) < 0.002 * px ? parada + DT : 0;
        pior = Math.max(pior, parada);
      }, 8);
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

  it('sobre a água funda ela paira no fim do caminho, e pousa quando sai dela; por cima da água ela não nada', () => {
    const { mundo, de, px } = campo(), q = novo();
    mundo.agua = { lamina: (p) => (p.x > de.x + 5 * px && p.x < de.x + 9 * px ? mundo.alturaEm(p) + 1.5 : null), profNado: () => 0.4 } as Mundo['agua'];
    q.pos = { ...de };
    vai(q, mundo, adiante(de, px, 7), () => {}, 8);
    expect(mundo.sustentadoEm(q.pos)).toBe(true);
    expect(q.z / px).toBeCloseTo(V.altura_m, 2);
    vai(q, mundo, adiante(q.pos, px, 4), () => {}, 8);
    expect(mundo.sustentadoEm(q.pos)).toBe(false);
    expect(q.z).toBe(0);
  });

  it('o caminho curto, o vento forte e a tontura a deixam no chão; no ar, ela não pula nem bate', () => {
    const { mundo, de, px } = campo(), alto = (m: number, vento: number): number => {
      const q = novo();
      q.terreno = { fatorVelocidade: () => 1, vento: () => vento } as Corpo['terreno'];
      q.pos = { ...de };
      let maior = 0;
      vai(q, mundo, adiante(de, px, m), () => { maior = Math.max(maior, q.z / px); });
      expect(Math.hypot(q.pos.x - de.x, q.pos.y - de.y) / px).toBeGreaterThan(m - 1);
      return maior;
    };
    expect(alto(V.curto_m * 0.8, 0)).toBe(0);
    expect(alto(9, V.vento[1] + 0.1)).toBe(0);
    expect(alto(9, 0)).toBeCloseTo(V.altura_m, 2);
    const q = novo();
    q.pos = { ...de };
    let provou = false;
    vai(q, mundo, adiante(de, px, 9), () => {
      if (provou || q.z / px < V.altura_m * 0.99) return;
      provou = true;
      for (const acao of ['pular', 'ataque']) expect(q.comandar({ acao }, mundo), acao).toContain('recusado: voando');
    });
    expect(provou).toBe(true);
  });

  it('devagar na direção ela anda; depressa, voa', () => {
    const { mundo, de, px } = campo();
    for (const [marcha, voa] of [['livre', false], ['trote', true]] as const) {
      const q = novo(), c = criarComandos(() => ({ corpo: q, mundo, alvos: [] }));
      q.pos = { ...de };
      for (let t = 0; t < 1.2; t += DT) { c.dirigir({ x: marcha === 'livre' ? 0.3 : 1, y: 0 }, marcha); q.passo(DT, mundo, []); }
      expect(q.voando(), marcha).toBe(voa);
      expect(q.pos.x).toBeGreaterThan(de.x + 0.3 * px);
    }
  });
});
