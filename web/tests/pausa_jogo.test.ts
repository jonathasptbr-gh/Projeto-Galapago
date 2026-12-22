/**
 * MAIN-01: com o relatório noturno aberto o jogo pausa, e tudo o que anda em
 * tempo de jogo para com o relógio — neve e umidade do chão, pegadas, neve da
 * copa e fogo. O laço dá a todos o mesmo passo (`Tempo.segundosDeJogo`).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import calendarioJson from '../src/data/calendario.json';
import folhagemJson from '../src/data/folhagem.json';
import superficieJson from '../src/data/superficie.json';
import type { EstadoClima } from '../src/sim/clima';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula } from '../src/sim/fogo';
import { raioDaTempestade } from '../src/sim/fogo_janela';
import { passoNeveCopa, type FolhagemCfg } from '../src/sim/folhagem';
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
