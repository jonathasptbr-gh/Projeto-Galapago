/**
 * R14 (operador, 2026-12-17; conceito em `docs/conceito/estilo.md#sombras-de-contato--conceito-fechado-2026-12-17`):
 * a MANCHA DE CONTATO (hoje só a dos cogumelos) e o ABRIGO das plantas
 * (arbusto e moita).
 *
 * A mancha mede a distância ao pé EM RAIOS a partir da borda (`u` =
 * (d − r) / r: 0 na borda, negativo debaixo); a escuridão é
 * `força × (1 − suave(u / alcance))`, desenhada multiplicando a cor da tela,
 * sem passada extra, em três camadas de altura (a grama escurece pela base).
 * Puro e determinístico: os números e as contas da vista estão aqui para os
 * testes.
 *
 * R14b (teste guiado do R14, operador, 2026-12-17): as moitas que ele quer são
 * as da BEIRA de rio e lago — os arbustos do R6 (`beira_plantas`, tipo
 * `arbusto`: cartões cruzados da camada `beira` da grama, sem sombra nenhuma),
 * não a bétula-anã e o salgueiro-anão (ainda fora do mapa). Elas ganham uma
 * sombra do sol feita por uma casca baixa só no passe de sombra
 * (`sombraDasMoitas`) e o abrigo (`moitasDaBeira`, espécie `moita_beira`).
 *
 * R14c (teste guiado TG1, operador, 2026-12-17): **sem mancha de contato**
 * nas plantas — a moita da beira, as baixas sem sombra (mirtilo, morango,
 * cenoura: a vegetação rasteira), as flores e os bichos ficam só com a sombra
 * do sol (a moita da beira somava as duas e ficava com a sombra forte e
 * grande). A malha da mancha por chunk e a dos vivos saíram; a mancha fica só
 * nos cogumelos (aprovada), um disco por cogumelo (`materialPonto`), no
 * padrão A fixo (`MANCHA_PADRAO`; o botão A/B/C/OFF saiu). Ficam aqui os
 * números e as contas que o shader dela segue.
 */
import type { ItemFlora } from '../flora_plano';
import { ESPECIES_F2, malhaDaEspecieF2 } from '../flora_f2';
import type { PlantaBeira } from './beira_plantas';
import { hash2 } from './ruido';
import { TAMANHO_CHUNK } from './campo';
import { moitasDaMataDoRelevo, plantasDaBeiraDoRelevo } from './relevo';

/** Os números da mancha (o padrão segue o junco do B43: força 0,6, alcance 0,9). */
export const MANCHA_CONTATO = {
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

/**
 * A mancha aprovada (o preset A do R14, o do junco): força 0–1 e alcance em
 * raios além da borda. R14c: fixa — o botão MANCHA DE CONTATO saiu.
 */
export const MANCHA_PADRAO = { forca: 0.6, alcance: 0.9 } as const;

/**
 * Raio (u, na escala 1) do pé de cada planta: a meia-largura da malha
 * (`flora_estilo.json`; bétula-anã e salgueiro-anão pelo porte de ~1 u da
 * oficina). Serve ao abrigo e à casca da sombra da moita da beira.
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

/** Uma planta no chão de abrigo: posição, raio (u) e espécie. */
export interface PlantaChao {
  x: number;
  z: number;
  raio: number;
  especie: string;
  /** FL1c: a moita de esconder do meio da mata (a mesma moita da beira, em touceira). */
  mata?: boolean;
}

/**
 * R14b: as moitas da beira (o `arbusto` das plantas da beira) com o ponto no
 * retângulo `[x0, x1) × [z0, z1)` (o chunk): abrigo e sombra do sol.
 */
export function moitasDaBeira(
  plantas: readonly PlantaBeira[], x0: number, z0: number, x1: number, z1: number,
): PlantaChao[] {
  const out: PlantaChao[] = [];
  for (const p of plantas) {
    if (p.tipo !== 'arbusto' || p.x < x0 || p.x >= x1 || p.z < z0 || p.z >= z1) continue;
    out.push({ x: p.x, z: p.z, raio: RAIO_PLANTA.moita_beira * p.escala, especie: 'moita_beira', ...(p.mata ? { mata: true } : {}) });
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

/** As plantas do plano que abrigam (arbustos e moitas, com ou sem sombra do sol). */
export function plantasDeAbrigo(itens: readonly ItemFlora[]): PlantaChao[] {
  const out: PlantaChao[] = [];
  for (const it of itens) {
    const p = plantaDoItem(it);
    if (p && ABRIGA[p.especie]) out.push(p);
  }
  return out;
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
 * por ladrilho em `relevo`, a mesma consulta da grama e da taboa). FL1c: e as
 * moitas de esconder do meio da mata (`moitasDaMataDoRelevo`), POR ÚLTIMO —
 * a casca da sombra delas fica no fim da malha (`moitasDaMataNoChunk` conta
 * quantas; a etapa do TESTE DE GPU corta por ali).
 */
export function moitasDaBeiraDoChunk(cx: number, cz: number, semente: number): PlantaChao[] {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
  const x1 = x0 + TAMANHO_CHUNK, z1 = z0 + TAMANHO_CHUNK;
  return [
    ...moitasDaBeira(plantasDaBeiraDoRelevo(x0, z0, x1, z1, semente), x0, z0, x1, z1),
    ...moitasDaBeira(moitasDaMataDoRelevo(x0, z0, x1, z1, semente), x0, z0, x1, z1),
  ];
}

/** FL1c: quantas moitas da mata o chunk tem (as últimas de `moitasDaBeiraDoChunk`). */
export function moitasDaMataNoChunk(cx: number, cz: number, semente: number): number {
  const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
  return moitasDaMataDoRelevo(x0, z0, x0 + TAMANHO_CHUNK, z0 + TAMANHO_CHUNK, semente).length;
}
