import { describe, expect, it } from 'vitest';
import { criarComandos, type Comandos } from '../src/sim/comandos';
import { Corpo, type Defs } from '../src/sim/corpo';
import { type Terrenos, Mundo, SUPERFICIE } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { ControleTeclado, direcaoTeclado, teclaDeCodigo } from '../src/sim/teclado';
import { type Vec2, distance, v2 } from '../src/sim/vec';
import { SEM_ICONE } from './apoio/mesa';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';

const terrenos = terrenosJson as unknown as Terrenos;
const acoes = acoesJson as unknown as Defs;
const DT = 1 / 30;

const LIVRE = Array.from({ length: 8 }, () => ',,,,,,,,,,,,');
// Água (barreira de terreno) a partir da coluna 4: x >= 128 px.
const PAREDE = Array.from({ length: 8 }, () => ',,,,~~~~~~~~');

function setup(celulas = LIVRE): [Mundo, Corpo] {
  const m = Mundo.criar({ celula_px: 32, celulas, subsolo: [] }, terrenos);
  const c = new Corpo(JSON.parse(JSON.stringify(acoes)) as Defs);
  c.rng = new Rng(5);
  c.pos = v2(48, 128);
  return [m, c];
}

const pedir = (corpo: Corpo, mundo: Mundo): Comandos => criarComandos(() => ({ corpo, mundo, alvos: [], comFogo: false }));

function rodar(c: Corpo, m: Mundo, k: ControleTeclado, s: number, yaw = 0): void {
  for (let i = 0; i < Math.round(s / DT); i++) {
    k.aplicar(pedir(c, m), yaw, SEM_ICONE);
    c.passo(DT, m, []);
  }
}

function perto(a: Vec2, b: Vec2, tol = 1e-9): void {
  expect(distance(a, b)).toBeLessThanOrEqual(tol);
}

const nada = { frente: false, tras: false, esquerda: false, direita: false };

describe('teclado: mapeamento', () => {
  it('códigos físicos viram teclas do jogo', () => {
    expect(teclaDeCodigo('KeyW')).toBe('frente');
    expect(teclaDeCodigo('KeyA')).toBe('esquerda');
    expect(teclaDeCodigo('KeyS')).toBe('tras');
    expect(teclaDeCodigo('KeyD')).toBe('direita');
    expect(teclaDeCodigo('Space')).toBe('pulo');
    expect(teclaDeCodigo('ShiftLeft')).toBe('corrida');
    expect(teclaDeCodigo('ShiftRight')).toBe('corrida');
    expect(teclaDeCodigo('KeyQ')).toBeNull();
  });

  it('W é o fundo da tela: yaw 0 → −z; D → +x', () => {
    perto(direcaoTeclado({ ...nada, frente: true }, 0), v2(0, -1));
    perto(direcaoTeclado({ ...nada, tras: true }, 0), v2(0, 1));
    perto(direcaoTeclado({ ...nada, direita: true }, 0), v2(1, 0));
    perto(direcaoTeclado({ ...nada, esquerda: true }, 0), v2(-1, 0));
  });

  it('gira com o yaw da câmera (frente = −(sin, cos) do yaw)', () => {
    const yaw = Math.PI / 2; // câmera em +x olhando para −x
    perto(direcaoTeclado({ ...nada, frente: true }, yaw), v2(-1, 0));
    perto(direcaoTeclado({ ...nada, direita: true }, yaw), v2(0, -1));
    const y2 = 0.7;
    const f = direcaoTeclado({ ...nada, frente: true }, y2);
    perto(f, v2(-Math.sin(y2), -Math.cos(y2)));
  });

  it('diagonal normalizada e opostas se anulam', () => {
    const d = direcaoTeclado({ ...nada, frente: true, direita: true }, 0.3);
    expect(Math.hypot(d.x, d.y)).toBeCloseTo(1, 12);
    perto(direcaoTeclado({ frente: true, tras: true, esquerda: false, direita: false }, 0), v2(0, 0));
    perto(direcaoTeclado(nada, 1), v2(0, 0));
  });
});

describe('teclado: corpo', () => {
  it('anda sem rota na direção da tecla e para com inércia ao soltar', () => {
    const [m, c] = setup();
    const k = new ControleTeclado();
    k.pressionar('KeyD');
    rodar(c, m, k, 0.6);
    expect(c.dirigindo()).toBe(true);
    expect(c.emRota()).toBe(false);
    expect(c.emDeslocamento()).toBe(true);
    expect(c.pos.x).toBeGreaterThan(48 + 40);
    expect(Math.abs(c.pos.y - 128)).toBeLessThan(1);
    expect(c.olhar.x).toBeGreaterThan(0.9);
    k.soltar('KeyD');
    k.aplicar(pedir(c, m), 0, SEM_ICONE);
    expect(c.dirigindo()).toBe(false);
    expect(c.emInercia()).toBe(true);
    const x0 = c.pos.x;
    rodar(c, m, k, 1);
    expect(c.pos.x).toBeGreaterThan(x0); // freia andando, não trava
    expect(c.pos.x - x0).toBeLessThan(40);
    expect(c.emInercia()).toBe(false);
    const x1 = c.pos.x;
    rodar(c, m, k, 20);
    expect(c.pos.x).toBeCloseTo(x1, 6);
  });

  it('começa na rampa e usa a velocidade da marcha da rota', () => {
    const [m, c] = setup();
    const k = new ControleTeclado();
    k.pressionar('KeyD');
    rodar(c, m, k, DT);
    const primeiro = c.pos.x - 48;
    rodar(c, m, k, 0.5);
    const xa = c.pos.x;
    rodar(c, m, k, DT);
    const cruzeiro = (c.pos.x - xa) / DT;
    expect(primeiro / DT).toBeLessThan(cruzeiro * 0.5);
    expect(cruzeiro).toBeCloseTo(c.velocidadeBase(), 0);
  });

  it('teclado cancela a rota de toque em curso', () => {
    const [m, c] = setup();
    c.comandar({ acao: 'mover', pontos: [v2(48, 40), v2(48, 20)] }, m, []);
    expect(c.emRota()).toBe(true);
    const k = new ControleTeclado();
    k.pressionar('KeyD');
    k.aplicar(pedir(c, m), 0, SEM_ICONE);
    expect(c.emRota()).toBe(false);
    expect(c.traco.length).toBe(0);
    expect(c.dirigindo()).toBe(true);
  });

  it('sem tecla, o controle não mexe numa rota de toque', () => {
    const [m, c] = setup();
    c.comandar({ acao: 'mover', pontos: [v2(200, 128)] }, m, []);
    const k = new ControleTeclado();
    rodar(c, m, k, 0.3);
    expect(c.emRota()).toBe(true);
  });

  it('Espaço pula (uma vez por aperto; repetição ignorada)', () => {
    const [m, c] = setup();
    const k = new ControleTeclado();
    expect(k.pressionar('Space')).toBe(true);
    const r = k.aplicar(pedir(c, m), 0, SEM_ICONE);
    expect(r).toEqual(['ok: bote']); // E2b: o pulo manual é um bote
    expect(c.noAr()).toBe(true);
    k.pressionar('Space', true);
    expect(k.aplicar(pedir(c, m), 0, SEM_ICONE)).toEqual([]);
  });

  it('Shift corre só andando e solta com a cauda', () => {
    const [m, c] = setup();
    const k = new ControleTeclado();
    k.pressionar('ShiftLeft');
    rodar(c, m, k, 0.2);
    expect(c.correndo()).toBe(false); // parado não vira a habilidade
    expect(c.habilidade).toBe('');
    k.pressionar('KeyW');
    rodar(c, m, k, 0.6);
    expect(c.correndo()).toBe(true);
    expect(c._fatorSprint()).toBeCloseTo(acoes.sprint?.fator ?? 1.7, 6);
    k.soltar('ShiftLeft');
    k.aplicar(pedir(c, m), 0, SEM_ICONE);
    expect(c.correndo()).toBe(false);
    expect(c._sprintCaudaT).toBeGreaterThan(0);
  });

  it('com Shift anda mais que sem', () => {
    const medir = (shift: boolean): number => {
      const [m, c] = setup();
      const k = new ControleTeclado();
      if (shift) k.pressionar('ShiftLeft');
      k.pressionar('KeyD');
      rodar(c, m, k, 1);
      return c.pos.x - 48;
    };
    expect(medir(true)).toBeGreaterThan(medir(false) * 1.4);
  });

  it('barreira para o corpo (água) e ele não a invade', () => {
    const [m, c] = setup(PAREDE);
    const k = new ControleTeclado();
    k.pressionar('KeyD');
    rodar(c, m, k, 2);
    expect(c.pos.x).toBeLessThan(128);
    expect(m.bloqueio(m.celulaDe(c.pos), SUPERFICIE)).toBe('');
    expect(c.barrado()).toBe(true);
    expect(c.emDeslocamento()).toBe(false);
  });

  it('diagonal contra a parede escorrega ao longo dela', () => {
    const [m, c] = setup(PAREDE);
    const k = new ControleTeclado();
    k.pressionar('KeyD');
    k.pressionar('KeyS'); // +x e +z(+y do corpo)
    c.pos = v2(110, 40);
    rodar(c, m, k, 1);
    expect(c.pos.x).toBeLessThan(128);
    expect(c.pos.y).toBeGreaterThan(40 + 30);
  });

  it('soltarTudo (blur) larga o corpo', () => {
    const [m, c] = setup();
    const k = new ControleTeclado();
    k.pressionar('KeyW');
    k.pressionar('ShiftLeft');
    rodar(c, m, k, 0.3);
    k.soltarTudo();
    k.aplicar(pedir(c, m), 0, SEM_ICONE);
    expect(c.dirigindo()).toBe(false);
    expect(c.correndo()).toBe(false);
  });
});
