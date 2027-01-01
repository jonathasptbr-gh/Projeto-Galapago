/**
 * Fogo da JANELA (P27, 2026-12-04): monta a grade de fogo (`fogo.ts`) a partir
 * do mapa 80×80, da vegetação e dos selos de relevo, e decide o raio da
 * tempestade seca. Puro: sem DOM, `three` nem `Math.random`.
 *
 * - Ficha de cada célula: o bioma da G2 (`biomas[z][x]`; água fixa = sem
 *   combustível), a árvore da célula (espécie de `vegetacao.arvores`) e o
 *   sub-bosque (bioma com chão vegetado).
 * - Cratera e aterro deixam terra exposta: a célula perde o combustível de vez
 *   (aceiro), como a planta que o fundo da cratera já perde.
 */

import {
  type FichaCombustivel,
  Fogo,
  biomaFogoDoRotulo,
  cfgFogoMesclada,
  fichaDaCelulaMesclada,
} from './fogo';
import type { MapaGerado } from './mapa/janela';
import type { VegetacaoMapa } from './mapa/vegetacao';
import { ABRIGO_DE_PEDRA, abrigoDePlantasEm, type PlantaChao } from './mapa/mancha_contato';
import { coberturaDaSerra, umidoEm, urzeNaSerra } from './mapa/serra';
import { type EdicaoRelevo, contribuicao, crateras, fundoDeCratera } from './mapa/edicao_relevo';
import estiloJson from '../../../dados/estilo.json';
import fogoJson from '../../../dados/fogo.json';
import { type ParamsEstiloGrama, estiloQuente, estiloRala, estiloTerra } from './grama_estilo';
import { COPA_NO_AR } from './cobertura_copa';
import { clamp01, smoothstep, sorteDoLugar, type Rng } from './rng';

/** A partir deste rebaixo/aterro (unidades) a célula é terra exposta. */
export const TERRA_EXPOSTA = 0.12;

/** Os cantos da célula: a árvore dela pode estar em qualquer ponto. */
const CANTOS = [[0, 0], [1, 0], [0, 1], [1, 1]] as const;

/** Biomas com sub-bosque (o mesmo critério de `planejarFlora`). */
const COM_SUB_BOSQUE = new Set(['floresta', 'planicie', 'margem', 'pantano']);

/** A célula de serra (sem água) é de capim ou de urze? */
const CHARNECA = 1, URZAL = 2;
/**
 * DS20: por célula da janela, `CHARNECA`, `URZAL` ou 0 (o resto); `undefined`
 * sem serra. O Worker a manda pronta: a cobertura lê as pedras da serra, que a
 * frio custam dezenas de ms.
 */
export function serraDoFogo({ origem, largura, altura, semente, biomas, celulas }: Pick<MapaGerado, 'origem' | 'largura' | 'altura' | 'semente' | 'biomas' | 'celulas'>): Uint8Array | undefined {
  let out: Uint8Array | undefined;
  for (let z = 0; z < altura; z++) for (let x = 0; x < largura; x++) {
    if (biomas[z]?.[x] !== 'montanha' || celulas[z]?.[x] === '~') continue;
    out ??= new Uint8Array(largura * altura);
    const cx = origem[0] + x + 0.5, cz = origem[1] + z + 0.5, c = coberturaDaSerra(cx, cz, semente, 0);
    if (c.peso > 0.5 && c.grama > 0.5) out[z * largura + x] = urzeNaSerra(cx, cz, semente) > 0.5 ? URZAL : CHARNECA;
  }
  return out;
}

/** As manchas quentes e frias do capim e as clareiras de terra que o chão pinta. */
const CHAO: ParamsEstiloGrama = { manchaEscala: estiloJson.chao.mancha_escala, terraEscala: estiloJson.chao.terra_escala, terraLimiar: estiloJson.chao.terra_limiar };
/** Quanto (0 a 1) o ponto é clareira de terra, sem capim. */
const naClareira = (x: number, z: number): number => estiloTerra(x, z, CHAO);
/** Quanto (0 a 1) a clareira tira dos fios ali: só no miolo dela o chão fica limpo. */
export const semFios = (x: number, z: number): number => estiloRala(x, z, CHAO);
/** Raio (células) da mata em volta e o da baixada, e a fundura (níveis do mapa) em que ela vale inteira. */
const RAIO_MATA = 4, RAIO_BAIXADA = 9, FUNDURA = 0.8;
/** Até onde (células) a água, a margem e o banhado deixam o mato verde. */
const RAIO_AGUA = 6;

/** A média de `v` num quadrado de meio lado `raio` em volta de cada célula. Junto da borda o quadrado encolhe por igual, para o declive não virar baixada. */
function mediaEmVolta(v: Float32Array, L: number, A: number, raio: number): Float32Array {
  const soma = new Float64Array((L + 1) * (A + 1)), out = new Float32Array(L * A);
  for (let z = 0; z < A; z++) for (let x = 0, linha = 0; x < L; x++) {
    linha += v[z * L + x];
    soma[(z + 1) * (L + 1) + x + 1] = soma[z * (L + 1) + x + 1] + linha;
  }
  for (let z = 0; z < A; z++) for (let x = 0; x < L; x++) {
    const rx = Math.min(raio, x, L - 1 - x), rz = Math.min(raio, z, A - 1 - z), x0 = x - rx, x1 = x + rx + 1, z0 = (z - rz) * (L + 1), z1 = (z + rz + 1) * (L + 1);
    out[z * L + x] = (soma[z1 + x1] - soma[z0 + x1] - soma[z1 + x0] + soma[z0 + x0]) / ((x1 - x0) * (2 * rz + 1));
  }
  return out;
}

/**
 * O verdor de cada célula (0..1), do que o mundo já sabe: a sombra da copa, a mata fechada (quanto do chão em volta tem copa),
 * a baixada (quanto o chão fica abaixo do que o cerca; na serra, a dobra úmida), a água por perto e a mancha fria do capim, que se vê na cor.
 * Cada um segura até o seu valor em `seco`, e eles se juntam. A clareira de terra (1) segura tudo. O Worker o manda pronto: são ~12 ms no Node.
 */
export function verdorDaJanela({ origem: [ox, oz], largura: L, altura: A, semente, biomas, celulas, alturas }: MapaGerado, vegetacao: VegetacaoMapa | null): Float32Array {
  const { seco } = fogoJson, sombra = new Float32Array(L * A), coberto = new Float32Array(L * A), chao = new Float32Array(L * A), terra = new Float32Array(L * A), molhado = new Float32Array(L * A);
  for (const a of vegetacao?.arvores ?? []) {
    const raio = a.raio * COPA_NO_AR * (a.largura ?? 1), cx = a.x - ox, cz = a.z - oz;
    for (let z = Math.max(0, Math.floor(cz - raio)); z <= Math.min(A - 1, cz + raio); z++) for (let x = Math.max(0, Math.floor(cx - raio)); x <= Math.min(L - 1, cx + raio); x++) {
      const i = z * L + x, d = Math.hypot(x + 0.5 - cx, z + 0.5 - cz) / raio;
      if (d >= 1) continue;
      sombra[i] = Math.max(sombra[i], Math.min(1, 2 * (1 - d)));
      coberto[i] = 1;
    }
  }
  for (let z = 0; z < A; z++) for (let x = 0; x < L; x++) {
    const i = z * L + x, bioma = biomas[z]?.[x];
    // A água não tem nível de chão: não entra na média.
    terra[i] = Number(celulas[z]?.[x] !== '~');
    chao[i] = terra[i] * (alturas?.[z]?.[x] ?? 0);
    molhado[i] = Number(celulas[z]?.[x] === '~' || bioma === 'margem' || bioma === 'pantano');
  }
  const mata = mediaEmVolta(coberto, L, A, RAIO_MATA), agua = mediaEmVolta(molhado, L, A, RAIO_AGUA);
  const nivel = (raio: number): Float32Array => { const h = mediaEmVolta(chao, L, A, raio), ha = mediaEmVolta(terra, L, A, raio); return h.map((v, i) => (ha[i] > 0 ? v / ha[i] : 0)); };
  const aqui = nivel(2), volta = nivel(RAIO_BAIXADA);
  return sombra.map((s, i) => {
    const x = i % L, z = Math.floor(i / L), wx = ox + x + 0.5, wz = oz + z + 0.5, naSerra = biomas[z]?.[x] === 'montanha';
    if (!naSerra && naClareira(wx, wz) > 0.5) return 1;
    const baixada = Math.max(clamp01((volta[i] - aqui[i]) / FUNDURA), naSerra ? umidoEm(wx, wz, semente) : 0);
    return 1 - (1 - seco.copa * s) * (1 - seco.mata * mata[i]) * (1 - seco.baixada * baixada) * (1 - seco.agua * clamp01(2 * agua[i])) * (1 - seco.capim_frio * (1 - estiloQuente(wx, wz, CHAO)));
  });
}

/**
 * Grade de fogo da janela, com as fichas de combustível de cada célula. A
 * ficha só depende de (bioma, espécie, sub-bosque): umas poucas dezenas por
 * janela, gravadas uma vez, com a configuração mesclada uma vez e sem objeto
 * por célula (L7: 3–3,5 → ~1 ms no Node; 7–11 ms no aparelho na `prep_extras`).
 */
export function fogoDaJanela(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa | null,
  edicoes: readonly EdicaoRelevo[] = [],
  cfg: unknown = {},
  serra: Uint8Array | undefined = serraDoFogo(mapa),
  verdor: Float32Array = verdorDaJanela(mapa, vegetacao),
): Fogo {
  const fogo = new Fogo(mapa.largura, mapa.altura, mapa.origem, mapa.semente, cfg);
  const L = mapa.largura;
  // A espécie da última árvore de cada célula.
  const arvores: Array<string | undefined> = new Array(L * mapa.altura);
  for (const a of vegetacao?.arvores ?? []) {
    const lx = Math.floor(a.x) - mapa.origem[0], lz = Math.floor(a.z) - mapa.origem[1];
    if (lx < 0 || lz < 0 || lx >= L || lz >= mapa.altura) continue;
    arvores[lz * L + lx] = a.especie;
  }
  const c = cfgFogoMesclada(cfg);
  // Ficha gravada por (bioma, espécie, sub-bosque); sem árvore, por rótulo do mapa.
  const porChave = new Map<string, FichaCombustivel>();
  const ficha = (bioma: ReturnType<typeof biomaFogoDoRotulo>, arvore: string | null, subBosque: boolean): FichaCombustivel => {
    const chave = `${bioma}|${arvore ?? ''}|${subBosque ? 1 : 0}`;
    let f = porChave.get(chave);
    if (!f) porChave.set(chave, (f = Fogo.fichaGravada(fichaDaCelulaMesclada(bioma, arvore, subBosque, c))));
    return f;
  };
  const semArvore = new Map<string, FichaCombustivel>();
  const fichaAgua = (): FichaCombustivel => ficha('agua', null, false);
  for (let z = 0; z < mapa.altura; z++) {
    const linhaBioma = mapa.biomas[z];
    const linhaCel = mapa.celulas[z];
    for (let x = 0; x < L; x++) {
      const i = z * L + x;
      const rotulo = linhaBioma?.[x] ?? 'planicie';
      const agua = rotulo === 'oceano' || linhaCel?.[x] === '~';
      let f: FichaCombustivel;
      if (agua) {
        f = fichaAgua();
      } else {
        const arvore = arvores[i];
        if (serra?.[i]) {
          // Na serra, a urze: lenhosa e seca, queima mais e demora mais a voltar que o capim em volta.
          f = ficha(serra[i] === URZAL ? 'urzal' : 'charneca', arvore ?? null, false);
        } else if (arvore !== undefined) {
          f = ficha(biomaFogoDoRotulo(rotulo), arvore, COM_SUB_BOSQUE.has(rotulo));
        } else {
          let g = semArvore.get(rotulo);
          if (!g) semArvore.set(rotulo, (g = ficha(biomaFogoDoRotulo(rotulo), null, COM_SUB_BOSQUE.has(rotulo))));
          f = g;
        }
      }
      fogo.definirIndice(i, f);
    }
  }
  fogo.verdor.set(verdor);
  for (const e of edicoes) aplicarSeloAoFogo(fogo, e, edicoes);
  return fogo;
}

/**
 * O selo de relevo tira o combustível das células que viram terra exposta: por
 * ele só, ou pelo rebaixo somado das crateras de `todas` (o chão sem planta).
 */
export function aplicarSeloAoFogo(fogo: Fogo, e: EdicaoRelevo, todas: readonly EdicaoRelevo[] = [e]): number {
  // Só as que alcançam este selo: a janela com muitas crateras aplica uma por uma.
  const crs = crateras(todas).filter((c) => Math.hypot(c.x - e.x, c.z - e.z) < c.raio + e.raio + 3);
  const [ox, oz] = fogo.origem;
  const r = Math.ceil(e.raio) + 1;
  let n = 0;
  for (let z = Math.floor(e.z) - r; z <= Math.floor(e.z) + r; z++) {
    for (let x = Math.floor(e.x) - r; x <= Math.floor(e.x) + r; x++) {
      const c = { x: x - ox, y: z - oz };
      if (!fogo.dentro(c)) continue;
      if (Math.abs(contribuicao(e, x + 0.5, z + 0.5)) < TERRA_EXPOSTA && !fundoDeCratera(crs, x + 0.5, z + 0.5)) continue;
      // A planta só sai no fundo da cratera; no aterro e na beira ela fica de pé.
      fogo.removerCombustivel(c, true, CANTOS.some(([i, k]) => !fundoDeCratera(crs, x + i, z + k)));
      n++;
    }
  }
  return n;
}

/**
 * A moita de cartões (`moita_beira`, da beira e da mata) com pé em `(x, z)`
 * perdeu metade da altura no fogo? Ela encurta com o capim do lugar.
 */
export function moitaQueimada(fogo: Fogo, x: number, z: number): boolean {
  return fogo.capimQueimadoEm(x, z) > 0.5;
}

/**
 * Quanto (0..1) da planta miúda em `(x, z)` — a flor e a folhagem da rasteira —
 * o fogo deixou. Ela queima com o capim do lugar e volta com a rebrota dele,
 * cada uma no seu ponto. A flor da grama faz a mesma conta no shader (`queima_grama`).
 */
export function miudaDePe(fogo: Fogo, x: number, z: number): number {
  const q = fogo.nAtivos ? fogo.capimQueimadoEm(x, z) : 0;
  if (q <= 0) return 1;
  const sorte = 0.6 * sorteDoLugar(x, z);
  return smoothstep(sorte + 0.1, sorte + 0.4, 1 - q);
}

/** O fogo levou a planta de abrigo? A moita de cartões vai com o capim; as outras, com o arbusto da célula. */
export function plantaQueimada(fogo: Fogo, p: Pick<PlantaChao, 'x' | 'z' | 'especie'>): boolean {
  if (p.especie === ABRIGO_DE_PEDRA) return false;
  if (p.especie === 'moita_beira') return moitaQueimada(fogo, p.x, p.z);
  const c = { x: Math.floor(p.x) - fogo.origem[0], y: Math.floor(p.z) - fogo.origem[1] };
  return fogo.dentro(c) && fogo.arbustoQueimado(fogo.indice(c)) > 0.5;
}

/**
 * `abrigoDePlantasEm` sem as plantas que o fogo levou: queimada não esconde, e
 * volta a esconder com a rebrota. Só olha o fogo onde haveria abrigo.
 */
export function abrigoDePlantasDePe(plantas: readonly PlantaChao[], fogo: Fogo | null, x: number, z: number): number {
  const v = abrigoDePlantasEm(plantas, x, z);
  if (v <= 0 || !fogo?.nAtivos) return v;
  return abrigoDePlantasEm(plantas.filter((p) => Math.hypot(x - p.x, z - p.z) < p.raio * 1.15 && !plantaQueimada(fogo, p)), x, z);
}

/** O pé de junco que o fogo não levou (o cartão dele encurta com o capim do lugar), ou `null`. */
export function juncoDePe<P extends { x: number; z: number }>(pe: P | null, fogo: Fogo | null): P | null {
  return pe && fogo?.nAtivos && moitaQueimada(fogo, pe.x, pe.z) ? null : pe;
}

/** De quanto em quanto tempo (s) as copas são relidas do fogo. */
const RELE_COPAS_S = 0.5;
/** Entregue uma lista, a seguinte espera isto: cada uma refaz a exposição do chão inteiro, e no incêndio da mata toda hora cai uma copa. */
const ENTREGA_COPAS_S = 2;

/**
 * As copas que o fogo deixou (B64): a queimada não solta folha nem abafa chuva
 * e neve, e volta com a rebrota. Guarda a lista inteira da janela; quem chama
 * entrega às partículas a que sai daqui.
 */
export class CopasDoFogo<C extends { x: number; z: number }> {
  private todas: readonly C[] = [];
  /** Os índices das queimadas na última lista entregue. */
  private fora: number[] = [];
  private espera = 0;
  private fogo: Fogo | null = null;
  private versao = -1;
  /** Quantas das próximas janelas podem ter o chão coberto por copas que não são as da lista delas. */
  private soltas = 0;
  /** A última `definir` pede que a cobertura do chão seja refeita? (a janela nova já nasce com a de todas) */
  refazerChao = false;

  /** `n` janelas em preparo perderam árvores depois de calcular a cobertura do chão: as próximas `n` `definir` a refazem. */
  soltar(n: number): void {
    this.soltas = Math.max(this.soltas, n);
  }

  /** A lista nova da janela (troca ou cratera), já sem as queimadas. */
  definir(todas: readonly C[], fogo: Fogo | null, cortou = false): readonly C[] {
    this.todas = todas;
    this.fora = this.queimadas(fogo);
    this.refazerChao = cortou || this.soltas > 0 || this.fora.length > 0;
    this.soltas = Math.max(0, this.soltas - 1);
    return this.inteiras();
  }

  /** Um quadro: a lista a entregar se alguma copa queimou ou voltou; senão `null`. */
  conferir(dt: number, fogo: Fogo): readonly C[] | null {
    // (a árvore que queima sozinha perde a copa sem mudar a versão: com fogo aceso, relê sempre)
    if ((this.espera -= dt) > 0 || (fogo === this.fogo && fogo.versao === this.versao && !fogo.nAtivos)) return null;
    this.espera = RELE_COPAS_S;
    const fora = this.queimadas(fogo);
    if (fora.length === this.fora.length && fora.every((v, k) => v === this.fora[k])) return null;
    this.fora = fora;
    this.espera = ENTREGA_COPAS_S;
    // No quadro da troca o fogo e o chão já são os novos e a lista ainda é a velha.
    this.soltar(1);
    return this.inteiras();
  }

  private queimadas(fogo: Fogo | null): number[] {
    this.fogo = fogo;
    this.versao = fogo?.versao ?? -1;
    const out: number[] = [];
    if (!fogo) return out;
    this.todas.forEach((c, k) => {
      const cel = { x: Math.floor(c.x) - fogo.origem[0], y: Math.floor(c.z) - fogo.origem[1] };
      if (fogo.dentro(cel) && fogo.copaQueimada(fogo.indice(cel))) out.push(k);
    });
    return out;
  }

  private inteiras(): readonly C[] {
    if (!this.fora.length) return this.todas;
    const fora = new Set(this.fora);
    return this.todas.filter((_, k) => !fora.has(k));
  }
}

/**
 * Raio da TEMPESTADE SECA (decisão do operador: raro). Só em tempestade com
 * pouca chuva; a chance por segundo é `porSegundo`. Devolve a célula local que
 * o raio atinge, ou `null`. O `rng` é da sessão (semente fixa).
 */
export function raioDaTempestade(
  rng: Rng,
  tipoClima: string,
  chuva: number,
  dt: number,
  largura: number,
  altura: number,
  porSegundo = 1 / 240,
  chuvaMax = 0.3,
): { x: number; y: number } | null {
  if (tipoClima !== 'tempestade' || !(chuva < chuvaMax) || !(dt > 0)) return null;
  if (rng.next() >= porSegundo * dt) return null;
  return { x: Math.floor(rng.next() * largura), y: Math.floor(rng.next() * altura) };
}
