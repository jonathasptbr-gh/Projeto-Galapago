/**
 * Fim das copas de reserva: a copa clássica `Folhas_*` não vai mais ao jogo
 * (`flora.json`/`flora_f1.json` levam só o resumo; as copas em cartões estão em
 * `flora_estilo_copas.json`). Os testes de FORMA da copa medem a copa clássica
 * na própria oficina, que é de onde a T3 e o estilo saem.
 */
import { readFileSync } from 'node:fs';
import especiesJson from '../../dados/flora_especies.json';

// Import dinâmico: a oficina é .mjs sem tipos.
const cli = await import(/* @vite-ignore */ new URL('../../tools/flora/cli.mjs', import.meta.url).href);
const cliF1 = await import(/* @vite-ignore */ new URL('../../tools/flora/cli-f1.mjs', import.meta.url).href);

type Malha = { v: number[]; c: string[]; tri: number; p?: number[]; n?: number[] };
const malhas: Record<string, Malha> = {};
for (const especie of cli.ARVORES as string[]) Object.assign(malhas, cli.generate(especie));
const f1 = cliF1.generateF1(especiesJson);
Object.assign(malhas, f1.meshes);
/** As âncoras cruas (antes de ir à casca), como o jogo as lia antes. */
const ANCORAS_CRUAS: Record<string, unknown> = { 'flora.json': cli.ancorasF0(), 'flora_f1.json': f1.anchors };

/** As copas clássicas completas (`Folhas_*`) da oficina, F0 e F1. */
export const COPAS_CLASSICAS: Readonly<Record<string, Malha>> = Object.fromEntries(
  Object.entries(malhas).filter(([nome]) => nome.startsWith('Folhas_')),
);

/**
 * Um arquivo de `public/data` como era antes do fim das reservas, para os
 * testes de forma: `flora.json`/`flora_f1.json` com a copa clássica completa
 * e as âncoras cruas (o jogo as levava à casca); `flora_estilo.json` com as
 * copas em cartões.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lerComCopas(arquivo: string): any {
  const json = JSON.parse(readFileSync(`public/data/${arquivo}`, 'utf8'));
  if (arquivo === 'flora_estilo.json') {
    const copas = JSON.parse(readFileSync('public/data/flora_estilo_copas.json', 'utf8')).meshes;
    return { ...json, meshes: { ...json.meshes, ...copas } };
  }
  const meshes = { ...json.meshes };
  for (const nome of Object.keys(meshes)) if (COPAS_CLASSICAS[nome]) meshes[nome] = COPAS_CLASSICAS[nome];
  const ancoras = ANCORAS_CRUAS[arquivo];
  return { ...json, meta: { ...json.meta, ...(ancoras ? { ancoras } : {}) }, meshes };
}
