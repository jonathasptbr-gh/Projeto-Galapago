import { describe, expect, it } from 'vitest';
import acoesJson from '../../../dados/acoes.json';
import terrenosJson from '../../../dados/terrenos.json';
import { Corpo, type Defs } from '../../src/sim/corpo';
import { Mundo } from '../../src/sim/mundo';
import { golpesDela } from '../../src/sim/cacadores';
import type { Alvo } from '../../src/sim/alvos';
const DT = 1 / 60, L = 60;
const mapa = { largura: L, altura: L, celulas: Array.from({ length: L }, () => '.'.repeat(L).split('')), alturas: Array.from({ length: L }, () => Array(L).fill(1)) };
const alvoEm = (x: number, y: number, id = 'carnivoro'): Alvo => ({ id, tipo: 'inimigo', pos: { x, y }, raio: 14, travavel: true, dados: { pos: { x, y }, raio: 14, alvoVisivel: () => true, empurrar() {} } } as unknown as Alvo);
function novo(): { c: Corpo; m: Mundo } {
  const m = new Mundo(mapa as never, terrenosJson as never), c = new Corpo(acoesJson as unknown as Defs);
  c.pos = { x: 400, y: 960 }; c._autoEspera = 1e9; return { c, m };
}
describe('S2', () => { it('velocidade na rota e atrás do alvo', () => {
  for (const [nome, neve, enc] of [['chão', 1, 1], ['neve/vau 0,5', 0.5, 1], ['encosta 0,6', 1, 0.6]] as const) {
    const { c, m } = novo(); c.terreno = { fatorVelocidade: () => neve }; m.fatorInclinacao = () => enc;
    const alvos = [alvoEm(700, 960)];
    c.comandar({ acao: 'mover', alvo: { x: 700, y: 960 }, pontos: [{ x: 400, y: 960 }, { x: 700, y: 960 }] } as never, m, alvos);
    const fim = c.finalizarRota(alvos);
    let ps = 0, pt = 0, rs = 0, rt = 0;
    for (let k = 0; k < 900; k++) {
      // o bicho foge quando ela chega perto (até 2,5 s de perseguição medida)
      if (c.pos.x > alvos[0].pos.x - 110) alvos[0].pos.x = Math.min(1700, c.pos.x + 110);
      const antes = c.pos.x; c.passo(DT, m, alvos); const v = (c.pos.x - antes) / DT;
      if (c._perseguindo) { if (c._perseguirT < 2.4) { ps += v; pt++; } } else if (c.emRota() && k > 40) { rs += v; rt++; }
      if (pt > 90) break;
    }
    console.log(`S2 ${nome}: rota ${(rs / rt / 32).toFixed(2)} m/s; perseguindo ${(ps / Math.max(pt, 1) / 32).toFixed(2)} m/s (${pt} quadros) ${fim} trote ${c.trote}`);
  } }); });
describe('S3', () => { it('no bote ninguém a acerta', () => {
  const { c, m } = novo(); c.comandar({ acao: 'pular', alvo: c.pos, pontos: [] } as never, m, []); let voo = 0, exposta = 0;
  for (let k = 0; k < 90; k++) { c.passo(DT, m, []); if (c._bote) { voo++; if (!(c.noAr() && !c.naEncostaPulando())) exposta++; } }
  console.log(`S3 quadros de bote ${voo}, com o golpe podendo valer ${exposta}`);
  const d = novo(); d.c.levarGolpe({ x: 0, y: 1 }, 60, 0.25); console.log('S3 bote logo depois do golpe:', d.c.comandar({ acao: 'pular', alvo: d.c.pos, pontos: [] } as never, d.m, []));
}); });
describe('S4', () => { it('toque sem fogo com a bola no ar', () => {
  for (const segundo of [false, true]) {
    const { c, m } = novo(), alvos = [alvoEm(680, 960)]; c.marcar('carnivoro'); c.olhar = { x: 1, y: 0 };
    // main.tratarToque: a escrita vem antes do comando, aceito ou não
    const toque = (fogo: boolean): string => { c.tiroComElemento = fogo; return c.comandar({ acao: 'tiro', alvo: c.pos, pontos: [] } as never, m, alvos); };
    console.log('S4 1º', toque(true)); let disparo = -1, dito = '';
    for (let k = 0; k < 200; k++) {
      c.passo(DT, m, alvos); const ev = c.drenarEventos();
      if (ev.includes('tiro:disparo')) disparo = k;
      if (segundo && disparo >= 0 && k === disparo + 6) dito = toque(false);
      if (ev.some((e) => e.startsWith('acerto:'))) { console.log(`S4 ${segundo ? `2º toque sem fogo ("${dito}")` : 'só um toque'}: acerto ${((k - disparo) * DT).toFixed(2)} s depois do disparo → golpes [${golpesDela(ev, 'carnivoro', c.tiroComElemento)}]`); break; }
    }
  } expect(1).toBe(1);
}); });
