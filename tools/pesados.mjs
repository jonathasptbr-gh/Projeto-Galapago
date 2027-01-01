#!/usr/bin/env node
// Os testes pesados que o lote toca: só o completo os roda, depois de publicar, e o vermelho de lá fecha a trava.
//   node tools/pesados.mjs [--base origin/main]
// Diz quais rodar à mão antes do push, com o comando. O `tools/testes.sh enxuto` o chama no fim.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { alcance, lerTextos, mudado } from './quebra.mjs';

/** O que cabe rodar à mão, em segundos somados dos arquivos: uns 10 min em 4 núcleos. O resto fica para o completo. */
const CABE = 2400;
const TEMPOS = fileURLToPath(new URL('../web/tests/tempos.json', import.meta.url));

/**
 * Os pesados perto do que mudou: o próprio teste, o que importa ou cita o arquivo mudado e, no dado de `dados/`, o que
 * importa quem o lê. `{ perto, longe }`, os do assunto primeiro: quanto menos pesados usam o arquivo mudado, mais do
 * assunto. `longe` é quantos só chegam a ele por outro arquivo.
 */
export function tocados(mudados, textos, tempos) {
  const pesado = f => f.startsWith('web/tests/') && f.slice('web/tests/'.length) in tempos;
  const de = alcance(textos);
  const perto = new Map(), longe = new Set();
  const poe = (t, n) => perto.set(t, Math.min(perto.get(t) ?? Infinity, n));
  for (const f of mudados) {
    if (!textos.has(f)) continue;
    if (pesado(f)) { poe(f, 0); continue; }
    const lotes = de(f).map(l => l.filter(pesado)), passos = f.endsWith('.json') ? 2 : 1;
    const juntos = lotes.slice(0, passos).flat();
    for (const t of juntos) poe(t, juntos.length);
    for (const t of lotes.slice(passos).flat()) longe.add(t);
  }
  const nome = f => f.slice('web/tests/'.length);
  return {
    perto: [...perto].sort(([a, n], [b, m]) => n - m || tempos[nome(a)] - tempos[nome(b)] || (a < b ? -1 : 1)).map(([t]) => nome(t)),
    longe: [...longe].filter(t => !perto.has(t)).length,
  };
}

/** Do começo da lista, os que cabem no teto; sempre ao menos um. */
export function queCabem(perto, tempos, teto = CABE) {
  let soma = 0;
  return perto.filter((t, i) => (soma += tempos[t]) <= teto || i === 0);
}

function principal(args) {
  if (args.length && (args[0] !== '--base' || args.length !== 2)) throw new Error('uso: node tools/pesados.mjs [--base origin/main]');
  const tempos = JSON.parse(fs.readFileSync(TEMPOS, 'utf8'));
  const { perto, longe } = tocados(mudado(args[1] ?? 'origin/main').nomes, lerTextos(), tempos);
  const agora = queCabem(perto, tempos), sobra = perto.length - agora.length + longe;
  const resto = sobra ? ` Outros ${sobra}, menos ligados ao que mudou, ficam para o completo.` : '';
  if (!perto.length) return console.log(`\npesados: o lote não toca nenhum de perto.${resto}`);
  const min = Math.ceil(agora.reduce((s, t) => s + tempos[t], 0) / 4 / 60);
  console.log(`\npesados: o gate não rodou estes ${agora.length}, que tocam o que mudou (~${min} min em 4 núcleos).${resto}`);
  console.log(`Antes de publicar, em web/:\npnpm exec vitest run ${agora.map(t => `tests/${t}`).join(' ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { principal(process.argv.slice(2)); } catch (e) { console.error(`pesados: ${e.message}`); process.exitCode = 2; }
}
