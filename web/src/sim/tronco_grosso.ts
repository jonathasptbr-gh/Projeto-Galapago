/**
 * TRONCO DAS F1 NA MEDIDA (T1, 2026-12-14) — as árvores F1 da oficina têm o
 * tronco fino (carvalho de 5 u com ~11 cm de diâmetro): o tronco caído do
 * chão lia maior que qualquer árvore viva. Aqui o pé do tronco engrossa por
 * regra, ao carregar o asset (o `flora_f1.json` congelado não muda): cada
 * vértice abaixo de `yc` (a base da copa × `ENGROSSA_ATE`) se afasta do eixo
 * `(G − 1) · s · min(r, MIOLO_TRONCO)`, `s` indo de 1 no chão a 0 em `yc`
 * (suave): o miolo fica G vezes mais grosso e a raiz aberta só acompanha. Acima
 * disso — a copa, os galhos altos, as âncoras dos frutos — nada muda.
 *
 * Puro (sem `three`): o plano, o Worker e os testes leem o mesmo número.
 */

/** Quanto o pé do tronco engrossa (G) por espécie F1; ausente = 1. */
export const ENGROSSA_TRONCO: Readonly<Record<string, number>> = {
  Carvalho: 2.0,
  Castanheiro: 2.0,
  Macieira: 1.6,
  Cerejeira: 1.6,
  // A mata antiga (`flora.json`) também tinha o tronco fino (~17 cm).
  Mata: 1.5,
};
/** Até que fração da base da copa o tronco engrossa. */
export const ENGROSSA_ATE = 0.85;
/** Raio do miolo do tronco (unidades da malha): o que passa disso (raízes, galhos) só se desloca. */
export const MIOLO_TRONCO = 0.16;

interface MalhaV {
  v: number[];
}

function suave(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** A malha de tronco com o pé engrossado (cópia; `yc` em unidades da malha). */
export function engrossarTronco<M extends MalhaV>(m: M, fator: number, yc: number): M {
  if (!(fator > 1) || !(yc > 0)) return m;
  const v = m.v.slice();
  for (let i = 0; i < v.length; i += 3) {
    const s = 1 - suave(v[i + 1] / yc);
    if (s <= 0) continue;
    // Só o miolo engrossa: o ponto anda para fora (fator − 1) × min(r, miolo),
    // então a raiz aberta do pé se afasta junto, sem esticar o dobro.
    const r = Math.hypot(v[i], v[i + 2]);
    if (!(r > 1e-6)) continue;
    const k = (r + (fator - 1) * s * Math.min(r, MIOLO_TRONCO)) / r;
    v[i] *= k;
    v[i + 2] *= k;
  }
  return { ...m, v };
}

/**
 * As malhas com o tronco engrossado (as F1 e a mata antiga, pela tabela): `Troncos_<Espécie>_<n>` usa a base
 * da copa pareada `Folhas_<Espécie>_<n>` (o menor Y dela).
 */
export function engrossarTroncosF1<M extends MalhaV>(meshes: Record<string, M>): Record<string, M> {
  const out: Record<string, M> = { ...meshes };
  for (const nome of Object.keys(meshes)) {
    const m = /^Troncos_([A-Za-z]+)_(\d+)$/.exec(nome);
    if (!m) continue;
    const fator = ENGROSSA_TRONCO[m[1]];
    const copa = meshes[`Folhas_${m[1]}_${m[2]}`];
    if (!fator || !copa) continue;
    let y0 = Infinity;
    for (let i = 1; i < copa.v.length; i += 3) y0 = Math.min(y0, copa.v[i]);
    out[nome] = engrossarTronco(meshes[nome], fator, y0 * ENGROSSA_ATE);
  }
  return out;
}
