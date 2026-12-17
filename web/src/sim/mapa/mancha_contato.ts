/**
 * R14 (operador, 2026-12-17; conceito em `docs/conceito/estilo.md#sombras-de-contato--conceito-fechado-2026-12-17`):
 * a MANCHA DE CONTATO das plantas baixas sem sombra do sol e o ABRIGO das
 * plantas (arbusto e moita).
 *
 * Mancha: só as plantas da F2 com `sombra: false` (mirtilo, morango,
 * cenoura-selvagem; bétula-anã e salgueiro-anão quando o GL3 as puser no
 * mapa). Quem projeta sombra do sol (os arbustos com `sombra: true`, o
 * sub-bosque e a samambaia) fica só com ela. A técnica é a da faixa do junco
 * (B40): uma malha por chunk, montada no worker, desenhada multiplicando a
 * cor da tela, sem passada extra.
 *
 * O campo de cada vértice é a distância à planta mais perto, MEDIDA EM RAIOS
 * da planta a partir da borda dela (`u` = (d − r) / r: 0 na borda, negativo
 * debaixo dela), unida por um mínimo suave entre as plantas: no aglomerado
 * o vale entre duas plantas perto fica escuro, e a moita vira uma mancha só.
 * A escuridão é `força × (1 − suave(u / alcance))`; força e alcance são
 * uniforms (presets A/B/C em ⚙, sem refazer a malha).
 *
 * Puro e determinístico: o worker monta a malha (`manchaDoChunk`) e a vista
 * a desenha; os números e as contas da vista estão aqui para os testes.
 *
 * R14b (teste guiado do R14, operador, 2026-12-17): as moitas que ele quer são
 * as da BEIRA de rio e lago — os arbustos do R6 (`beira_plantas`, tipo
 * `arbusto`: cartões cruzados da camada `beira` da grama, sem sombra nenhuma),
 * não a bétula-anã e o salgueiro-anão (ainda fora do mapa). Elas ganham a
 * mancha (`moitasDaBeira`, espécie `moita_beira`) e uma sombra do sol feita
 * por uma casca baixa só no passe de sombra (`sombraDasMoitas`). A mancha
 * passa a ler por cima da grama: a camada de cima sobe acima das pontas e leva
 * a maior parte da escuridão (`pesos`), oca debaixo da planta (`oco`), e as
 * alturas acompanham a grama alta da beira (`grama`, a CB2).
 */
import type { ItemFlora } from '../flora_plano';
import { ESPECIES_F2, malhaDaEspecieF2 } from '../flora_f2';
import type { PlantaBeira } from './beira_plantas';
import { hash2 } from './ruido';
import { CRESCE_LONGE, CRESCE_MAX, CRESCE_PERTO } from './grama_chunk';
import { TAMANHO_CHUNK } from './campo';
import { plantasDaBeiraDoRelevo } from './relevo';

/** Os números da mancha (o padrão segue o junco do B43: força 0,6, alcance 0,9). */
export const MANCHA_CONTATO = {
  /** Passo da grade (u). */
  passo: 0.25,
  /**
   * R14b: passo da grade das plantas grandes (raio ≥ `raioGrande`, as moitas
   * da beira): a mancha delas é larga e lisa, e no passo fino a janela da beira
   * (266 moitas) pedia ~57 mil triângulos.
   */
  passoGrande: 0.5,
  raioGrande: 0.45,
  /**
   * Suavidade do mínimo suave entre plantas (em raios): o vale entre duas
   * plantas perto escurece. A F2 põe no máximo uma planta por célula, então a
   * moita mais fechada tem as plantas a ~1 u: com 0,9 elas viram uma mancha só,
   * e a 1,5 u ou mais seguem separadas.
   */
  suave: 0.9,
  /** `u` acima do qual o vértice não escurece em nenhum preset (alcance máximo × difusa). */
  teto: 1.6,
  /** Quanto a mancha anda para o lado oposto ao sol, em raios da planta, com sol cheio. */
  desvio: 0.45,
  /** Sem sol (céu fechado, noite): a força cai a esta fração… */
  forcaSemSol: 0.6,
  /** …e o alcance cresce este tanto (mais difusa). */
  alcanceSemSol: 1.25,
  /**
   * Alturas (u acima do chão, na grama de altura 1) das três camadas da
   * malha: cada uma escurece o que está ABAIXO dela (o teste de
   * profundidade), então o chão leva as três e a lâmina da grama e a flor
   * escurecem a partir da base. R14b: a de cima fica ACIMA das pontas do
   * tapete (o cartão tem ~0,27 u e o tufo 0,14–0,42 u com a altura 0,8 do
   * estilo); no R14 ela ficava a 0,32 u, com um terço da escuridão, e a ponta
   * da grama, que é o que a câmera alta vê, escurecia no máximo 26 %.
   */
  camadas: [0.03, 0.18, 0.42],
  /**
   * R14b: a parte da escuridão (expoente) de cada camada, da de baixo para a
   * de cima; somam 1, então o chão continua com a escuridão inteira. A de
   * cima leva a maior parte: é a que a câmera vê por cima da grama.
   */
  pesos: [0.15, 0.25, 0.6],
  /**
   * R14b: a camada de cima é oca debaixo da planta (de 0 em `oco[0]` a
   * inteira em `oco[1]`, em raios): a planta, que fica abaixo dela, não
   * escurece por cima; a escuridão fica em volta do pé e entre as plantas.
   */
  oco: [-0.75, -0.25],
} as const;

/** Floats por vértice da malha: x, y (chão), z, u (distância em raios), raio (u), altura da grama (×). */
export const FLOATS_MANCHA = 6;

/**
 * R14b: a casca da sombra do sol da moita da beira (só no passe de sombra,
 * `sombraDasMoitas`). A moita é um molho de 5–7 cartões em pé de 1,0–1,4 u ×
 * escala, num anel de até 0,48 u, e não projetava sombra nenhuma; a casca é um
 * domo baixo e irregular: `raio` × o raio da moita no meio (a SOMBRA DO
 * ARBUSTO do R14 abriu 1,3× pelo mesmo motivo: a sombra passa do pé e assenta
 * na grama em volta) e `altura` × a escala.
 */
export const SOMBRA_MOITA = {
  lados: 7,
  raio: 1.25,
  altura: 1.05,
  /** Quanto cada vértice do anel varia (± fração do raio): o contorno não é um círculo. */
  irregular: 0.18,
} as const;

/** Triângulos da casca de uma moita: base→meio, meio→ombro (2 por lado cada) e o topo (1 por lado). */
export const TRIANGULOS_SOMBRA_MOITA = SOMBRA_MOITA.lados * 5;

/** Os presets do botão MANCHA DE CONTATO (força 0–1, alcance em raios além da borda). */
export const PRESETS_MANCHA = [
  { nome: 'A', forca: 0.6, alcance: 0.9 },
  { nome: 'B', forca: 0.75, alcance: 0.9 },
  { nome: 'C', forca: 0.6, alcance: 1.2 },
  { nome: 'OFF', forca: 0, alcance: 0.9 },
] as const;
export type NomePresetMancha = (typeof PRESETS_MANCHA)[number]['nome'];

/**
 * Raio (u, na escala 1) do pé de cada planta: a meia-largura da malha
 * (`flora_estilo.json`; bétula-anã e salgueiro-anão pelo porte de ~1 u da
 * oficina). Serve à mancha e ao abrigo.
 */
export const RAIO_PLANTA: Readonly<Record<string, number>> = {
  amora: 1.3,
  framboesa: 0.49,
  rosa_mosqueta: 0.8,
  azevinho: 0.64,
  mirtilo: 0.27,
  morango: 0.2,
  cenoura: 0.16,
  betula_ana: 0.5,
  salgueiro_anao: 0.5,
  sub_bosque: 0.66,
  // A samambaia abre as frondes finas até ~1,1 u; o miolo que esconde é menor.
  samambaia: 0.75,
  // R14b: a moita da beira (cartões de 0,8–1,1 u num anel de até 0,48 u): o miolo fechado.
  moita_beira: 0.75,
};

/**
 * Plantas que abrigam (esconder-se, E4b-2; a microfauna, E3d): os arbustos
 * (com sombra do sol) e a moita baixa e fechada. O morango e o salgueiro-anão
 * são rente ao chão, e a cenoura é uma haste: não escondem.
 */
export const ABRIGA: Readonly<Record<string, boolean>> = {
  amora: true, framboesa: true, rosa_mosqueta: true, azevinho: true, sub_bosque: true, samambaia: true,
  mirtilo: true, betula_ana: true,
  // R14b: a moita da beira (1–1,7 u de altura) esconde como o arbusto.
  moita_beira: true,
  morango: false, cenoura: false, salgueiro_anao: false,
};

/** As espécies sem sombra do sol que entram na mancha (a regra é o `sombra: false` da F2). */
export const BAIXAS_SEM_SOMBRA: readonly string[] = [
  ...ESPECIES_F2.filter((e) => !e.sombra).map((e) => e.chave),
  // GL3 (ainda fora do mapa do jogo): já com a regra, para quando entrarem.
  'betula_ana', 'salgueiro_anao',
];

/** Uma planta no chão: posição, raio (u) e se tem mancha ou abrigo. */
export interface PlantaChao {
  x: number;
  z: number;
  raio: number;
  especie: string;
  /** R14b: a altura da grama em volta (× a do campo; a da beira cresce até `CRESCE_MAX`). Ausente: 1. */
  grama?: number;
}

/**
 * R14b: a altura da grama (×) a `longe` u da linha d'água — a conta da CB2
 * (`grama_chunk.crescer`) sem o ruído, o banco e o trilho: ×`CRESCE_MAX` a
 * `CRESCE_PERTO` u da água até ×1 a `CRESCE_LONGE` u.
 */
export function gramaDaBeira(longe: number): number {
  const t = Math.min(1, Math.max(0, (longe - CRESCE_PERTO) / (CRESCE_LONGE - CRESCE_PERTO)));
  return CRESCE_MAX + (1 - CRESCE_MAX) * t * t * (3 - 2 * t);
}

/**
 * R14b: as moitas da beira (o `arbusto` das plantas da beira) com o ponto no
 * retângulo `[x0, x1) × [z0, z1)` (o chunk): mancha, abrigo e sombra do sol.
 */
export function moitasDaBeira(
  plantas: readonly PlantaBeira[], x0: number, z0: number, x1: number, z1: number,
): PlantaChao[] {
  const out: PlantaChao[] = [];
  for (const p of plantas) {
    if (p.tipo !== 'arbusto' || p.x < x0 || p.x >= x1 || p.z < z0 || p.z >= z1) continue;
    out.push({
      x: p.x, z: p.z, raio: RAIO_PLANTA.moita_beira * p.escala, especie: 'moita_beira',
      grama: gramaDaBeira(p.longe ?? CRESCE_LONGE),
    });
  }
  return out;
}

/** A espécie de um item do plano (F2 pela malha; o sub-bosque e a samambaia pelo tipo), ou `null`. */
export function especieDoItem(it: Pick<ItemFlora, 'tipo' | 'malha'>): string | null {
  if (it.tipo === 'sub_bosque') return 'sub_bosque';
  if (it.tipo === 'samambaia') return 'samambaia';
  if (it.tipo !== 'arbusto') return null;
  for (const e of ESPECIES_F2) if (malhaDaEspecieF2(e) === it.malha) return e.chave;
  // As das faixas frias (GL3) seguem o nome `Frio_<Malha>_0`.
  if (/Betula_ana/.test(it.malha)) return 'betula_ana';
  if (/Salgueiro_anao/.test(it.malha)) return 'salgueiro_anao';
  return null;
}

function plantaDoItem(it: ItemFlora): PlantaChao | null {
  const especie = especieDoItem(it);
  if (!especie) return null;
  const r = (RAIO_PLANTA[especie] ?? 0.3) * Math.max(it.escala[0], it.escala[2]);
  return { x: it.x, z: it.z, raio: r, especie };
}

/**
 * As plantas do plano que ganham mancha: só as baixas SEM sombra do sol (o
 * item com `sombra: true` nunca entra, nem que a espécie esteja na lista).
 */
export function plantasComMancha(itens: readonly ItemFlora[]): PlantaChao[] {
  const out: PlantaChao[] = [];
  for (const it of itens) {
    if (it.sombra) continue;
    const p = plantaDoItem(it);
    if (p && BAIXAS_SEM_SOMBRA.includes(p.especie)) out.push(p);
  }
  return out;
}

/** As plantas do plano que abrigam (arbustos e moitas, com ou sem sombra do sol). */
export function plantasDeAbrigo(itens: readonly ItemFlora[]): PlantaChao[] {
  const out: PlantaChao[] = [];
  for (const it of itens) {
    const p = plantaDoItem(it);
    if (p && ABRIGA[p.especie]) out.push(p);
  }
  return out;
}

/**
 * O campo da mancha no ponto: `u` (distância em raios além da borda, unida
 * pelo mínimo suave) e o raio médio das plantas que pesam ali (para o desvio
 * do sol). `u = Infinity` sem planta perto.
 */
export function campoDaMancha(plantas: readonly PlantaChao[], x: number, z: number): { u: number; raio: number; grama: number } {
  const k = MANCHA_CONTATO.suave;
  let soma = 0;
  let somaR = 0;
  let somaG = 0;
  let uMin = Infinity;
  for (const p of plantas) {
    const d = Math.hypot(x - p.x, z - p.z);
    const u = (d - p.raio) / p.raio;
    if (u > MANCHA_CONTATO.teto + 4 * k) continue;
    if (u < uMin) uMin = u;
  }
  if (!Number.isFinite(uMin)) return { u: Infinity, raio: 0, grama: 1 };
  // Mínimo suave em torno do menor (estável): u = uMin − k·ln Σ exp(−(u_i − uMin)/k).
  for (const p of plantas) {
    const d = Math.hypot(x - p.x, z - p.z);
    const u = (d - p.raio) / p.raio;
    if (u > MANCHA_CONTATO.teto + 4 * k) continue;
    const w = Math.exp(-(u - uMin) / k);
    soma += w;
    somaR += w * p.raio;
    somaG += w * (p.grama ?? 1);
  }
  return { u: uMin - k * Math.log(soma), raio: somaR / soma, grama: somaG / soma };
}

/** 0–1: o quanto `u` escurece com o alcance dado (1 na borda e debaixo da planta, 0 em `alcance`). */
export function escuroDoCampo(u: number, alcance: number): number {
  if (!Number.isFinite(u)) return 0;
  const t = Math.min(1, Math.max(0, u / Math.max(1e-6, alcance)));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * O sol na mancha: com `sol` (0–1; 0 no céu fechado e à noite) a força, o
 * alcance e o desvio para o lado oposto ao sol (em raios). Sem sol a mancha
 * volta ao pé, mais fraca e mais difusa — nunca some.
 */
export function manchaComSol(preset: { forca: number; alcance: number }, sol: number): { forca: number; alcance: number; desvio: number } {
  const s = Math.min(1, Math.max(0, sol));
  const M = MANCHA_CONTATO;
  return {
    forca: preset.forca * (M.forcaSemSol + (1 - M.forcaSemSol) * s),
    alcance: preset.alcance * (M.alcanceSemSol + (1 - M.alcanceSemSol) * s),
    desvio: M.desvio * s,
  };
}

/**
 * A escuridão (0–1) no chão em (x, z) — a mesma conta da tela: a mancha é
 * puxada `desvio × raio` no rumo `(dirX, dirZ)` (o oposto do sol), então o
 * ponto lê o campo de volta desse tanto.
 */
export function escuroDaMancha(
  plantas: readonly PlantaChao[], x: number, z: number,
  preset: { forca: number; alcance: number }, sol: number, dirX = 0, dirZ = 0,
): number {
  const m = manchaComSol(preset, sol);
  const n = Math.hypot(dirX, dirZ);
  // O desvio usa o raio do lugar de origem (aproximado pelo do ponto: a malha anda inteira).
  const { raio } = campoDaMancha(plantas, x, z);
  const passo = n > 1e-6 ? (m.desvio * raio) / n : 0;
  const { u } = campoDaMancha(plantas, x - dirX * passo, z - dirZ * passo);
  return m.forca * escuroDoCampo(u, m.alcance);
}

/** R14b: o quanto da parte dela a camada de cima leva em `u` (0 debaixo do miolo da planta, 1 fora). */
export function ocoDaCamadaDeCima(u: number): number {
  const [a, b] = MANCHA_CONTATO.oco;
  const t = Math.min(1, Math.max(0, (u - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * O expoente da camada `i` (0 = a de baixo): a parte dela da escuridão; a de
 * cima com o oco debaixo da planta. O shader faz a mesma conta.
 */
export function pesoDaCamada(i: number, u: number): number {
  const M = MANCHA_CONTATO;
  return M.pesos[i] * (i === M.camadas.length - 1 ? ocoDaCamadaDeCima(u) : 1);
}

/**
 * A grama e a flor dentro da mancha escurecem a partir da base: a camada `i`
 * leva `1 − (1 − escuro)^peso_i` e escurece o que está abaixo dela, então à
 * altura `h` (u acima do chão) a escuridão é a das camadas acima. As alturas
 * crescem com a grama (`grama`, × a do campo); `u` é o campo no ponto (o oco
 * da camada de cima debaixo da planta).
 */
export function escuroNaAltura(escuro: number, h: number, grama = 1, u = Infinity): number {
  const e = Math.min(1, Math.max(0, escuro));
  let expoente = 0;
  MANCHA_CONTATO.camadas.forEach((c, i) => {
    if (h < c * grama) expoente += pesoDaCamada(i, u);
  });
  return 1 - Math.pow(1 - e, expoente);
}

/**
 * A malha da mancha das `plantas` (as do chunk; a malha passa da divisa o
 * que a mancha pede): triângulos soltos, `FLOATS_MANCHA` por vértice, só nas
 * células com algum vértice abaixo do `teto`. `undefined` sem planta.
 */
export function manchaDasPlantas(
  plantas: readonly PlantaChao[], alturaChao: (x: number, z: number) => number, p: number = MANCHA_CONTATO.passo,
): Float32Array | undefined {
  if (!plantas.length) return undefined;
  const M = MANCHA_CONTATO;
  // Alcance de cada planta: o teto, a borda e a folga do desvio do sol.
  const fora = (r: number): number => r * (1 + M.teto + M.desvio) + p;
  let i0 = Infinity, k0 = Infinity, i1 = -Infinity, k1 = -Infinity;
  for (const q of plantas) {
    const f = fora(q.raio);
    i0 = Math.min(i0, Math.floor((q.x - f) / p));
    i1 = Math.max(i1, Math.ceil((q.x + f) / p));
    k0 = Math.min(k0, Math.floor((q.z - f) / p));
    k1 = Math.max(k1, Math.ceil((q.z + f) / p));
  }
  const ni = i1 - i0 + 1, nk = k1 - k0 + 1;
  const u = new Float32Array(ni * nk).fill(Infinity);
  const raio = new Float32Array(ni * nk);
  const grama = new Float32Array(ni * nk);
  // Só os vértices perto de alguma planta (a caixa de cada uma).
  const perto: PlantaChao[] = [];
  for (let k = 0; k < nk; k++) {
    for (let i = 0; i < ni; i++) {
      const x = (i0 + i) * p, z = (k0 + k) * p;
      perto.length = 0;
      for (const q of plantas) {
        const f = fora(q.raio);
        if (Math.abs(x - q.x) <= f && Math.abs(z - q.z) <= f) perto.push(q);
      }
      if (!perto.length) continue;
      const c = campoDaMancha(perto, x, z);
      u[k * ni + i] = c.u;
      raio[k * ni + i] = c.raio;
      grama[k * ni + i] = c.grama;
    }
  }
  const util = (v: number): boolean => u[v] < M.teto;
  const tri: number[] = [];
  const alturas = new Map<number, number>();
  const poe = (v: number, rCel: number, gCel: number): void => {
    const i = v % ni, k = (v - i) / ni;
    const x = (i0 + i) * p, z = (k0 + k) * p;
    let y = alturas.get(v);
    if (y === undefined) {
      y = alturaChao(x, z);
      alturas.set(v, y);
    }
    tri.push(x, y, z, Math.min(u[v], M.teto + 0.4), raio[v] > 0 ? raio[v] : rCel, grama[v] > 0 ? grama[v] : gCel);
  };
  for (let k = 0; k + 1 < nk; k++) {
    for (let i = 0; i + 1 < ni; i++) {
      const a = k * ni + i, b = a + 1, c = a + ni, d = c + 1;
      if (!(util(a) || util(b) || util(c) || util(d))) continue;
      // O vértice sem planta perto herda o raio e a grama da célula (o desvio e as camadas andam juntos).
      const rCel = Math.max(raio[a], raio[b], raio[c], raio[d]);
      const gCel = Math.max(grama[a], grama[b], grama[c], grama[d], 1);
      for (const v of [a, c, b, b, c, d]) poe(v, rCel, gCel);
    }
  }
  return tri.length ? Float32Array.from(tri) : undefined;
}

/**
 * A malha da mancha de um plano de flora (o do chunk); `extras` são plantas
 * de fora do plano (R14b: as moitas da beira, que moram na grama).
 */
export function manchaDoPlano(
  itens: readonly ItemFlora[], alturaChao: (x: number, z: number) => number, extras: readonly PlantaChao[] = [],
): Float32Array | undefined {
  const todas = [...plantasComMancha(itens), ...extras];
  // R14b: as grandes numa grade mais larga (as duas malhas se somam onde se tocam).
  const grandes = todas.filter((p) => p.raio >= MANCHA_CONTATO.raioGrande);
  const pequenas = todas.filter((p) => p.raio < MANCHA_CONTATO.raioGrande);
  const a = manchaDasPlantas(pequenas, alturaChao);
  const b = manchaDasPlantas(grandes, alturaChao, MANCHA_CONTATO.passoGrande);
  if (!a || !b) return a ?? b;
  const out = new Float32Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

/**
 * R14b: a casca da sombra do sol das moitas da beira (triângulos soltos, x y z
 * por vértice, coordenadas do mundo): um domo baixo por moita — o anel da base
 * (0,7 do raio, rente ao chão), o do meio (o raio inteiro a 45 % da altura), o
 * ombro (0,55 do raio a 85 %) e o topo —, com o contorno irregular pelo hash da
 * posição. Vai só ao passe de sombra (a vista a põe fora da câmera).
 * `undefined` sem moita.
 */
export function sombraDasMoitas(
  moitas: readonly PlantaChao[], alturaChao: (x: number, z: number) => number,
): Float32Array | undefined {
  const S = SOMBRA_MOITA;
  const n = S.lados;
  const out = new Float32Array(moitas.length * TRIANGULOS_SOMBRA_MOITA * 9);
  let o = 0;
  const v = (x: number, y: number, z: number): void => {
    out[o++] = x; out[o++] = y; out[o++] = z;
  };
  for (const m of moitas) {
    const y0 = alturaChao(m.x, m.z);
    // O raio da moita é 0,75 × a escala: a altura sai da escala.
    const escala = m.raio / RAIO_PLANTA.moita_beira;
    const R = m.raio * S.raio, H = S.altura * escala;
    const qx = Math.floor(m.x * 16), qz = Math.floor(m.z * 16);
    const a0 = hash2(qx, qz, 9301) * Math.PI * 2;
    const anel = (f: number, h: number, sal: number): [number, number, number][] => {
      const pts: [number, number, number][] = [];
      for (let j = 0; j < n; j++) {
        const a = a0 + (j / n) * Math.PI * 2;
        const r = R * f * (1 + S.irregular * (2 * hash2(qx + j, qz - j, sal) - 1));
        pts.push([m.x + Math.cos(a) * r, y0 + h, m.z + Math.sin(a) * r]);
      }
      return pts;
    };
    const base = anel(0.7, 0.04, 9302), meio = anel(1, 0.45 * H, 9303), ombro = anel(0.55, 0.85 * H, 9304);
    const topo: [number, number, number] = [m.x, y0 + H, m.z];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      for (const [b, c] of [[base, meio], [meio, ombro]]) {
        v(...b[j]); v(...c[j]); v(...b[k]);
        v(...b[k]); v(...c[j]); v(...c[k]);
      }
      v(...ombro[j]); v(...topo); v(...ombro[k]);
    }
  }
  return moitas.length ? out : undefined;
}

/**
 * 0–1: o quanto (x, z) é abrigo de planta — 1 debaixo da planta (até 0,8 do
 * raio), 0 a 1,15 raio do centro. A consulta de esconder-se soma esta fonte
 * à copa, à caída e ao junco.
 */
export function abrigoDePlantasEm(plantas: readonly PlantaChao[], x: number, z: number): number {
  let melhor = 0;
  for (const q of plantas) {
    const d = Math.hypot(x - q.x, z - q.z);
    if (d >= q.raio * 1.15) continue;
    const t = Math.min(1, Math.max(0, (d - q.raio * 0.8) / (q.raio * 0.35)));
    const v = 1 - t * t * (3 - 2 * t);
    if (v > melhor) melhor = v;
  }
  return melhor;
}

/** A planta de abrigo mais perto de (x, z) até `raio` u (o centro dela), ou `null`. */
export function abrigoMaisPerto(plantas: readonly PlantaChao[], x: number, z: number, raio: number): PlantaChao | null {
  let melhor: PlantaChao | null = null;
  let dMin = raio;
  for (const q of plantas) {
    const d = Math.hypot(x - q.x, z - q.z);
    if (d <= dMin) {
      dMin = d;
      melhor = q;
    }
  }
  return melhor;
}

/**
 * R14b: as moitas da beira do chunk `(cx, cz)` (as plantas da beira guardadas
 * por ladrilho em `relevo`, a mesma consulta da grama e da taboa).
 */
export function moitasDaBeiraDoChunk(cx: number, cz: number, semente: number): PlantaChao[] {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
  const x1 = x0 + TAMANHO_CHUNK, z1 = z0 + TAMANHO_CHUNK;
  return moitasDaBeira(plantasDaBeiraDoRelevo(x0, z0, x1, z1, semente), x0, z0, x1, z1);
}
