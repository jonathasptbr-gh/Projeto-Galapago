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
    expect(destaque(null, null, null, null)).toBe('Não deu para medir');
    expect(destaque(30, 30, 30, 30)).toBe('Nem 60: ficou em 30');
    expect(tudo(30, 30, 30, 30)).not.toContain('segurando em 60');
    expect(destaque(60, 60, 60, 60)).toBe('Nada passou de 60');
    expect(tudo(60, 60, 60, 60)).toContain('segurando em 60');
    expect(destaque(30, 60, 60, 60)).toBe('Nada passou de 60');
    expect(tudo(30, 60, 60, 60)).toContain('Em parte da medida nem 60 saiu');
    // Um pouco acima de 60 é o ruído do relógio; 72 já é outra taxa de tela.
    expect(destaque(62, 62, 62, 62)).toBe('Nada passou de 60');
    expect(destaque(72, 72, 72, 72)).toBe('A página já vai a 72');
    expect(destaque(30, 40, 30, 30)).toBe('Nem 60: ficou em 40');
    expect(destaque(60, 60, null, null)).toBe('O que foi medido não passou de 60');
    expect(tudo(60, 120, 60, 120)).toContain('uma tela de 120 por segundo');
    expect(tudo(120, 60, 120, 60)).toContain('não prende o jogo em 60');
    for (const fps of [[120, 60, 60, 60], [120, 60, null, 60], [60, 60, 120, 60]]) expect(tudo(...fps)).not.toContain('não prende o jogo em 60');
  });

  it('em toda combinação das quatro fases, só afirma o que mediu, com o número da fase certa', () => {
    // Cada fase com um número só dela: o destaque que citasse a errada apareceria.
    const altos = [90, 100, 110, 120], casos: (number | null)[][] = [[]];
    for (const alto of altos) casos.splice(0, casos.length, ...casos.flatMap((c) => [null, 30, 60, alto].map((v) => [...c, v])));
    expect(casos).toHaveLength(256);
    /** Sem tocar, com o dedo → a frase. */
    const FRASE: Record<string, string> = {
      'sim sim': 'passa de 60 com e sem o dedo na tela', 'sim não': 'passa de 60 sem tocar, mas não com o dedo na tela', 'sim ?': 'passa de 60 sem tocar',
      'não sim': 'só passa de 60 com o dedo na tela', 'não não': 'não passa de 60', 'não ?': 'não passa de 60 sem tocar',
      '? sim': 'passa de 60 com o dedo na tela', '? não': 'não passa de 60 com o dedo na tela',
    };
    const v = (f: number | null): string => (f === null ? '?' : f > 60 ? 'sim' : 'não');
    for (const fps of casos) {
      const [p, w, pd, wd] = fps, { destaque: d, linhas } = respostaDoTeto(medidas(...fps))[0], nome = String(fps.map((f) => f ?? '-'));
      const vazias = fps.filter((f) => f === null).length;
      expect(linhas.some((l) => l.includes('Faltou medir')), nome).toBe(vazias > 0 && vazias < 4);
      const na = linhas.find((l) => l.startsWith('Na página')), fora = linhas.find((l) => l.startsWith('Fora da página'));
      if (!fps.some((f) => f !== null && f > 60)) { expect([na, fora, /vai a/.test(d!)], nome).toEqual([undefined, undefined, false]); continue; }
      expect(na, nome).toBe(p === null && pd === null ? undefined : `Na página, onde o jogo desenha hoje, ${FRASE[`${v(p)} ${v(pd)}`]}.`);
      expect(fora, nome).toBe(w === null && wd === null ? undefined : `Fora da página (num Worker), ${FRASE[`${v(w)} ${v(wd)}`]}.`);
      const daPagina = Math.max(p ?? 0, pd ?? 0), doWorker = Math.max(w ?? 0, wd ?? 0);
      const quer = v(p) === 'sim' ? `${v(pd) === 'não' ? 'Sem tocar, a página vai' : 'A página já vai'} a ${daPagina}`
        : v(pd) === 'sim' ? `Com o dedo na tela, a página vai a ${pd}`
          : `${p !== null && pd !== null ? 'Só fora da página passa de 60: vai' : 'Fora da página vai'} a ${doWorker}`;
      expect(d, nome).toBe(quer);
    }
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
