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
  Pereira: 1.6,
  // A mata antiga (`flora.json`) também tinha o tronco fino (~17 cm).
  Mata: 1.5,
};
/** Até que fração da base da copa o tronco engrossa. */
export const ENGROSSA_ATE = 0.85;
/** Raio do miolo do tronco (unidades da malha): o que passa disso (raízes, galhos) só se desloca. */
export const MIOLO_TRONCO = 0.16;

interface MalhaV {
  v: number[];
  /** O menor Y da copa resumida (fim das copas de reserva: a copa clássica vai sem vértices). */
  y0?: number;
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
    let y0 = copa.y0 ?? Infinity;
    for (let i = 1; i < copa.v.length; i += 3) y0 = Math.min(y0, copa.v[i]);
    out[nome] = engrossarTronco(meshes[nome], fator, y0 * ENGROSSA_ATE);
  }
  return out;
}

/**
 * PÉ ENTERRADO (B20, L10, print do operador) — com o pé engrossado, a raiz
 * aberta da base ficava toda acima do chão. A árvore desce no chão uma fração
 * (`ENTERRA_PE`) da altura do pé da malha: a raiz some em parte e a base
 * alargada continua visível. A altura do pé é medida na malha (puro): a
 * primeira altura em que o maior raio do corte horizontal cai a
 * `PE_ESTREITA` do raio no chão. Malha sem pé aberto (conífera)
 * usa `PE_SEM_RAIZ`.
 */
export const ENTERRA_PE = 0.5;
export const PE_ESTREITA = 0.55;
export const PE_SEM_RAIZ = 0.16;
const PE_MAX = 1.0;

/** Maior raio dos lados dos triângulos que cruzam a altura `y`. */
function raioNoCorte(v: ArrayLike<number>, y: number): number {
  let r = 0;
  for (let t = 0; t + 8 < v.length; t += 9) {
    for (let e = 0; e < 3; e++) {
      const a = t + e * 3, b = t + ((e + 1) % 3) * 3;
      const ya = v[a + 1], yb = v[b + 1];
      if ((ya - y) * (yb - y) > 0 || ya === yb) continue;
      const f = (y - ya) / (yb - ya);
      const x = v[a] + (v[b] - v[a]) * f, z = v[a + 2] + (v[b + 2] - v[a + 2]) * f;
      r = Math.max(r, Math.hypot(x, z));
    }
  }
  return r;
}

/** Altura do pé (unidades da malha) e raio da raiz no chão. */
export function peDaMalha(v: ArrayLike<number>): { altura: number; raio: number } {
  const raio = raioNoCorte(v, 0.02);
  if (!(raio > 0)) return { altura: PE_SEM_RAIZ, raio: 0 };
  for (let y = 0.05; y <= PE_MAX + 1e-9; y += 0.05) {
    if (raioNoCorte(v, y) <= PE_ESTREITA * raio) return { altura: Math.max(PE_SEM_RAIZ, y), raio };
  }
  return { altura: PE_SEM_RAIZ, raio };
}

/**
 * ENCAIXE DA COPA (T2b) — onde o fuste termina e os galhos abrem: a primeira
 * altura acima do pé em que o maior raio do corte horizontal passa de
 * `ENCAIXE_ABRE` × o raio mais estreito do fuste abaixo dela. A árvore da
 * beira curva só até aqui (ou até a base da copa, o que for mais alto:
 * `sim/flora_plano`); acima, tronco e copa ficam de pé. Sem abertura, o topo.
 * `pe`: a altura do pé, de quem já mediu a malha (`peDaMalha`).
 */
export const ENCAIXE_ABRE = 1.4;

export function encaixeDaMalha(v: ArrayLike<number>, pe = peDaMalha(v).altura): number {
  let y1 = -Infinity;
  for (let i = 1; i < v.length; i += 3) y1 = Math.max(y1, v[i]);
  if (!Number.isFinite(y1)) return 0;
  let estreito = Infinity;
  for (let y = pe; y <= y1; y += 0.05) {
    const r = raioNoCorte(v, y);
    if (!(r > 0)) continue;
    if (r > ENCAIXE_ABRE * estreito) return y;
    estreito = Math.min(estreito, r);
  }
  return y1;
}
