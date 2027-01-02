/** O joystick invisível no lago de verdade: corre até ele, vai por cima, para no meio e cai nele, e de lá dá o bote e sai. */
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import gestosJson from '../../dados/gestos.json';
import terrenosJson from '../../dados/terrenos.json';
import { nadoDe } from '../src/corpo_view';
import { campoAguaDaJanela, mundoDaJanela } from '../src/mundo_chunks';
import type { FormaCaida } from '../src/sim/caidas';
import { colisorDaForma } from '../src/sim/contato';
import { PX_POR_MM } from '../src/sim/gestos';
import { criarJoystick } from '../src/sim/joystick';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { gerarJanela } from '../src/sim/mapa/janela';
import { baseJogo } from '../src/sim/mapa/relevo';
import { type Vec2, v2 } from '../src/sim/vec';
import { criarChao } from '../src/sistemas/chao';
import { criarCriatura } from '../src/sistemas/criatura';
import type { Jogo, Quadro } from '../src/sistemas/tipos';
import { SEM_ICONE } from './apoio/mesa';
import { armazenamentoFalso } from './apoio/navegador';

const PX = 32, DT = 1 / 60, RAIO = gestosJson.joystick.deitado.raio_mm * PX_POR_MM;
const Q: Quadro = { real: DT, dt: DT, tempo: 0, calendario: 0, agora: 0 };

/** O chão, ela e o joystick no lago da semente, com ela em terra, à beira dele. */
function noLago(semente: number) {
  armazenamentoFalso();
  const b = descreverBacia(0, 0, semente, baseJogo), mapa = gerarJanela(Math.round(b.lagoX / 16) * 16 - 32, Math.round(b.lagoZ / 16) * 16 - 32, semente);
  const j = {
    janela: {
      origem: { x: mapa.origem[0], y: mapa.origem[1] }, mapa, agua: campoAguaDaJanela(mapa, aguaJson),
      mundo: mundoDaJanela(mapa, terrenosJson as never, { arvores: [] } as never), superficie: { fatorVelocidade: () => 1 },
    },
    mudancas: { edicoes: [] }, avisar: { lajes: () => {} }, cena: { caidas: () => [], pontes: () => [], colisoresCorpo: () => [] }, montanha: { fatorPasso: () => 1 }, alvos: [], elemento: { ativo: () => true, tomba: () => 0, alternar: () => {} },
  };
  const troncos: FormaCaida[] = [];
  Object.assign(j.cena, { pontes: () => troncos, colisoresCorpo: () => troncos.map((t) => colisorDaForma(t)) });
  const jogo = j as unknown as Jogo, chao = criarChao(jogo);
  Object.assign(j, { chao });
  const criatura = criarCriatura(jogo);
  Object.assign(j, { criatura });
  chao.passo(Q);
  let ms = 0;
  const dedo = criarJoystick(criatura.comandos, gestosJson, { chao: (p) => ({ ...p }), animal: () => null, nela: () => false, sensibilidade: () => 1, agora: () => ms, yaw: () => 0, emPe: () => false, mundo: SEM_ICONE });
  const fundura = (p: Vec2): number => { const l = chao.local(p); return chao.fundura(l.x, l.y); };
  // Do centro do lago para oeste, o primeiro seco: dali ela vai para leste.
  const meio = v2((b.lagoX - mapa.origem[0]) * PX, (b.lagoZ - mapa.origem[1]) * PX);
  let x = meio.x;
  while (x > 2 * PX && fundura(v2(x, meio.y)) > 0.02) x -= PX / 4;
  const corpo = criatura.nascer(v2(x - PX, meio.y));
  corpo.olhar = v2(1, 0);
  return {
    corpo, criatura, dedo, fundura, agora: () => ms,
    /** Um tronco do lago, de través, a `d` px à frente dela; devolve a altura do topo. */
    tronco(d: number): number {
      const l = chao.local(v2(corpo.pos.x + corpo.olhar.x * d, corpo.pos.y + corpo.olhar.y * d)), y = chao.lamina(l.x, l.y), { x, y: z } = corpo.olhar;
      troncos.push({ tipo: 'antiga', x0: l.x - z * 1.5, y0: y, z0: l.y + x * 1.5, x1: l.x + z * 1.5, y1: y, z1: l.y - x * 1.5, raio: 0.25, altura: 0.1, naAgua: true });
      return y + 0.25;
    },
    altura(): number { const l = chao.local(corpo.pos); return chao.doCorpo(l.x, l.y, criatura.nado()); },
    quadro(): void { ms += DT * 1000; dedo.decidir(ms); chao.passo(Q); criatura.passo(Q); },
    /** O apoio dela menos o que ele seria por cima da água, e dentro dela. */
    apoio() {
      const l = chao.local(corpo.pos), y = j.janela.mundo.apoioEm(corpo.pos), leito = chao.leito(l.x, l.y), lamina = chao.lamina(l.x, l.y);
      return { porCima: y - Math.max(lamina, leito), dentro: y - Math.max(leito, lamina - nadoDe(1)) };
    },
  };
}

describe.each([42, 7, 3])('o joystick no lago (semente %i)', (semente) => {
  it('o segundo dedo segura e ela vai por cima, também depois de o primeiro sair; sai ele, e ela para dentro da água; dois toques, o bote; e ela segue a nado', () => {
    const c = noLago(semente), { corpo, criatura, dedo } = c;
    dedo.baixar(1, v2(100, 600), c.agora());
    dedo.mover(1, v2(100 + RAIO, 600), c.agora());
    c.quadro();
    dedo.segundo!.baixar(2, v2(300, 600), c.agora());
    let porCima = 0;
    for (let n = 0; n < 15 / DT && porCima < 25; n++) {
      c.quadro();
      if (!criatura.correSobreAgua() || c.fundura(corpo.pos) < 0.21) continue;
      expect(c.apoio().porCima).toBeCloseTo(0, 6);
      porCima++;
    }
    expect(porCima).toBe(25);
    dedo.soltar(1, v2(100 + RAIO, 600), v2(100 + RAIO, 600), c.agora());
    for (let n = 0; n < 10; n++) {
      c.quadro();
      expect([corpo.correndo(), criatura.correSobreAgua()]).toEqual([true, true]);
    }
    dedo.soltar(2, v2(300, 600), v2(300, 600), c.agora());
    for (let n = 0; n < 2 / DT; n++) c.quadro();
    expect([corpo.emDeslocamento(), criatura.correSobreAgua()]).toEqual([false, false]);
    expect(c.fundura(corpo.pos)).toBeGreaterThan(0.2);
    expect(c.apoio().dentro).toBeCloseTo(0, 6);

    const de = { ...corpo.pos };
    for (let k = 0; k < 2; k++) {
      dedo.baixar(3, v2(200, 300), c.agora());
      for (let n = 0; n < 3; n++) c.quadro();
      dedo.soltar(3, v2(200, 300), v2(200, 300), c.agora());
      c.quadro();
    }
    let noAr = 0;
    for (let n = 0; n < 2 / DT; n++) { c.quadro(); if (corpo.noAr()) noAr++; }
    expect(noAr).toBeGreaterThan(5);
    expect(corpo.noAr()).toBe(false);
    expect(Math.hypot(corpo.pos.x - de.x, corpo.pos.y - de.y)).toBeGreaterThan(PX);

    const caiu = { ...corpo.pos };
    dedo.baixar(1, v2(300, 600), c.agora());
    dedo.mover(1, v2(300 - RAIO, 600), c.agora());
    for (let n = 0; n < 1 / DT; n++) c.quadro();
    expect(corpo.pos.x).toBeLessThan(caiu.x - PX / 2);
    expect(criatura.correSobreAgua()).toBe(false);
    if (c.fundura(corpo.pos) > 0.21) expect(c.apoio().dentro).toBeCloseTo(0, 6);
  });

  it('o bote a põe em cima do tronco do lago, e o joystick a tira dali para a água', () => {
    const c = noLago(semente), { corpo } = c;
    for (let n = 0; n < 15 / DT && c.fundura(corpo.pos) < 0.21; n++) {
      if (!n) { c.dedo.baixar(1, v2(100, 600), c.agora()); c.dedo.mover(1, v2(100 + RAIO, 600), c.agora()); }
      c.quadro();
    }
    c.dedo.soltar(1, v2(100 + RAIO, 600), v2(100 + RAIO, 600), c.agora());
    for (let n = 0; n < 1 / DT; n++) c.quadro();
    const topo = c.tronco(corpo.comprimentoBote());
    c.quadro();
    expect(c.altura()).toBeLessThan(topo - 0.1);
    expect(c.criatura.comandos.pular()).toBe('ok: bote');
    for (let n = 0; n < 2 / DT; n++) c.quadro();
    expect(c.altura()).toBeCloseTo(topo, 1);
    const de = { ...corpo.pos };
    c.dedo.baixar(1, v2(300, 600), c.agora());
    c.dedo.mover(1, v2(300 - RAIO, 600), c.agora());
    for (let n = 0; n < 1 / DT; n++) c.quadro();
    expect(corpo.pos.x).toBeLessThan(de.x - PX);
    expect(c.altura()).toBeLessThan(topo - 0.1);
  });
});
