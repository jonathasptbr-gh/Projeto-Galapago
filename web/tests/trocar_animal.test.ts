/** Trocar de animal no lugar em que ela está: o corpo maior nunca surge preso, e a troca não a tira do que faz andando. */
import { describe, expect, it } from 'vitest';
import { ANIMAIS, medidasDe } from '../src/sim/animal';
import { colisoresDe } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { criarComandos } from '../src/sim/comandos';
import { SUPERFICIE, type Mundo } from '../src/sim/mundo';
import acoesJson from '../../dados/acoes.json';
import { chaoEmVolta } from './apoio/janela_do_jogo';
import { Mesa } from './apoio/mesa';

const DT = 1 / 60;
const novo = (): Corpo => new Corpo(acoesJson as unknown as Defs);
const comandosDe = (corpo: Corpo, mundo: Mundo) => criarComandos(() => ({ corpo, mundo, alvos: [] }));
/** Quanto (m) ela anda em `s` segundos no rumo. */
function anda(corpo: Corpo, mundo: Mundo, rumo: number, s: number): number {
  const c = comandosDe(corpo, mundo), de = { ...corpo.pos };
  for (let t = 0; t < s; t += DT) { c.dirigir({ x: Math.cos(rumo), y: Math.sin(rumo) }, 'livre'); corpo.passo(DT, mundo, []); }
  return Math.hypot(corpo.pos.x - de.x, corpo.pos.y - de.y) / mundo.celulaPx;
}

describe('trocar de animal', () => {
  it.each([[118, 64, 7], [-210, 340, 21], [900, -420, 99]])('a bola encostada em tronco e pedra vira lobo ou bisão, e ele sai dali (janela %i, %i, semente %i)', (x, z, semente) => {
    const { mundo } = chaoEmVolta(x, z, semente), col = colisoresDe(mundo), px = mundo.celulaPx;
    const meio = { x: 40 * px, y: 40 * px };
    const perto = col.perto(meio, meio, 34 * px).filter((c) => c.altura > medidasDe('bola').contato!.passaPorCima!).slice(0, 20);
    expect(perto.length).toBeGreaterThan(10);
    let provas = 0;
    for (const c of perto) for (const a of [0.4, 2.5, 4.6]) {
      const bola = novo();
      bola.vestir('bola');
      // De fora para dentro, até onde a bola encosta nele.
      bola.pos = { x: c.a.x + Math.cos(a) * (c.raio + 2 * px), y: c.a.y + Math.sin(a) * (c.raio + 2 * px) };
      if (mundo.bloqueio({ x: Math.floor(bola.pos.x / px), y: Math.floor(bola.pos.y / px) }, SUPERFICIE)) continue;
      anda(bola, mundo, a + Math.PI, 1.5);
      const sai = (animal: 'bola' | 'lobo' | 'bisao'): number => Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        const q = novo();
        q.vestir('bola');
        q.pos = { ...bola.pos };
        q.vestir(animal);
        return anda(q, mundo, (k * Math.PI) / 4, 1);
      }));
      if (sai('bola') < 1) continue;
      provas++;
      for (const animal of ['lobo', 'bisao'] as const) expect(sai(animal), `${animal} em ${bola.pos.x / px}, ${bola.pos.y / px}`).toBeGreaterThan(1);
    }
    expect(provas).toBeGreaterThan(10);
  });

  it('correndo no joystick ou no caminho, ela segue no mesmo rumo e no mesmo embalo', () => {
    const { mundo } = chaoEmVolta(118, 64, 7), corpo = novo(), px = mundo.celulaPx;
    corpo.pos = { x: 40 * px, y: 40 * px };
    anda(corpo, mundo, 0, 1);
    for (const animal of [...ANIMAIS, ...ANIMAIS]) {
      const de = { ...corpo.pos }, vel = corpo._vel;
      corpo.vestir(animal);
      expect(corpo.pos).toEqual(de);
      expect(corpo._vel).toBe(vel);
      expect(corpo.porte).toBe(medidasDe(animal).porte);
      expect(anda(corpo, mundo, 0, 0.5)).toBeGreaterThan(0.5);
    }
  });

  it('sem correr, a bola e o bisão andam mais devagar que o lobo, no joystick, nas teclas e no caminho; correndo, igual', () => {
    const V = acoesJson.mover.velocidade, CORRE = V * acoesJson.sprint.fator;
    const cheia = (animal: 'bola' | 'lobo' | 'bisao', como: 'livre' | 'trote' | 'caminho', corre: boolean): number => {
      const m = new Mesa(), rumo = { x: 1, y: 0 };
      m.corpo.vestir(animal);
      let pior = 0;
      if (como === 'caminho') m.comandos.seguir([{ ...m.corpo.pos }, { x: 1900, y: 640 }]);
      for (let i = 0; i < 140; i++) {
        if (como !== 'caminho') m.comandos.dirigir(rumo, como);
        if (corre && i === 20) m.comandos.correr();
        m.corpo.passo(DT, m.mundo, []);
        pior = Math.max(pior, m.corpo._vel);
      }
      return pior;
    };
    for (const como of ['livre', 'trote', 'caminho'] as const) {
      expect(cheia('lobo', como, false), como).toBeCloseTo(V, -0.5);
      for (const animal of ['bola', 'bisao'] as const) expect(cheia(animal, como, false), `${animal} ${como}`).toBeCloseTo(V * medidasDe(animal).trote!, -0.5);
      for (const animal of ['lobo', 'bola', 'bisao'] as const) expect(cheia(animal, como, true), `${animal} ${como}`).toBeCloseTo(CORRE, -0.5);
    }
    const volta = novo();
    volta.vestir('bola');
    volta.vestir('lobo');
    expect(volta.velocidade).toBe(V);
  });

  it('a bola chega à fruta do chão e come, e quem troca no meio da bocada larga', () => {
    const { mundo } = chaoEmVolta(118, 64, 7), px = mundo.celulaPx;
    for (const troca of [false, true]) {
      const corpo = novo();
      corpo.vestir('bola');
      corpo.pos = { x: 40 * px, y: 40 * px };
      expect(comandosDe(corpo, mundo).interagir('comer', { x: 40.9 * px, y: 40 * px, alto: 0 })).toMatch(/^ok/);
      const ouviu: string[] = [];
      for (let t = 0; t < 4; t += DT) {
        corpo.passo(DT, mundo, []);
        ouviu.push(...corpo.drenarEventos());
        if (troca && (corpo.fazendo()?.quanto ?? 0) > 0.3) corpo.vestir('lobo');
      }
      expect(ouviu.includes('fez:comer')).toBe(!troca);
      expect(corpo.fazendo()).toBeNull();
    }
  });

  it('no meio do pulo, o voo acaba onde ia acabar, e ela anda', () => {
    const { mundo } = chaoEmVolta(118, 64, 7), px = mundo.celulaPx;
    for (const [de, ate] of [['bola', 'lobo'], ['lobo', 'bola'], ['lobo', 'bisao'], ['bisao', 'bola']] as const) {
      const pousos = [de, ate].map((no) => {
        const corpo = novo();
        corpo.vestir(de);
        corpo.pos = { x: 40 * px, y: 40 * px };
        // No embalo: parado, o bisão não pula.
        anda(corpo, mundo, 0, 0.3);
        comandosDe(corpo, mundo).pular();
        for (let i = 0; i < 8; i++) corpo.passo(DT, mundo, []);
        expect(corpo.noAr()).toBe(true);
        corpo.vestir(no);
        let n = 0;
        while (corpo.noAr() && n++ < 200) corpo.passo(DT, mundo, []);
        const pouso = { ...corpo.pos };
        expect(Math.max(...[0, 1, 2, 3].map((k) => anda(corpo, mundo, (k * Math.PI) / 2, 1)))).toBeGreaterThan(1);
        return pouso;
      });
      expect(Math.hypot(pousos[0].x - pousos[1].x, pousos[0].y - pousos[1].y) / px).toBeLessThan(0.3);
    }
  });
});
