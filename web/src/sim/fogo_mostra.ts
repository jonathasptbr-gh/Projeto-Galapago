/**
 * FOGO EM CADA PLANTA (o momento do TELEPORTE): perto dela, uma célula de cada combustível, longe umas das outras, para se ver a altura da
 * chama de cada um. Só escolhe; quem acende é o sistema do fogo.
 */
import type { Fogo } from './fogo';
import { ABRIGO_DE_PEDRA, type PlantaChao } from './mapa/mancha_contato';

export const COMBUSTIVEIS = ['grama baixa', 'grama alta', 'arbusto', 'árvore'] as const;
export type Combustivel = (typeof COMBUSTIVEIS)[number];
/** Entre que distâncias dela (m), e quanto um fogo fica do outro. */
const DE = 4.5, ATE = 15, ENTRE = 5;
/** A grama baixa e a alta (m): fora disto não serve de exemplo. */
const BAIXA = 0.34, ALTA = 0.55;

type Ponto = { readonly x: number; readonly z: number };
/** Onde acender cada um (metros de mundo); falta o que não há por perto. */
export function lugaresDeCadaPlanta(f: Pick<Fogo, 'largura' | 'altura' | 'origem' | 'carga' | 'resta' | 'calor'>, ela: Ponto, plantas: readonly PlantaChao[], grama: (x: number, z: number) => number): Map<Combustivel, Ponto> {
  const postos = new Map<Combustivel, Ponto>(), [ox, oz] = f.origem;
  const inteira = (camada: 'capim' | 'arbusto' | 'arvore', x: number, z: number): boolean => {
    const a = Math.floor(x) - ox, b = Math.floor(z) - oz, i = b * f.largura + a;
    return a > 0 && b > 0 && a < f.largura - 1 && b < f.altura - 1 && f.calor[i] <= 0 && f.carga[camada][i] > 0 && f.resta[camada][i] > 0.9 * f.carga[camada][i];
  };
  const longe = (p: Ponto): boolean => { const d = Math.hypot(p.x - ela.x, p.z - ela.z); return d >= DE && d <= ATE && [...postos.values()].every((q) => Math.hypot(p.x - q.x, p.z - q.z) >= ENTRE); };
  /** O de menor nota entre os que servem. */
  const por = (nome: Combustivel, l: readonly Ponto[], nota: (p: Ponto) => number): void => {
    let melhor: Ponto | null = null, n = Infinity;
    for (const p of l) { const v = nota(p); if (v < n && longe(p)) { melhor = p; n = v; } }
    if (melhor) postos.set(nome, melhor);
  };
  const dela = (p: Ponto): number => Math.hypot(p.x - ela.x, p.z - ela.z), celulas: Ponto[] = [];
  for (let dz = -ATE; dz <= ATE; dz++) for (let dx = -ATE; dx <= ATE; dx++) celulas.push({ x: Math.floor(ela.x) + dx + 0.5, z: Math.floor(ela.z) + dz + 0.5 });
  const arbustos = plantas.filter((p) => p.especie !== ABRIGO_DE_PEDRA && p.especie !== 'moita_beira' && inteira('arbusto', p.x, p.z));
  por('árvore', celulas.filter((p) => inteira('arvore', p.x, p.z)), dela);
  por('arbusto', arbustos, dela);
  const so = celulas.filter((p) => inteira('capim', p.x, p.z) && !inteira('arvore', p.x, p.z) && arbustos.every((a) => Math.hypot(a.x - p.x, a.z - p.z) > a.raio + 1)), alta = new Map(so.map((p) => [p, grama(p.x, p.z)]));
  por('grama alta', so.filter((p) => alta.get(p)! >= ALTA), (p) => -alta.get(p)!);
  por('grama baixa', so.filter((p) => alta.get(p)! > 0 && alta.get(p)! <= BAIXA), dela);
  return postos;
}
