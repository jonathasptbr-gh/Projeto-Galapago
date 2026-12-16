import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { recolherGrupos } from '../src/painel_opcoes';

describe('categorias do painel de opções', () => {
  it('recolhe todas, abertas ou não', () => {
    const grupos = [{ open: true }, { open: false }, { open: true }];
    recolherGrupos(grupos);
    expect(grupos.every((g) => !g.open)).toBe(true);
  });

  it('nenhuma categoria nasce aberta no index.html', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const grupos = html.match(/<details[^>]*>/g) ?? [];
    expect(grupos.length).toBeGreaterThan(0);
    for (const g of grupos) expect(g).not.toMatch(/\bopen\b/);
  });
});
