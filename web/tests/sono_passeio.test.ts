import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { criarSobrevivencia } from '../src/sobrevivencia';
import { Corpo, type Defs } from '../src/sim/corpo';
import { Mundo, SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { acaoDoCorpo, CHAVE_SOBREVIVENCIA } from '../src/sim/necessidades';
import { Rng } from '../src/sim/rng';
import { v2 } from '../src/sim/vec';

/**
 * B69: deitada pelo toque, ela não levanta para o passeio sozinho (a autonomia
 * do corpo, que começa depois de `auto_espera_s` parada). Corpo e sobrevivência
 * de verdade, na ordem do laço do `main`; só o DOM é de mentira.
 */

const DT = 1 / 30;
const AUTO_ESPERA_S = acoesJson.rota.auto_espera_s;
const mundo = Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 40 }, () => ','.repeat(40)) } as never, terrenosJson as unknown as Terrenos);

let guardado: Record<string, string> = {};
beforeAll(() => {
  vi.stubGlobal('document', { getElementById: () => null });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => guardado[k] ?? null,
    setItem: (k: string, v: string) => { guardado[k] = v; },
    removeItem: (k: string) => { delete guardado[k]; },
  });
});
afterAll(() => vi.unstubAllGlobals());

function cena(semente: number, ligada = true) {
  guardado = { [CHAVE_SOBREVIVENCIA]: ligada ? '1' : '0' };
  const corpo = new Corpo(acoesJson as unknown as Defs);
  corpo.rng = new Rng(semente);
  corpo.pos = { ...mundo.centro(mundo.celulaDe(v2(640, 640))) };
  const vida = criarSobrevivencia({
    sPorDia: 1200,
    antesDoRecomeco: () => true,
    procurarComida: () => null,
    comidaMarcada: () => null,
    posicao: () => ({ x: corpo.pos.x / 32, z: corpo.pos.y / 32 }),
    procurarAbrigo: () => null,
    irPara: () => false,
    cancelarRota: () => { corpo.cancelarRota(); },
    emRota: () => corpo.emRota(),
    naBeira: () => false,
    noSeco: () => true,
    aoCancelarRecomeco: () => undefined, voltarAVidaGuardada: () => false, aoDesligar: () => undefined,
    // Dia claro (à noite o relatório pausa o jogo), ameno e sem chuva: nada além do passeio a acordaria.
    ambiente: () => ({ arC: 20, lugarC: 20, chuva: 0, copa: 0, aguaProf: 0, toca: false, luzSolar: 1, mata: 0 }),
  });
  if (ligada) {
    // Com sono: descansada, o toque não a deita.
    const v = vida.exportarVida()!;
    vida.restaurarVida({ ...v, necessidades: { ...v.necessidades, sono: v.necessidades.vida * 0.3 } });
  }
  const quadros = (s: number, aCada: () => void = () => undefined): void => {
    for (let t = 0; t < s; t += DT) {
      corpo.passo(DT, mundo, []);
      vida.quadro(DT, acaoDoCorpo({ nadando: false, correndo: corpo.correndo(), andando: corpo.emDeslocamento(), trotando: corpo.trotando() }));
      vida.aplicarCorpo(corpo);
      aCada();
    }
  };
  return { corpo, vida, quadros };
}

describe('B69: dormindo pelo toque', () => {
  it.each([1, 7, 42, 1234, 9001])('semente %i: passa a espera do passeio e continua deitada no mesmo lugar', (semente) => {
    const { corpo, vida, quadros } = cena(semente);
    quadros(0.5);
    vida.toqueNoAnimal();
    quadros(DT);
    expect(vida.sinaisSom()!.dormindo).toBe(true);
    const onde = { ...corpo.pos };
    let acordada = 0;
    quadros(AUTO_ESPERA_S + 25, () => { if (!vida.sinaisSom()!.dormindo) acordada++; });
    expect(acordada).toBe(0);
    expect(corpo.pos).toEqual(onde);
  });

  it.each([1, 7, 42])('semente %i: acordada pelo toque, volta a passear', (semente) => {
    const { corpo, vida, quadros } = cena(semente);
    quadros(0.5);
    vida.toqueNoAnimal();
    quadros(10);
    vida.toqueNoAnimal();
    const onde = { ...corpo.pos };
    let passeou = false;
    quadros(AUTO_ESPERA_S + 25, () => { passeou ||= corpo.pos.x !== onde.x || corpo.pos.y !== onde.y; });
    expect(vida.sinaisSom()!.dormindo).toBe(false);
    expect(passeou).toBe(true);
  });

  it('o traço do jogador a acorda, e ela anda', () => {
    const { corpo, vida, quadros } = cena(7);
    quadros(0.5);
    vida.toqueNoAnimal();
    quadros(10);
    expect(vida.sinaisSom()!.dormindo).toBe(true);
    const onde = { ...corpo.pos };
    const destino = mundo.centro(mundo.celulaDe(v2(onde.x + 200, onde.y)));
    expect(mundo.andavel(mundo.celulaDe(destino), SUPERFICIE)).toBe(true);
    corpo.comandar({ acao: 'mover', pontos: [onde, destino] } as never, mundo, []);
    quadros(3);
    expect(vida.sinaisSom()!.dormindo).toBe(false);
    expect(Math.hypot(corpo.pos.x - onde.x, corpo.pos.y - onde.y)).toBeGreaterThan(50);
  });

  it('com a opção desligada, o passeio é o de sempre', () => {
    const { corpo, vida, quadros } = cena(7, false);
    vida.toqueNoAnimal();
    const onde = { ...corpo.pos };
    quadros(30);
    expect(corpo.pos).not.toEqual(onde);
  });
});
