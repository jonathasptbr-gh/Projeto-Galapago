import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { mundoDaJanela } from '../src/mundo_chunks';
import { Corpo } from '../src/sim/corpo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { subidaDaMontanha } from './apoio/subida_montanha';
import { Rng } from '../src/sim/rng';
import { v2, type Vec2 } from '../src/sim/vec';

/**
 * M0: o corpo do jogo sobe a montanha da borda do maciço ao cume, pelo caminho
 * da rampa, com a regra de andar da janela (o caminho das dez sementes está em
 * `m0_montanha`; aqui, três: a padrão, uma com lagoa e a de mais recantos). Sem as árvores: no jogo o
 * traço as contorna, e aqui o que se prova é o chão. Se ele a prende ou pede
 * pulo, o teste cai.
 */
const PX = 32;
const DT = 1 / 20;
/** Pontos do caminho (~1 u) andados em cada janela. */
const TRECHO = 24;
/** Janelas andadas em cada um dos dois primeiros testes. */
const TERCO = 5;

afterEach(() => { MONTANHA.ligada = false; });

/** Uma subida em curso: o corpo, onde está e o que já gastou. */
interface Subida { falta(): number; segundos: number; degraus: number; trechos: number; anda(trechos: number): void }

/** Põe o corpo no pé da montanha; `anda` o leva rumo ao cume, uma janela por trecho, de onde parou. */
function subida(s: number): Subida {
  const u = subidaDaMontanha(s)!;
  const corpo = new Corpo(acoesJson as never);
  corpo.rng = new Rng(7);
  let x = u.x, z = u.z, k = 0;
  const falta = (): number => Math.hypot(u.cume.x - x, u.cume.z - z);
  const r: Subida = { falta, segundos: 0, degraus: 0, trechos: 0, anda };
  function anda(trechos: number): void {
    for (let i = 0; i < trechos && r.trechos < 40 && falta() > 1.5; i++, r.trechos++) {
      const ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
      const mapa = gerarJanela(ox, oz, s);
      const mundo = mundoDaJanela(mapa, terrenosJson as never, { arvores: [], pois: [] } as never);
      const local = (px: number, pz: number): Vec2 => v2((px - ox) * PX, (pz - oz) * PX);
      corpo.pos = local(x, z);
      // O trecho do caminho que cabe na janela, a partir de onde ela parou.
      const pontos = [local(x, z), ...u.caminho.slice(k + 1, k + 1 + TRECHO).map(([a, b]) => local(a, b))];
      k = Math.min(u.caminho.length - 1, k + TRECHO);
      corpo.comandar({ acao: 'mover', alvo: pontos[pontos.length - 1], pontos } as never, mundo, []);
      corpo.trote = true;
      for (let t = 0; t < 40 && corpo.emRota(); t += DT) {
        corpo.energia = 1;
        corpo.passo(DT, mundo, []);
        r.segundos += DT;
        r.degraus += corpo.drenarEventos().filter((e) => e === 'pulo:degrau').length;
      }
      x = ox + corpo.pos.x / PX;
      z = oz + corpo.pos.y / PX;
    }
  }
  return r;
}

describe.each([42, 22, 7])('M0: subir a montanha, semente %i', (s) => {
  // A mesma subida em três testes: inteira, ela encosta no limite de tempo num runner lento.
  let r: Subida;
  beforeEach(() => { MONTANHA.ligada = true; });

  it('acha o caminho e anda o primeiro terço', () => {
    r = subida(s);
    const antes = r.falta();
    r.anda(TERCO);
    expect(r.trechos).toBe(TERCO);
    expect(r.falta()).toBeGreaterThan(1.5);
    expect(antes).toBeGreaterThan(3);
  });

  it('anda o segundo terço', () => {
    r.anda(TERCO);
    expect(r.degraus).toBe(0);
  });

  it('do pé ao cume andando, sem pular degrau, em 2 a 4 min', () => {
    r.anda(40);
    expect(r.falta()).toBeLessThan(3);
    expect(r.degraus).toBe(0);
    expect(r.segundos).toBeGreaterThan(120);
    expect(r.segundos).toBeLessThan(240);
  });
});
