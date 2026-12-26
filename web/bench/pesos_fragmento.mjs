// DS44 — o peso de cada programa, para `custo_fragmento.mjs --pesos`.
//
//   node bench/pesos_fragmento.mjs <pasta de --programas> <saida.json>     em `web/`; precisa do `glslangValidator`.
//
// Lê os programas guardados e devolve cada um com uma conta dentro: todo trecho entre desvios soma, quando roda, o peso
// das contas dele (somar e multiplicar 1,8; ler textura 3; `pow` 4…). O peso imita o número de instruções que o compilador
// aberto da Adreno 650 dá ao mesmo texto. É estimativa: serve para comparar lugares e versões, não é tempo.
// Variante: troque no arquivo o texto do programa e confira que a contagem mudou. O desvio que não roda não conta, então
// tirar o que já está desligado não baixa o peso. A água se mexe: menos de ~15 % de diferença nela é ruído.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resumo } from './custo_fragmento.mjs';

const PESO = { pow: 4, exp: 2, log: 2, sqrt: 2, inversesqrt: 2, sin: 3, cos: 3, normalize: 9, length: 6, distance: 9, smoothstep: 6, mix: 3, clamp: 1, min: 1, max: 1, dot: 4, cross: 6, reflect: 9, fract: 2, floor: 1, exp2: 1, log2: 1, step: 2, mod: 4, atan: 12, acos: 8, asin: 8, fwidth: 3, dFdx: 1, dFdy: 1, sign: 2, any: 1, all: 1, lessThan: 3, greaterThan: 3, texture: 3, textureLod: 3, texelFetch: 3, textureGrad: 5 };
const MARCA = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|[A-Za-z_]\w*|\d[\w.]*(?:[eE][+-]?\d+)?|\.\d+\w*|\+\+|--|[-+*/<>=!&|^]=|&&|\|\||<<|>>|\S/g;
const CONTA = new Set(['*', '/', '+', '-', '+=', '-=', '*=', '/=']), COMPARA = new Set(['<', '>', '<=', '>=', '==', '!=', '&&', '||', '?', '&', '|', '>>', '<<']);
const SALTO = new Set(['continue', 'break', 'return']);

/** O texto com `_cAlu += peso;` em cada trecho reto: no começo do bloco e depois de todo ponto que pode ter saltado. */
export function comPeso(fonte) {
  const ts = [...fonte.matchAll(MARCA)].map((m) => [m.index, m[0]]).filter(([, t]) => !/^(\/\/|\/\*|#)/.test(t));
  const pilha = [], parenteses = [], trechos = [];
  let fechou = '';
  const abrirTrecho = (b, pos) => { b.trecho = { pos, k: 0 }; if (b.conta) trechos.push(b.trecho); };
  for (let i = 0; i < ts.length; i++) {
    const [pos, t] = ts[i], antes = ts[i - 1]?.[1] ?? '', depois = ts[i + 1]?.[1], b = pilha.at(-1);
    if (t === '(') parenteses.push(antes);
    else if (t === ')') fechou = parenteses.pop();
    else if (t === '{') {
      const funcao = antes === ')' && !b, corpo = antes === ')' || antes === 'else' || (!!b && [';', '{', '}'].includes(antes));
      const novo = { conta: corpo, laco: antes === ')' && !!b && fechou === 'for', funcao, saltos: new Set(), falta: false };
      abrirTrecho(novo, pos + 1);
      pilha.push(novo);
    } else if (t === '}') {
      const c = pilha.pop(), dono = pilha.at(-1);
      if (!dono) continue;
      if (c.laco) { c.saltos.delete('continue'); c.saltos.delete('break'); }
      if (!c.funcao && c.saltos.size) { for (const s of c.saltos) dono.saltos.add(s); dono.falta = true; }
      if (dono.falta && depois !== undefined && depois !== 'else') { abrirTrecho(dono, pos + 1); dono.falta = false; }
    } else if (b) {
      let k = 0;
      if (CONTA.has(t)) k = t === '/' || t === '/=' ? 2.5 : t === '-' && ['(', ',', '=', 'return', '*'].includes(antes) ? 0 : 1.8;
      else if (COMPARA.has(t)) k = 1;
      else if (Object.hasOwn(PESO, t) && depois === '(') k = PESO[t];
      b.trecho.k += k;
      if (SALTO.has(t)) { b.saltos.add(t); b.falta = true; } else if (t === ';' && b.falta && !parenteses.length && depois !== undefined && depois !== 'else') { abrirTrecho(b, pos + 1); b.falta = false; }
    }
  }
  let s = fonte;
  for (const { pos, k } of trechos.filter((q) => q.k > 0).sort((a, b) => b.pos - a.pos)) s = `${s.slice(0, pos)} _cAlu += ${Math.max(1, Math.round(k))}; ${s.slice(pos)}`;
  return s;
}

if (process.argv[1].endsWith('pesos_fragmento.mjs')) {
  const [, , pasta, saida] = process.argv, r = { frag: {}, vert: {} };
  for (const f of readdirSync(pasta).filter((n) => /\.(frag|vert)$/.test(n))) {
    const tipo = f.slice(-4), fonte = readFileSync(join(pasta, f), 'utf8');
    if (!fonte.includes('#version 300 es')) continue;
    // Só o pré-processador: os `#if` do three mudam o que é bloco.
    r[tipo][resumo(fonte)] = comPeso(execFileSync('glslangValidator', ['-E', '-S', tipo, join(pasta, f)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  }
  writeFileSync(saida, JSON.stringify(r));
}
