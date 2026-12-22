import { afterEach, describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { mundoDaJanela } from '../src/mundo_chunks';
import { Corpo } from '../src/sim/corpo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { subidaDaMontanha } from '../src/sim/mapa/subida_montanha';
import { Rng } from '../src/sim/rng';
import { v2, type Vec2 } from '../src/sim/vec';

/**
 * M0: o corpo do jogo sobe a montanha do pé (o lugar MONTANHA do TELEPORTE) ao
 * cume, em linha reta, pela regra de andar da janela. Sem as árvores: no jogo o
 * traço as contorna, e aqui o que se prova é o chão. Se ele a prende ou pede
 * pulo, o teste cai.
 */
const PX = 32;
const DT = 1 / 20;
/** Metros andados em cada janela. */
const TRECHO = 48;

afterEach(() => { MONTANHA.ligada = false; });

/** Leva o corpo do pé ao cume, janela por janela; onde parou, em quanto tempo e que pulos deu. */
function subir(s: number): { falta: number; segundos: number; degraus: number } {
  const u = subidaDaMontanha(s);
  const corpo = new Corpo(acoesJson as never);
  corpo.rng = new Rng(7);
  let x = u.x, z = u.z, segundos = 0, degraus = 0;
  const falta = (): number => Math.hypot(u.cume.x - x, u.cume.z - z);
  for (let trecho = 0; trecho < 14 && falta() > 1.5; trecho++) {
    const ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
    const mapa = gerarJanela(ox, oz, s);
    const mundo = mundoDaJanela(mapa, terrenosJson as never, { arvores: [], pois: [] } as never);
    const local = (px: number, pz: number): Vec2 => v2((px - ox) * PX, (pz - oz) * PX);
    corpo.pos = local(x, z);
    const d = falta(), ate = Math.min(d, TRECHO - 16);
    const pontos = Array.from({ length: 33 }, (_, i) => local(x + ((u.cume.x - x) * ate * i) / 32 / d, z + ((u.cume.z - z) * ate * i) / 32 / d));
    corpo.comandar({ acao: 'mover', alvo: pontos[32], pontos } as never, mundo, []);
    corpo.trote = true;
    for (let t = 0; t < 40 && corpo.emRota(); t += DT) {
      corpo.energia = 1;
      corpo.passo(DT, mundo, []);
      segundos += DT;
      degraus += corpo.drenarEventos().filter((e) => e === 'pulo:degrau').length;
    }
    x = ox + corpo.pos.x / PX;
    z = oz + corpo.pos.y / PX;
  }
  return { falta: falta(), segundos, degraus };
}

describe('M0: subir a montanha', () => {
  it.each([42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234])('semente %i: do pé ao cume andando, sem pular degrau, em 2 a 4 min', (s) => {
    MONTANHA.ligada = true;
    const r = subir(s);
    expect(r.falta).toBeLessThan(3);
    expect(r.degraus).toBe(0);
    expect(r.segundos).toBeGreaterThan(115);
    expect(r.segundos).toBeLessThan(240);
  });
});
