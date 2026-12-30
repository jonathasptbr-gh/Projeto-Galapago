#!/usr/bin/env node
// Protótipo do guardião do padrão de sistema.  node guardiao.mjs [raiz] [--contra <commit>] [--lista REGRA]
import fs from 'node:fs';
import path from 'node:path';
import { REGRAS, linhasDeCodigo, medir } from './regras.mjs';
import { arvore, comparar, licencas, mensagens, raizDoLote, regua } from './divida.mjs';

const args = process.argv.slice(2), opcao = n => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
const contra = opcao('--contra'), lista = opcao('--lista'), raiz = path.resolve(args[0] ?? '/home/user/Projeto-Galapago');
/**
 * O tamanho do main.ts em linhas de código. Número escrito porque tem folga: régua móvel com folga cresceria um pouco por
 * lote para sempre. As sessões que mexem no main.ts são em série, então ele não dá conflito.
 */
export const CENTRAL_LINHAS = +(process.env.CENTRAL_LINHAS ?? 4150), FOLGA = 150;
const { carregar } = await import(`${raiz}/tools/codigo.mjs`).catch(() => import('/home/user/Projeto-Galapago/tools/codigo.mjs'));

const t0 = performance.now(), agora = carregar(raiz), t1 = performance.now();
const { achados, erros } = medir(agora), t2 = performance.now();
if (lista) { for (const x of achados.filter(x => x.regra === lista)) console.log(`${x.arquivo}:${x.linha} ${x.chave}`); process.exit(); }
// Duas réguas, vale a mais apertada: a última estável (o vermelho não a move) e, antes do push, o main de onde o lote saiu.
const eras = [...new Set(contra ? [contra] : [regua(raiz), raizDoLote(raiz)].filter(Boolean))].map(base => {
  const era = medir(arvore(raiz, base, ['web/src', 'web/tests', 'dados'], f => /\.ts$|^dados\/.+\.json$/.test(f)));
  return { base, ...comparar(era.achados, achados, REGRAS, { ...licencas(mensagens(raiz, base)), novaLiga: x => !era.ligas.has(`${x.arquivo}>${x.chave}`) }) };
}), t3 = performance.now();
const r = eras.reduce((a, b) => b.erros.length > a.erros.length ? b : a), { base } = r;
const linhas = linhasDeCodigo(fs.readFileSync(path.join(raiz, 'web/src/main.ts'), 'utf8'));
if (linhas > CENTRAL_LINHAS) erros.push({ regra: 'CENTRAL', arquivo: 'web/src/main.ts', linha: 1, mensagem: `${linhas} linhas de código, teto ${CENTRAL_LINHAS}: leve a regra nova (ou a função que cresceu) ao sistema dono` });
if (linhas < CENTRAL_LINHAS - FOLGA) erros.push({ regra: 'CENTRAL', arquivo: 'tools/codigo.mjs', linha: 1, mensagem: `o main.ts encolheu para ${linhas} linhas de código: baixe CENTRAL_LINHAS para ${Math.ceil((linhas + 50) / 10) * 10}` });
erros.push(...r.erros);
for (const e of r.avisos) console.warn(`aviso (revert): ${e.arquivo}:${e.linha}: [${e.regra}] ${e.mensagem}`);
for (const e of erros) console.error(`${e.arquivo}:${e.linha}: [${e.regra}] ${e.mensagem}`);
console.log(`padrão: ${erros.length} erro(s); main.ts ${linhas} linhas de código; dívida contra ${base}: ${r.placar.join(', ')}`);
if (process.env.TEMPO) console.log(`ms: ler ${t1 - t0 | 0}, medir ${t2 - t1 | 0}, régua ${t3 - t2 | 0}`);
process.exitCode = erros.length ? 1 : 0;
