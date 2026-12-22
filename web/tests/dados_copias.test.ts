import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import config from '../vite.config';
import { dadosSemTextos } from '../build/dados_sem_textos';

// `dados/` é a fonte dos parâmetros de design; o jogo importa as cópias de
// `web/src/data/`. As duas têm que ter o mesmo conteúdo JSON.
const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const FONTE = path.join(RAIZ, 'dados');
const COPIA = path.join(RAIZ, 'web/src/data');
// Usado só pela oficina da flora (`tools/flora/`), sem cópia no jogo.
const SO_FONTE = new Set(['flora_especies.json']);

const ler = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));

describe('dados/ e web/src/data/', () => {
  const fontes = fs.readdirSync(FONTE).filter(f => f.endsWith('.json'));
  const copias = fs.readdirSync(COPIA).filter(f => f.endsWith('.json'));

  it('toda cópia do jogo tem fonte em dados/ e vice-versa', () => {
    expect(copias.filter(f => !fontes.includes(f))).toEqual([]);
    expect(fontes.filter(f => !copias.includes(f) && !SO_FONTE.has(f))).toEqual([]);
  });

  it.each(copias.filter(f => fontes.includes(f)))('%s é igual à fonte', nome => {
    expect(ler(path.join(COPIA, nome))).toEqual(ler(path.join(FONTE, nome)));
  });

});

describe('os bundles não levam os textos dos dados (`_leia`)', () => {
  const nomes = (plugins: unknown): string[] => (plugins as Plugin[]).map((p) => p.name);
  const transformar = dadosSemTextos().transform as (codigo: string, id: string) => { code: string } | null;
  const texto = (v: unknown): boolean => v !== null && typeof v === 'object'
    && Object.entries(v).some(([k, w]) => k.startsWith('_') || texto(w));

  it('o build tira os textos no jogo e no Worker', () => {
    const c = config({ command: 'serve', mode: 'production' });
    expect(nomes(c.plugins)).toContain('galapago-dados-sem-textos');
    expect(nomes(c.worker!.plugins!())).toContain('galapago-dados-sem-textos');
  });

  it('de cada JSON sai só o que começa com `_`; asset da oficina passa inteiro', () => {
    const arquivos = [FONTE, COPIA].flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => path.join(d, f)));
    expect(arquivos.length).toBeGreaterThan(40);
    for (const f of arquivos) {
      const r = transformar(fs.readFileSync(f, 'utf8'), f);
      expect(r, f).not.toBeNull();
      const saiu = JSON.parse(r!.code);
      expect(texto(saiu), f).toBe(false);
      // O que ficou está na fonte com o mesmo valor, e nada além dos textos sumiu.
      const semelhante = (a: unknown, b: unknown): boolean => {
        if (a === null || typeof a !== 'object') return Object.is(a, b);
        const chaves = Object.keys(a).filter((k) => !k.startsWith('_'));
        return Array.isArray(a) === Array.isArray(b) && Object.keys(b as object).join('\n') === chaves.join('\n')
          && chaves.every((k) => semelhante((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
      };
      expect(semelhante(ler(f), saiu), f).toBe(true);
    }
    expect(transformar('{"_leia":"x"}', path.join(RAIZ, 'web/public/data/flora.json'))).toBeNull();
  });
});
