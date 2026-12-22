/**
 * MAIN-01: com o relatório noturno aberto o jogo pausa, e tudo o que anda em
 * tempo de jogo para com o relógio — neve e umidade do chão, pegadas, neve da
 * copa e fogo. O laço dá a todos o mesmo passo (`Tempo.segundosDeJogo`). Param
 * também, em tempo real, a chuva enchendo as poças, o rastro na água e a folha
 * molhada.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import calendarioJson from '../../dados/calendario.json';
import folhagemJson from '../../dados/folhagem.json';
import superficieJson from '../../dados/superficie.json';
import { Agua } from '../src/sim/agua';
import { adiarEpicentros, avancarRastroAgua, criarRastroAgua } from '../src/sim/agua_fluidez';
import { chover } from '../src/sim/chuva_agua';
import type { EstadoClima } from '../src/sim/clima';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula } from '../src/sim/fogo';
import { raioDaTempestade } from '../src/sim/fogo_janela';
import { passoMolhado, passoNeveCopa, type FolhagemCfg } from '../src/sim/folhagem';
import { Pegadas } from '../src/sim/pegadas';
import { Rng } from '../src/sim/rng';
import { Superficie, type SuperficieConfig } from '../src/sim/superficie';
import { Tempo, type CalendarioConfig } from '../src/sim/tempo';

const DT = 1 / 60;
const NEVASCA: EstadoClima = {
  nuvens: 1, precipitacao: 1, vento: 0.5, neblina: 0, temperatura: -8, tipo: 'neve', rotulo: 'neve', chuva: 0, neve: 0.2,
};

/** O mundo em tempo de jogo, com neve já no chão, uma pegada e um foco aceso. */
function mundo(semente: number) {
  const tempo = new Tempo(calendarioJson as unknown as CalendarioConfig);
  tempo.definirVelocidade(20);
  const chao = new Superficie(superficieJson as unknown as SuperficieConfig, { largura: 6, altura: 6, celulas: Array.from({ length: 6 }, () => ',,,,,,') });
  chao.passo(3600, NEVASCA, 3);
  const pegadas = new Pegadas();
  pegadas.marcar({ x: 0, z: 0, rumo: 0, pata: 0, tamanho: 0.11 }, 1);
  const fogo = new Fogo(16, 16, [0, 0], semente);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) fogo.definirCelula({ x, y }, fichaDaCelula('campo', null));
  fogo.acender({ x: 8, y: 8 }, { ...AMBIENTE_NEUTRO, secura: 0.9 });
  const rng = new Rng(semente);
  let copa = 0;
  return {
    /** Um quadro na ordem do laço, com o jogo pausado ou não. */
    quadro(pausa: boolean): void {
      const dtJogo = pausa ? 0 : tempo.segundosDeJogo(DT);
      const dtFogo = pausa ? 0 : DT;
      raioDaTempestade(rng, 'tempestade', 0, dtFogo, 16, 16);
      fogo.passo(dtFogo, { ...AMBIENTE_NEUTRO, secura: 0.9, dias: dtJogo / 86400 });
      if (!pausa) tempo.avancar(DT);
      copa = passoNeveCopa(copa, dtJogo, NEVASCA, folhagemJson as unknown as FolhagemCfg);
      chao.passo(dtJogo, NEVASCA, 3);
      pegadas.passo(dtJogo, 0);
    },
    foto: () => ({
      relogio: tempo.segundos,
      copa,
      chao: Array.from(chao.textura),
      pegada: pegadas.lista[0]?.forca,
      calor: Array.from(fogo.calor),
      queimado: Array.from(fogo.queimado),
      rng: JSON.stringify(rng),
    }),
  };
}

/** O que anda em tempo real na água e na folha, como no laço: chuva forte, a criatura parada na correnteza. */
function agua(semente: number) {
  const grade = new Agua(16, 16, { campo: { evaporacao: 0 } });
  grade.encharque = 1; // terra já encharcada: a chuva junta em poça
  const rng = new Rng(semente);
  for (let k = 0; k < 40; k++) grade.chao[rng.int(0, 255)] = 0.2;
  let rastro = criarRastroAgua(), time = 0, atraso = 0, molhada = 0, passo = 0;
  return {
    quadro(pausa: boolean): void {
      time += DT;
      if (!pausa) {
        chover(grade, 1, DT, passo++);
        grade.passo(DT);
      }
      molhada = passoMolhado(molhada, pausa ? 0 : DT, 1, folhagemJson as unknown as FolhagemCfg);
      if (pausa) atraso += DT;
      else rastro = avancarRastroAgua(rastro, { x: 0, z: 0, tempo: time - atraso, profundidade: 0.3, correnteX: 0.8, correnteZ: 0 });
    },
    /** A idade de cada onda do rastro, como o shader a vê (o relógio da água não para). */
    idades: () => adiarEpicentros(rastro.epicentros, atraso).map((e) => time - e.t0),
    foto: () => ({ poca: Array.from(grade.agua), encharque: grade.encharque, molhada }),
  };
}

describe('MAIN-01 — a pausa para tudo o que anda em tempo de jogo', () => {
  it('10 s de relatório aberto não mexem em nada; fechado, tudo volta a andar de onde parou', () => {
    for (const semente of [1, 7, 42]) {
      const a = mundo(semente);
      const b = mundo(semente);
      for (let k = 0; k < 120; k++) { a.quadro(false); b.quadro(false); }
      const antes = a.foto();
      for (let k = 0; k < 600; k++) a.quadro(true);
      expect(a.foto()).toEqual(antes);
      for (let k = 0; k < 120; k++) { a.quadro(false); b.quadro(false); }
      // A pausa não deixou rastro: igual a quem nunca pausou.
      expect(a.foto()).toEqual(b.foto());
      const depois = a.foto();
      expect(depois.copa).toBeGreaterThan(antes.copa);
      expect(depois.chao).not.toEqual(antes.chao);
      expect(depois.rng).not.toBe(antes.rng);
      expect(depois.pegada).toBeLessThan(antes.pegada!);
      expect(depois.calor).not.toEqual(antes.calor);
    }
  });

  it('a chuva nas poças, o rastro na água e a folha molhada param e seguem de onde estavam, sem salto', () => {
    for (const semente of [1, 7, 42]) {
      const a = agua(semente), b = agua(semente);
      for (let k = 0; k < 90; k++) { a.quadro(false); b.quadro(false); }
      const antes = a.foto(), ondas = a.idades();
      expect(ondas.length).toBeGreaterThan(1);
      const perto = (x: number[], y: number[]): void => {
        expect(x).toHaveLength(y.length);
        x.forEach((v, i) => expect(v).toBeCloseTo(y[i], 6));
      };
      for (let k = 0; k < 600; k++) a.quadro(true);
      expect(a.foto()).toEqual(antes);
      perto(a.idades(), ondas);
      for (let k = 0; k < 60; k++) { a.quadro(false); b.quadro(false); }
      expect(a.foto()).toEqual(b.foto());
      perto(a.idades(), b.idades());
      expect(a.foto().molhada).toBeGreaterThan(antes.molhada);
      expect(a.foto().poca).not.toEqual(antes.poca);
    }
  });

  it('o `main` dá o passo pausado às poças, ao rastro, aos respingos e à folha molhada', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('aguaAcc = Math.min(aguaAcc + (pausa ? 0 : dt), 1 / 10);');
    expect(main).toContain('pocas.atualizar(agua, mapaJanela, pausa ? 0 : dt,');
    expect(main).toContain('if (!pausa) rastroDeAgua(dt);');
    expect(main.split('atualizarFolhagem(\n')[1].split(');')[0]).toContain('      pausa ? 0 : dt,\n');
    expect(main).toContain('  atualizarFluidez(dt, pausa);');
    const fluidez = main.split('function atualizarFluidez(')[1].split('\n}\n')[0];
    expect(fluidez).toContain('if (pausa) atrasoRastro += dt;');
    expect(fluidez).toContain('if (!pausa) respingosAgua.simulacao.atualizar({ tempo: tempoRastro,');
    expect(fluidez).toContain('respingosAgua.atualizar(tempoRastro,');
    expect(fluidez).toContain('adiarEpicentros(historicoAgua.epicentros, atrasoRastro)');
    // O pulo pedido com o relatório aberto espera o primeiro quadro depois dele: soma-se, e só se gasta sem pausa.
    expect(main).toContain("pulsoAgua ||= eventosCorpo.includes('pulo:on')");
    expect(main.match(/pulsoAgua = /g)).toHaveLength(2);
    expect(fluidez).toContain('if (!pausa) pulsoAgua = false;');
  });

  it('o passo de jogo é o do relógio, em qualquer velocidade', () => {
    for (const v of [1, 60, 1000]) {
      const t = new Tempo(calendarioJson as unknown as CalendarioConfig);
      t.definirVelocidade(v);
      const s0 = t.segundos;
      const passo = t.segundosDeJogo(DT);
      t.avancar(DT);
      expect(t.segundos - s0).toBeCloseTo(passo, 9);
      for (const ruim of [0, -1, Number.NaN, Infinity]) expect(t.segundosDeJogo(ruim)).toBe(0);
    }
  });

  it('o `main` dá o passo pausado a superfície, pegadas, folhagem e fogo', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    // Ninguém refaz a conta do relógio por fora, sem olhar a pausa.
    expect(main).not.toContain('tempo.fator');
    expect(main).toContain('const dtJogo = tempo && !pausa ? tempo.segundosDeJogo(dt) : 0;');
    expect(main).toContain('atualizarFogo(dt, pausa);');
    expect(main).toContain('atualizarPegadas(dt, dtJogo);');
    expect(main).toContain('superficieAcc += dtJogo;');
    expect(main.split('atualizarFolhagem(\n')[1].split(');')[0]).toContain('      dtJogo,\n');
    const fogo = main.split('function atualizarFogo(')[1].split('\n}\n')[0];
    expect(fogo).toContain('const dtSim = pausa ? 0 : dt;');
    for (const linha of fogo.split('\n')) if (/raioDaTempestade|fogo\.passo|ambienteDoFogo/.test(linha)) expect(linha).toContain('dtSim');
  });
});
