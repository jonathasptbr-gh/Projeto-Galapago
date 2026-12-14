/**
 * RV-B B5: no GLSL ES, `pow(x, y)` é indefinido para x < 0 (e para x = 0 com
 * y ≤ 0) e `sqrt`/`log`/`log2` para argumento negativo. Onde o compilador troca
 * `pow` por `exp2(y·log2 x)` (ANGLE/Metal, drivers móveis), sai NaN. Este
 * guardião varre o GLSL embutido nos `.ts` de `src/` e exige que a base de
 * cada `pow`/`sqrt`/`log`/`log2` seja visivelmente não negativa: um `max`,
 * `clamp`, `abs`, `min(..., abs(...))`, ou um nome da lista abaixo, cujo
 * domínio está justificado no comentário.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../src/', import.meta.url).pathname;

/** Bases simples cuja definição garante x ≥ 0 (conferidas à mão). */
const SEGURAS = new Set([
  'h', // ceu_view: max(dot(...), 0.0)
  'windH', // world/world_gen: clamp(..., 0.0, 1.0)
  'rH', // resposta_altura: max(altura, 0.05)
  'pendL', // pendulo: max(aPendulo.y, 0.1)
  'plantaFrac', // flora_vento: clamp(..., 0.0, 1.0)
  'plantaAltura', // flora_vento: max(..., 0.05)
  'beiraAltura', // grama_view: 1.0 ou max(..., 0.05)
  'uv.y', // atributo de UV da malha, em [0, 1]
  // agua_relevo_view: soma de quadrados (≥ 0,5 com w0 em [0, 1])
  'w0 * w0 + (1.0 - w0) * (1.0 - w0)',
]);

/** Prefixos de expressão que já limitam o domínio. */
const PREFIXOS_SEGUROS = [/^max\(/, /^clamp\(/, /^abs\(/, /^min\(1\.0,\s*abs\(/];

/** `1.0 - X·Y` com X e Y limitados a [0, 0,95] (a curvatura da grama pisada). */
const UM_MENOS_QUADRADO_LIMITADO = /^1\.0 - (\w+) \* \1$/;

function arquivos(dir: string): string[] {
  const out: string[] = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) out.push(...arquivos(p));
    else if (nome.endsWith('.ts') && !nome.endsWith('.test.ts')) out.push(p);
  }
  return out;
}

/** Primeiro argumento da chamada que começa em `abre` (índice do '('). */
function primeiroArgumento(texto: string, abre: number): string {
  let nivel = 0;
  for (let i = abre; i < texto.length; i++) {
    const c = texto[i];
    if (c === '(') nivel++;
    else if (c === ')') {
      nivel--;
      if (nivel === 0) return texto.slice(abre + 1, i).trim();
    } else if (c === ',' && nivel === 1) return texto.slice(abre + 1, i).trim();
  }
  return texto.slice(abre + 1).trim();
}

/** As chamadas GLSL de domínio restrito (sem `Math.` nem `console.`). */
export function chamadasDeDominio(fonte: string): { fn: string; base: string; linha: number }[] {
  // Comentários (TS e GLSL) saem, preservando as quebras de linha.
  const texto = fonte
    .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, '');
  const out: { fn: string; base: string; linha: number }[] = [];
  const re = /(?<![\w.$])(pow|sqrt|log2|log)\s*\(/g;
  for (let m = re.exec(texto); m; m = re.exec(texto)) {
    const abre = m.index + m[0].length - 1;
    out.push({
      fn: m[1],
      base: primeiroArgumento(texto, abre),
      linha: texto.slice(0, m.index).split('\n').length,
    });
  }
  return out;
}

export function baseSegura(base: string): boolean {
  const b = base.replace(/\s+/g, ' ');
  if (SEGURAS.has(b)) return true;
  if (PREFIXOS_SEGUROS.some((r) => r.test(b))) return true;
  // `1.0 - clamp(...)`/`1.0 - max(...)` só é seguro se o termo for ≤ 1.
  if (/^1\.0 - clamp\(.*, 0\.0, 1\.0\)$/.test(b)) return true;
  const q = UM_MENOS_QUADRADO_LIMITADO.exec(b);
  if (q && /DB$/.test(q[1])) return true;
  return false;
}

describe('B5: GLSL sem pow/sqrt/log de base negativa', () => {
  it('o guardião reconhece a forma que quebrava a espuma da beira', () => {
    const antigo = 'float m = exp(-pow((dMargem - vaivem) / 0.035, 2.0)) * 0.3;';
    const [c] = chamadasDeDominio(antigo);
    expect(c.fn).toBe('pow');
    expect(baseSegura(c.base)).toBe(false);
    expect(chamadasDeDominio('Math.pow(a, 2); Math.sqrt(b); console.log(c)')).toEqual([]);
  });

  it('nenhuma base de domínio restrito fica sem limite nos shaders do jogo', () => {
    const ruins: string[] = [];
    for (const arq of arquivos(SRC)) {
      for (const c of chamadasDeDominio(readFileSync(arq, 'utf8'))) {
        if (!baseSegura(c.base)) ruins.push(`${arq.slice(SRC.length)}:${c.linha} ${c.fn}(${c.base})`);
      }
    }
    expect(ruins).toEqual([]);
  });
});
