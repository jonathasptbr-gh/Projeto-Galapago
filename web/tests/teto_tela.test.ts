import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FASES_DO_TETO, medirFase, naEscalaDaPagina, respostaDoTeto, taxaDaTela, type MedidaDoTeto, type Trecho } from '../src/sim/teto_tela';

/** Quadros a `fps` entre `de` e `ate` (ms). */
const a = (fps: number, de: number, ate: number): number[] => Array.from({ length: Math.floor(((ate - de) * fps) / 1000) }, (_, i) => de + (i * 1000) / fps);
/** As quatro medidas, na ordem das fases; `null`: sem medida. */
const medidas = (...fps: (number | null)[]): MedidaDoTeto[] => FASES_DO_TETO.map(({ id }, i) =>
  fps[i] === null ? medirFase(id, [], [], 'faltou o dedo na tela') : medirFase(id, a(fps[i]!, 0, 4000), [[0, 4000]]));
const destaque = (...fps: (number | null)[]): string => respostaDoTeto(medidas(...fps))[0].destaque!;
const tudo = (...fps: (number | null)[]): string => respostaDoTeto(medidas(...fps)).flatMap((s) => [s.titulo, s.destaque ?? '', ...s.linhas]).join('\n');

describe('TETO DA TELA — a conta', () => {
  it('só conta os quadros de dentro dos trechos, e o buraco entre dois não vira intervalo', () => {
    // 60 antes do dedo, 120 com ele, em dois toques.
    const tempos = [...a(60, 0, 1000), ...a(120, 1000, 3000), ...a(60, 3000, 5000), ...a(120, 5000, 7000)];
    const trechos: Trecho[] = [[1000, 3000], [5000, 7000]];
    const m = medirFase('pagina_dedo', tempos, trechos);
    expect(m).toMatchObject({ quadros: 480, s: 4, fps: 120, ritmo: 120, aviso: null });
  });

  it('o quadro perdido baixa a média, e não o ritmo da tela', () => {
    const m = medirFase('pagina', a(120, 0, 4000).filter((_, i) => i % 10 !== 0), [[0, 4000]]);
    expect(m.fps).toBe(108);
    expect(m.ritmo).toBe(120);
  });

  it('com poucos quadros não há número, e o aviso diz por quê', () => {
    expect(medirFase('worker', a(60, 0, 200), [[0, 4000]])).toMatchObject({ fps: null, ritmo: null, aviso: 'o navegador quase não entregou quadros' });
    expect(medirFase('worker', [], [], 'o Worker não abriu').aviso).toBe('o Worker não abriu');
  });

  it('o Worker conta desde o nascimento dele: na escala da página, os quadros caem no trecho', () => {
    // O Worker nasceu 60 s depois da página (com o celular dormindo no meio, a hora de parede não os alinharia).
    const m = medirFase('worker', naEscalaDaPagina(a(120, 500, 4500), 4500, 64_500), [[60_500, 64_500]]);
    expect(m).toMatchObject({ fps: 120, ritmo: 120 });
  });

  it('a taxa da tela é a comum mais perto do maior ritmo', () => {
    expect(taxaDaTela(medidas(60, 117, 60, 60))).toBe(120);
    expect(taxaDaTela(medidas(59.8, 60, null, null))).toBe(60);
    expect(taxaDaTela(medidas(105, 60, 60, 60))).toBe(105);
    expect(taxaDaTela(medidas(null, null, null, null))).toBeNull();
  });
});

describe('TETO DA TELA — a resposta', () => {
  it('diz o que cada combinação quer dizer', () => {
    expect(destaque(60, 120, 60, 120)).toBe('Só fora da página passa de 60: vai a 120');
    expect(destaque(120, 120, 120, 120)).toBe('A página já vai a 120');
    expect(destaque(60, 60, 120, 60)).toBe('Com o dedo na tela, a página vai a 120');
    expect(tudo(60, 60, 120, 60)).toContain('não ajudou');
    expect(tudo(60, 60, 120, 120)).toContain('Fora da página (num Worker) é igual');
    expect(destaque(60, 60, 60, 60)).toBe('Nada passou de 60');
    expect(destaque(null, null, null, null)).toBe('Não deu para medir');
    expect(tudo(60, 60, 60, 120)).toContain('mas só com o dedo na tela');
    expect(destaque(60, 120, 120, 120)).toBe('Com o dedo na tela, a página vai a 120');
    expect(tudo(60, 120, 120, 120)).toContain('passa de 60 também sem tocar: vai a 120');
    expect(destaque(30, 30, 30, 30)).toBe('Nem 60: ficou em 30');
    expect(tudo(30, 30, 30, 30)).not.toContain('segurando em 60');
    expect(tudo(60, 120, 60, 120)).not.toContain('mas só com o dedo na tela');
    expect(tudo(60, 120, 60, 120)).toContain('uma tela de 120 por segundo');
  });

  it('do que não mediu não afirma nada, e diz o que faltou', () => {
    for (let i = 0; i < 16; i++) {
      for (const alto of [60, 120]) {
        const fps = [0, 1, 2, 3].map((k) => (i & (1 << k) ? null : alto)), texto = respostaDoTeto(medidas(...fps))[0];
        expect([texto.destaque, ...texto.linhas].join().includes('Faltou medir'), String(fps)).toBe(i > 0 && i < 15);
      }
    }
    // A página sem tocar não foi medida: não se diz que ela fica em 60, nem que só o Worker passa.
    expect(tudo(null, 120, 120, 120)).not.toContain('Sem tocar, ela fica');
    expect(destaque(null, 120, 60, 120)).toBe('Fora da página vai a 120');
    expect(tudo(60, null, null, 120)).not.toContain('mas só com o dedo');
    expect(destaque(60, 60, null, null)).toBe('O que foi medido não passou de 60');
  });

  it('o sinal de economia só aparece quando nada passa de 60, e é forte quando nem 60 saem', () => {
    const presa = tudo(60, 60, 60, 60), solta = tudo(60, 120, 60, 120), fraca = tudo(30, 30, 30, 30);
    expect(presa).toContain('Desligue e meça de novo');
    expect(presa).not.toContain('sinal forte');
    expect(solta).toContain('sem sinal de economia de bateria');
    expect(solta).not.toContain('Desligue e meça de novo');
    expect(fraca).toContain('sinal forte de economia de bateria');
  });

  it('traz as quatro medidas, e a que faltou diz por quê', () => {
    const quadros = respostaDoTeto(medidas(60, 120, null, 119.6))[1].linhas;
    expect(quadros).toEqual(['na página, sem tocar: 60', 'fora da página, sem tocar: 120', 'na página, com o dedo na tela: sem medida (faltou o dedo na tela)', 'fora da página, com o dedo na tela: 120']);
  });
});

describe('TETO DA TELA — o botão', () => {
  it('mora em MEDIÇÃO E TESTES e pede para desligar a economia de bateria', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const grupo = html.slice(html.indexOf('MEDIÇÃO E TESTES</summary>')).split('</details>')[0];
    expect(grupo).toMatch(/<button id="tetoDaTela">[^<]+<\/button>\s*<div class="dica">[^<]*DESLIGUE A ECONOMIA DE BATERIA/);
  });
});
