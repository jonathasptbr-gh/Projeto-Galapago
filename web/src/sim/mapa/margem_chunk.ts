/**
 * RELEVO E MARGEM D'ÁGUA DE UM CHUNK — a parte pura da montagem do terreno.
 *
 * Vive aqui (sem `three`) para o Worker da pré-construção calcular o mesmo que
 * a thread principal: `relevoDoChunkNaJanela` é a chamada que a cena faz para
 * o relevo do chunk, e `margemDoCampo` é a distância com sinal à margem da água
 * fixa nos vértices (a conta pesada: um `aguaComBordaEm` por vértice do halo e
 * o campo de distância). Mesmas funções nos dois lados: o resultado é byte a
 * byte o mesmo.
 */

import { aguaComBordaEm, aguaFixaEm, aguaPodeTocarArea, bocasDoRelevo, margemVivaDoRelevo } from './relevo';
import { FUNDOS, fundosEm } from './fundo_lago';
import { ruidoValor } from './ruido';
import type { MargemViva } from './hidrografia';
import { fluxoDaCorredeira, fluxoVisual } from '../agua_fluidez';
import { indiceNivel } from '../niveis';
import { MARGEM_MAX, distanciaMargem, haloMargem } from '../agua_margem';
import { RECUO_MAX, inclinacaoEm, ondaDaBeira, receitaDaBeira } from '../beira_viva';
import { clamp, clamp01, smoothstep } from '../rng';
import { TAMANHO_CHUNK } from './campo';
import type { MemoChunks } from './regiao';
import { chaoDoChunk, gerarChunkRelevo, regiaoDosPesos, type ChunkRelevo } from './relevo_chunk';
import type { MapaGerado } from './janela';
import { cachoeirasNaArea } from './cachoeiras';
import { bordaDaQueda } from './traco_queda';
import {
  FAIXA_AGUA,
  pesoAguaEditavel,
  raioSoltura,
  seloTocaArea,
  type EdicaoRelevo,
} from './edicao_relevo';

/**
 * Região de pesos (1 célula de margem) e relevo do chunk `(cx, cz)` dentro da
 * janela `mapa`: as alturas vêm do campo da janela quando ele cobre o chunk
 * (já editado); senão o chunk avulso soma os selos `edicoes`.
 */
export function relevoDoChunkNaJanela(
  cx: number,
  cz: number,
  mapa: MapaGerado,
  memo: MemoChunks,
  edicoes: readonly EdicaoRelevo[],
): { regiao: MapaGerado; relevo: ChunkRelevo } {
  const regiao = regiaoDoChunk(cx, cz, mapa, memo);
  return { regiao, relevo: relevoDoChunkComRegiao(cx, cz, mapa, regiao, edicoes) };
}

/** L7: a primeira metade de `relevoDoChunkNaJanela` (a região de pesos do chunk), para a montagem caber em fatias. */
export function regiaoDoChunk(cx: number, cz: number, mapa: MapaGerado, memo: MemoChunks): MapaGerado {
  return regiaoDosPesos(cx, cz, mapa.semente, memo);
}

/** L7: a segunda metade de `relevoDoChunkNaJanela` (o relevo do chunk sobre a região dada). */
export function relevoDoChunkComRegiao(
  cx: number,
  cz: number,
  mapa: MapaGerado,
  regiao: MapaGerado,
  edicoes: readonly EdicaoRelevo[],
  /** Lote 11: os pesos do relevo já prontos (do Worker; ver `OpcoesChunkRelevo.pesos`). */
  pesos?: Uint8Array,
  /** LC5: a trilha de bicho já pronta (idem). */
  trilha?: Uint8Array | null,
  /** O tom do lugar já pronto (idem). */
  tom?: Int8Array | null,
): ChunkRelevo {
  const x0 = cx * TAMANHO_CHUNK;
  const z0 = cz * TAMANHO_CHUNK;
  const fonte = mapa.relevo;
  const cobre =
    fonte &&
    x0 >= fonte.origem[0] &&
    z0 >= fonte.origem[1] &&
    x0 + TAMANHO_CHUNK <= fonte.origem[0] + fonte.largura &&
    z0 + TAMANHO_CHUNK <= fonte.origem[1] + fonte.altura;
  const relevo = gerarChunkRelevo(cx, cz, mapa.semente, {
    fonte: cobre ? fonte : undefined,
    regiao,
    // T6: o campo da janela já vem editado; o chunk avulso soma os selos.
    edicoes: cobre ? undefined : edicoes,
    ...(pesos ? { pesos } : {}),
    trilha,
    tom,
  });
  return relevo;
}

/** A fundura (u) em que a cor do vértice chega à funda: a poça de chuva e a água plana a leem; a do Natural é `agua_fundura`. */
export const PROF_DA_COR_FUNDA = 0.6;
/** Quanto (u) da linha d'água para dentro a lama do lodo e a laje da pedra levam para tomar o leito: de uma vez, a beira saía em dentes de triângulo. As cores dos fundos entram inteiras. */
const FUNDO_ENTRA = 0.5;
/** Até onde (u) da água o vértice seco pode dividir um triângulo da lâmina com um molhado: a diagonal da treliça. */
const HERDA_O_FUNDO = 0.75;
/** No fundo de pedra o leito é laje rachada em manchas deste tamanho (u), onde o ruído passa disto. */
const MANCHA_DE_LAJE = 4.5, LAJE_DE: readonly [number, number] = [0.42, 0.6], LAJE_SAL = 71077;

/** O vértice está dentro da água ou a menos de `MARGEM_MAX` dela. */
const naFaixa = (margem: number): boolean => margem > -MARGEM_MAX + 1e-3;

/**
 * Margem d'água do chunk e o teto do recuo da linha d'água (`tetoDoRecuo`),
 * ambos nos vértices do chunk (`(nx+1) × (nz+1)`), ou `null` sem água por
 * perto. Os dois saem do mesmo array com halo, então os dois lados da divisa
 * concordam (B6: o teto era calculado depois do recorte, com a coordenada
 * presa à borda, e dava um degrau na linha d'água na divisa).
 *
 * B93: `conta` marca (1) os vértices da faixa da beira e os encostados nela, os
 * que `vivaDoCampo` calcula: sai do mesmo halo, então a divisa concorda.
 */
export function margemETetoDoCampo(c: ChunkRelevo): { margem: Float32Array; teto: Float32Array; conta: Uint8Array } | null {
  const r = c.campo.resolucao;
  const passo = 1 / r;
  const h = haloMargem(passo);
  const nx = c.campo.largura * r, nz = c.campo.altura * r;
  const [ox, oz] = c.campo.origem;
  if (!aguaPodeTocarArea(ox - h * passo, oz - h * passo, c.campo.largura + 2 * h * passo,
    c.campo.altura + 2 * h * passo, c.semente)) return null;
  const ladoH = nx + 1 + 2 * h, linhasH = nz + 1 + 2 * h;
  const nivel = new Float32Array(ladoH * linhasH).fill(Number.NaN);
  const chao = new Float32Array(ladoH * linhasH);
  const borda = new Float32Array(ladoH * linhasH);
  // B14: o halo lê o chão com os selos (o vizinho tem o ponto no campo dele).
  const chaoEm = chaoDoChunk(c);
  let algum = false;
  for (let z = 0; z < linhasH; z++) for (let x = 0; x < ladoH; x++) {
    // Coordenada exata da treliça global (mesma conta da lâmina).
    const wx = (ox * r + x - h) / r, wz = (oz * r + z - h) / r;
    const i = z * ladoH + x;
    chao[i] = chaoEm(wx, wz);
    const { agua: a, borda: b } = aguaComBordaEm(wx, wz, c.semente);
    borda[i] = b;
    if (a) { nivel[i] = a.nivel; algum = true; }
  }
  if (!algum) return null;
  // A5c: o contorno analítico põe a linha d'água entre os vértices onde o
  // chão segue abaixo do nível (sem ele, a margem andava em escada).
  const d = distanciaMargem(nivel, chao, ladoH, linhasH, passo, MARGEM_MAX, borda);
  // B6: o teto sobre o array com halo (o halo de 3 u cobre a caminhada de
  // `ALCANCE_SECAO` u), recortado junto com a margem.
  const tetoH = tetoDoRecuo(d, ladoH, ladoH * linhasH);
  const total = (nx + 1) * (nz + 1);
  const margem = new Float32Array(total);
  const teto = new Float32Array(total);
  const conta = new Uint8Array(total);
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const j = (z + h) * ladoH + x + h;
    margem[z * (nx + 1) + x] = d[j];
    teto[z * (nx + 1) + x] = tetoH[j];
    let perto = false;
    for (let b = -1; b <= 1 && !perto; b++) for (let a = -1; a <= 1 && !perto; a++) perto = naFaixa(d[j + b * ladoH + a]);
    if (perto) conta[z * (nx + 1) + x] = 1;
  }
  return { margem, teto, conta };
}

/**
 * Distância com sinal à margem da água fixa (`sim/agua_margem`) nos vértices
 * do chunk (`(nx+1) × (nz+1)`), ou `null` sem água por perto. Calculada com
 * halo, então os dois lados da divisa concordam. Ver `margemETetoDoCampo`.
 * @soTeste só a margem; o jogo pede margem e teto juntos (`margemETetoDoCampo`).
 */
export function margemDoCampo(c: ChunkRelevo): Float32Array | null {
  return margemETetoDoCampo(c)?.margem ?? null;
}

/** O lado da curva que o chão desenha (> 0: a praia de dentro); o barranco íngreme (A8c) conta como a margem de fora, terra exposta. */
export const ladoDaCurva = (v: Pick<MargemViva, 'curva' | 'barranco'>): number => Math.min(v.curva, v.curva * (1 - v.barranco) - v.barranco);

/**
 * Margem viva (A8b) nos vértices do chunk, em grupos de `CANAIS_VIVA` — ver
 * `MargemViva` —, ou `null` sem água. Só os vértices a menos de
 * `MARGEM_MAX` da linha d'água (ou dentro dela) consultam o rio, e, com a
 * `conta` de `margemETetoDoCampo` (o jogo a passa sempre), os encostados neles;
 * o resto é 0. B93: sem esse vértice a mais, os canais saltavam para "seco"
 * dentro da faixa, e a beira baixa acabava em dentes de triângulo.
 * Ponto a ponto, sem halo: os dois lados da divisa leem a mesma função.
 */
export function vivaDoCampo(c: ChunkRelevo, margem: Float32Array | null, conta?: Uint8Array | null): Float32Array | null {
  if (!margem) return null;
  const r = c.campo.resolucao;
  const nx = c.campo.largura * r, nz = c.campo.altura * r;
  const [ox, oz] = c.campo.origem;
  const res = new Float32Array((nx + 1) * (nz + 1) * CANAIS_VIVA);
  // R7: a inclinação lê o chão em coordenada de mundo (concorda na divisa);
  // B14: fora do campo, com os selos (cratera/aterro perto da divisa).
  const altura = chaoDoChunk(c);
  // N1: longe da beira a altura acima da água vale "alta" (o vértice sem
  // conta não pode puxar a interpolação para a linha d'água).
  for (let k = 6; k < res.length; k += CANAIS_VIVA) res[k] = ALTURA_SECA;
  let algum = false;
  const naBeira: number[] = [];
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const i = z * (nx + 1) + x;
    if (conta ? conta[i] === 0 : !naFaixa(margem[i])) continue;
    const v = margemVivaDoRelevo((ox * r + x) / r, (oz * r + z) / r, c.semente);
    const k = i * CANAIS_VIVA;
    res[k] = ladoDaCurva(v);
    res[k + 1] = v.nascente;
    // R1: o gramado até a água tira a lama e a terra molhada da beira.
    res[k + 2] = v.gramado;
    // R2: o banco de cascalho alarga a praia; no barranco, quanto o chão
    // está abaixo do topo da parede (0 no topo, a altura dela no pé) — as
    // camadas de terra da parede seguem essa medida.
    res[k + 3] = v.cascalho;
    if (v.barranco > 0.01) res[k + 4] = Math.max(0, v.topoParede - c.campo.base[indiceNivel(c.campo, x, z)]);
    // R3: a várzea / brejo (terra encharcada com musgo, fundo de lama); na água, também o lodo do banhado.
    const xm = (ox * r + x) / r, zm = (oz * r + z) / r, agua = margem[i] > -HERDA_O_FUNDO ? aguaFixaEm(xm, zm, c.semente) : null;
    const fundo = agua && fundosEm(xm, zm, agua, c.semente, v), entra = fundo ? smoothstep(0, FUNDO_ENTRA, margem[i]) : 0;
    if (!agua && margem[i] > -HERDA_O_FUNDO) naBeira.push(x, z);
    res[k + 5] = fundo ? Math.max(v.varzea, entra * fundo.lodo) : v.varzea;
    // N1: altura do chão acima da água mais perto (sob a água, negativa) e a
    // lama com causa: a beira se desenha pela altura, não pela distância.
    const chao = c.campo.base[indiceNivel(c.campo, x, z)];
    res[k + 6] = Number.isFinite(v.nivel) ? Math.max(-1, Math.min(ALTURA_SECA, chao - v.nivel)) : ALTURA_SECA;
    res[k + 7] = v.lama;
    // R5: laje de pedra (margem e leito de rocha).
    res[k + 8] = v.laje;
    if (fundo) {
      if (fundo.pedra > 0) res[k + 8] = Math.max(v.laje, entra * fundo.pedra * smoothstep(LAJE_DE[0], LAJE_DE[1], ruidoValor(xm / MANCHA_DE_LAJE, zm / MANCHA_DE_LAJE, (LAJE_SAL + c.semente) | 0)));
      FUNDOS.forEach((f, n) => { res[k + CANAL_DO_FUNDO + n] = fundo[f]; });
    }
    // R7: a receita da beira viva (inclinação do chão, fator da ondulação,
    // amplitude e grão do micro-relevo) — a lâmina lê as mesmas (`beiraViva`).
    const wx = (ox * r + x) / r, wz = (oz * r + z) / r;
    const rb = receitaDaBeira(v, inclinacaoEm(altura, wx, wz, 1 / r));
    res[k + 9] = rb.incl;
    res[k + 10] = rb.fator;
    res[k + 11] = rb.amp;
    res[k + 12] = rb.grao;
    // R7c: a ondulação da margem (o par cos/sen ao longo da corrente e o
    // ritmo) — o atributo `beiraOnda` do chão e da lâmina.
    const onda = ondaDaBeira(v);
    res[k + 13] = onda.c;
    res[k + 14] = onda.s;
    res[k + 15] = onda.ritmo;
    algum = true;
  }
  // O vértice seco encostado na água leva o fundo dos vizinhos molhados: a cor do leito e a da água vão inteiras até a
  // linha d'água. O vizinho de outro chunk se lê no mundo: os dois lados da divisa concordam.
  for (let n = 0; n < naBeira.length; n += 2) {
    const x = naBeira[n], z = naBeira[n + 1], soma = [0, 0, 0, 0, 0];
    let quantos = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const xm = (ox * r + x + dx) / r, zm = (oz * r + z + dz) / r, agua = aguaFixaEm(xm, zm, c.semente);
      if (!agua) continue;
      const fundo = fundosEm(xm, zm, agua, c.semente);
      FUNDOS.forEach((f, e) => { soma[e] += fundo[f]; });
      quantos++;
    }
    if (quantos) res.set(soma.map((s) => s / quantos), (z * (nx + 1) + x) * CANAIS_VIVA + CANAL_DO_FUNDO);
  }
  return algum ? res : null;
}

/**
 * Canais da margem viva por vértice: curva (com o barranco), nascente,
 * gramado (R1), cascalho, no barranco a profundidade abaixo do topo da
 * parede (R2), a várzea (R3), a altura do chão acima da água e a lama com
 * causa (N1), a laje de pedra (R5), a receita da beira viva (R7:
 * inclinação, fator da ondulação, amplitude e grão do micro-relevo) e a
 * ondulação da margem (R7c: cos/sen ao longo da corrente e o ritmo). Os 4
 * primeiros vão ao atributo `margemViva`; os dois seguintes, aos
 * `margemCorte` e `margemVarzea`; os dois depois, ao `margemAgua`; o 9º,
 * ao `margemLaje`; os 4 seguintes, ao `beiraViva`, e os 3 depois, ao
 * `beiraOnda` (chão e lâmina). Os 5 últimos são o fundo da água
 * (`fundosEm`), na ordem de `FUNDOS`: os dois primeiros, lodo e folhas, tingem a água (`tintaAgua` da lâmina); os
 * quatro últimos pintam o leito (`fundoLago` do chão), que tem o lodo na várzea.
 */
export const CANAIS_VIVA = 21, CANAL_DO_FUNDO = 16;

/** N1: altura acima da água (u) dos vértices sem conta, longe da beira: "seco". */
export const ALTURA_SECA = 2;

/**
 * Peso visual da água editável (rio interativo) perto do chunk `(cx, cz)`, ou
 * `undefined` sem selo perto: o trecho em volta dos selos é desenhado pela
 * lâmina da água de grade, não pela malha fixa do chunk.
 */
export function pesoSoltoDoChunk(
  edicoes: readonly EdicaoRelevo[],
  cx: number,
  cz: number,
): ((x: number, z: number) => number) | undefined {
  const x0 = cx * TAMANHO_CHUNK;
  const z0 = cz * TAMANHO_CHUNK;
  const perto = edicoes.filter((e) =>
    seloTocaArea({ ...e, raio: raioSoltura(e) + FAIXA_AGUA }, x0, z0, TAMANHO_CHUNK, TAMANHO_CHUNK),
  );
  return perto.length ? (x, z) => pesoAguaEditavel(perto, x, z) : undefined;
}

/**
 * Lâmina de lago/rio de um chunk em buffers puros (a malha é montada por
 * `terreno_relevo_view.geometriaDaLamina`). `comNivel` marca o vértice com
 * água (fixa ou herdada da margem); `mistura` é a fração rasa→funda da cor,
 * em precisão dupla, para a cor sair idêntica à conta antiga.
 */
export interface LaminaAgua {
  pos: Float32Array;
  comNivel: Uint8Array;
  mistura: Float64Array;
  alfa: Float32Array;
  prof: Float32Array;
  fluxo: Float32Array;
  /** A6: turbidez do pântano por vértice (0 = cristalina), lida da mesma fonte do fluxo. */
  turvo: Float32Array;
  /** R48: o lugar no rio (u ao longo e de lado) e a força 0..1 da corredeira, de três em três. Ausente sem corredeira no chunk. */
  corredeira?: Float32Array;
  /**
   * R7: 1 no vértice com água fixa, 0 no do anel seco que só herda o nível.
   * Interpolado, cai a 0 na borda de fora da malha: o avanço da maré na
   * lâmina tem teto nele (sem isso a borda reta do anel aparecia).
   */
  anel: Float32Array;
  /** Vértices por linha da treliça (para `tetoDoRecuo`). */
  lado: number;
  indices: Uint16Array | Uint32Array;
  /**
   * R48: os vértices a mais do corte na borda das cachoeiras, depois dos da
   * treliça: entre quais dois dela (aos pares) e a que fração do caminho cada
   * um está. Ausente sem queda no chunk.
   */
  corte?: { entre: Uint32Array; fracao: Float32Array };
  /** O teto da margem (u) junto da borda de cima de uma queda: ali a lâmina estreita até a largura da soleira. Ausente sem queda. */
  tetoNaBorda?: Float32Array;
}

/** R48: a linha da borda de uma queda, que parte a lâmina em duas: a de cima e a do poço. */
interface CorteDaQueda { x: number; z: number; dx: number; dz: number; meia: number; topo: number; baixo: number; naBorda: () => { meio: number; w: number } | null }
/** Até onde (u) da borda, ao longo do rio e além da água, os vértices têm lado. */
const PERTO_DO_CORTE = 1.6;
/** O vértice nunca fica (u) em cima da linha: o corte não faz triângulo sem área. */
const FORA_DA_LINHA = 0.02;
/** Quanto (u) a lâmina, na borda, acaba para dentro da beira da folha: na coluna e na larga, de soleira mais redonda. */
const DENTRO_DA_SOLEIRA: readonly [number, number] = [0.02, 0.13];
/** Quanto (u) ela se alarga a `a` u da borda, rio acima: `[0]·a + [1]·a²`. */
const APERTA_NA_BORDA: readonly [number, number] = [0.6, 1.2];

function cortesNoChunk(c: ChunkRelevo): CorteDaQueda[] {
  const [ox, oz] = c.campo.origem, f = PERTO_DO_CORTE;
  return cachoeirasNaArea(ox - f, oz - f, ox + c.campo.largura + f, oz + c.campo.altura + f, c.semente).map((q) => {
    const [x, z] = q.linha[0], [bx, bz] = q.linha[1], l = Math.hypot(bx - x, bz - z) || 1;
    // Só se mede a queda que tem vértice por perto: cada uma são dezenas de consultas à água.
    let medida: { meio: number; w: number } | null | undefined;
    const naBorda = (): { meio: number; w: number } | null => {
      if (medida !== undefined) return medida;
      const borda = bordaDaQueda(q, c.semente);
      return medida = borda && { meio: borda.meio, w: borda.w - DENTRO_DA_SOLEIRA[q.aperta ? 0 : 1] };
    };
    return { x, z, dx: (bx - x) / l, dz: (bz - z) / l, meia: q.meia[0], topo: q.topo, baixo: q.topo - q.alto, naBorda };
  });
}

/** O corte que o ponto tem por perto, e quanto (u) ele está além da borda (negativo: em cima); o vértice molhado (`nivel`) está do lado do nível dele. */
function ladoDoCorte(cortes: readonly CorteDaQueda[], x: number, z: number, nivel: number): { q: CorteDaQueda; ao: number } | null {
  // Entre duas quedas próximas, a de borda mais perto.
  let perto: { q: CorteDaQueda; ao: number } | null = null;
  for (const q of cortes) {
    const rx = x - q.x, rz = z - q.z, ao = rx * q.dx + rz * q.dz;
    if (Math.abs(ao) > PERTO_DO_CORTE || Math.abs(rz * q.dx - rx * q.dz) > q.meia + PERTO_DO_CORTE) continue;
    if (!perto || Math.abs(ao) < Math.abs(perto.ao)) perto = { q, ao };
  }
  if (!perto) return null;
  const { q, ao } = perto, emCima = Number.isNaN(nivel) ? ao < 0 : nivel > (q.topo + q.baixo) / 2;
  return { q, ao: emCima ? Math.min(ao, -FORA_DA_LINHA) : Math.max(ao, FORA_DA_LINHA) };
}

/**
 * R7: folga (u) entre a meia largura do fio d'água e o recuo da linha: o
 * ruído largo da borda (±0,06) e o começo do recorte (0,05) cabem nela.
 */
export const FOLGA_RECUO = 0.15;
/** R7: até onde (u) a seção do fio é procurada a partir do vértice. */
export const ALCANCE_SECAO = 1;

/**
 * R7: teto do recuo da linha d'água (u) por vértice da lâmina — a meia
 * largura da seção da água ali menos `FOLGA_RECUO`, até `RECUO_MAX`. A meia
 * largura é o maior `margemAgua` subindo pelo gradiente dela a partir do
 * vértice (a seção do fio, até `ALCANCE_SECAO` u): no fio estreito (garganta
 * da laje) a maré baixa recua as duas beiras e o fio não se parte no meio (o
 * teto fixo de 0,2 u partia o pescoço do poço de cima, semente 7, em parte do
 * ciclo); o máximo do 3×3 em volta não serve (pega o poço mais largo ao lado).
 * Na água larga o teto é o `RECUO_MAX` de sempre. Sem margem: `RECUO_MAX`.
 */
export function tetoDoRecuo(margem: Float32Array | null, lado: number, total: number): Float32Array {
  const res = new Float32Array(total).fill(RECUO_MAX);
  if (!margem) return res;
  const linhas = Math.floor(total / lado);
  const m = (x: number, z: number): number => {
    const fx = Math.min(lado - 1.001, Math.max(0, x)), fz = Math.min(linhas - 1.001, Math.max(0, z));
    const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = iz * lado + ix;
    return (margem[i] * (1 - u) + margem[i + 1] * u) * (1 - v) + (margem[i + lado] * (1 - u) + margem[i + lado + 1] * u) * v;
  };
  // Passo da caminhada (em células) e quantos: ~ALCANCE_SECAO u com a célula de 0,5 u.
  const passo = 0.25, n = Math.ceil(ALCANCE_SECAO / (0.5 * passo));
  for (let z = 0; z < linhas; z++) for (let x = 0; x < lado; x++) {
    const i = z * lado + x;
    // Longe da água ou fundo: o teto de sempre.
    if (margem[i] < -RECUO_MAX || margem[i] > RECUO_MAX + FOLGA_RECUO) continue;
    let gx = m(x + 0.5, z) - m(x - 0.5, z), gz = m(x, z + 0.5) - m(x, z - 0.5);
    const g = Math.hypot(gx, gz);
    let melhor = margem[i];
    if (g > 1e-6) {
      gx /= g; gz /= g;
      for (let k = 1; k <= n; k++) {
        const v = m(x + gx * passo * k, z + gz * passo * k);
        if (v < melhor - 0.02) break;
        melhor = Math.max(melhor, v);
      }
    }
    res[i] = clamp(melhor - FOLGA_RECUO, 0, RECUO_MAX);
  }
  return res;
}

/** Entre dois vértices vizinhos (≤ 0,71 u) o lugar no rio anda menos que isto (u); mais, são dois rios ou os dois braços de uma curva. */
const SALTO_NO_RIO = 1.2;

/**
 * R48: a corredeira da treliça, a partir de `c` (com halo de 1), ou `undefined` sem força nenhuma. Onde o lugar
 * no rio salta a força cai a 0, e o vértice sem lugar ao lado de um que tem o herda, levado pela corrente de lá
 * (`fluxo`): sem isso a onda sairia esticada no triângulo entre os dois. `r`: vértices por u.
 */
export function corredeiraDoCampo(c: Float32Array, fluxo: Float32Array, nx: number, nz: number, r: number): Float32Array | undefined {
  const ladoH = nx + 3, res = new Float32Array((nx + 1) * (nz + 1) * 3);
  let algum = false;
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const i = ((z + 1) * ladoH + x + 1) * 3, k = (z * (nx + 1) + x) * 3, tem = c[i + 2] > 0;
    let salta = false, forte = 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const j = i + (dz * ladoH + dx) * 3;
      if (!(c[j + 2] > 0)) continue;
      if (tem) salta ||= Math.abs(c[j] - c[i]) > SALTO_NO_RIO || Math.abs(c[j + 1] - c[i + 1]) > SALTO_NO_RIO;
      else if (c[j + 2] > forte) {
        const f = (j / 3) * 4, fx = fluxo[f], fz = fluxo[f + 1];
        forte = c[j + 2];
        res.set([c[j] - (dx * fx + dz * fz) / r, c[j + 1] - (dz * fx - dx * fz) / r, 0], k);
      }
    }
    if (!tem) continue;
    res.set([c[i], c[i + 1], salta ? 0 : c[i + 2]], k);
    algum ||= !salta;
  }
  return algum ? res : undefined;
}

/** Lâmina d'água do chunk (`null`: sem água desenhada nele). Ver `geometriaAguaInterior`. */
export function laminaDoCampo(
  c: ChunkRelevo,
  /** Peso visual da água editável (0..1). */
  solto?: (x: number, z: number) => number,
): LaminaAgua | null {
  if (!aguaPodeTocarArea(c.campo.origem[0], c.campo.origem[1], c.campo.largura, c.campo.altura, c.semente)) return null;
  const r = c.campo.resolucao;
  const nx = c.campo.largura * r, nz = c.campo.altura * r, lado = nx + 1;
  // Nível da água fixa na treliça com 1 vértice de halo (NaN = seco).
  const ladoH = nx + 3;
  const nivelH = new Float32Array(ladoH * (nz + 3)).fill(Number.NaN);
  // A5 (fluidez): direção x/z, velocidade (u/s) e corredeira 0..1 da água fixa.
  const fluxoH = new Float32Array(ladoH * (nz + 3) * 4);
  const turvoH = new Float32Array(ladoH * (nz + 3));
  let bravaH: Float32Array | null = null;
  // A5b: bocas dos rios nos lagos perto do chunk (uma consulta, ordem global).
  const ox = c.campo.origem[0], oz = c.campo.origem[1];
  const bocas = bocasDoRelevo(ox - 8, oz - 8, ox + c.campo.largura + 8, oz + c.campo.altura + 8, c.semente);
  let algum = false;
  for (let z = -1; z <= nz + 1; z++) for (let x = -1; x <= nx + 1; x++) {
    const wx = (c.campo.origem[0] * r + x) / r, wz = (c.campo.origem[1] * r + z) / r;
    const agua = aguaFixaEm(wx, wz, c.semente);
    if (!agua) continue;
    const k = (z + 1) * ladoH + x + 1;
    nivelH[k] = agua.nivel;
    const fluxo = fluxoVisual(agua, wx, wz, bocas);
    fluxoH.set(fluxo, k * 4);
    if (agua.brava) (bravaH ??= new Float32Array(ladoH * (nz + 3) * 3)).set(fluxoDaCorredeira(agua, fluxo[3]), k * 3);
    turvoH[k] = agua.turvo ?? 0;
    algum = true;
  }
  if (!algum) return null;
  const cortes = cortesNoChunk(c);
  const total = lado * (nz + 1);
  /** R48: quanto (u) o vértice está além da borda da queda perto dele, e qual (índice + 1). */
  const alem = cortes.length ? new Float32Array(total) : null, queda = cortes.length ? new Uint8Array(total) : null;
  const pos = new Float32Array(total * 3);
  const comNivel = new Uint8Array(total);
  const mistura = new Float64Array(total);
  const alfa = new Float32Array(total);
  const indices: number[] = [];
  const molhado = new Uint8Array(total);
  // Profundidade real da coluna d'água (A2: absorção e cáusticas; a cor do
  // vértice satura em 0,6 u).
  const prof = new Float32Array(total);
  const fluxo = new Float32Array(total * 4);
  const turvo = new Float32Array(total);
  for (let z = 0; z <= nz; z++) for (let x = 0; x <= nx; x++) {
    const wx = c.campo.origem[0] + x / r, wz = c.campo.origem[1] + z / r;
    const i = z * lado + x;
    const h = c.campo.base[indiceNivel(c.campo, x, z)];
    let fonte = (z + 1) * ladoH + x + 1;
    let nivel = nivelH[fonte];
    const corte = cortes.length ? ladoDoCorte(cortes, wx, wz, nivel) : null;
    if (corte) {
      alem![i] = corte.ao;
      queda![i] = cortes.indexOf(corte.q) + 1;
    }
    if (Number.isNaN(nivel)) {
      // Margem: a média dos vizinhos molhados, os da diagonal com meio peso (ou seco de vez): o maior deles, onde o rio
      // desce depressa, deixava a beira no nível de montante, acima do chão. O fluxo vem do vizinho mais alto. Lidos do
      // halo: os chunks da divisa concordam.
      let soma = 0, pesos = 0, menor = Infinity;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const kv = (z + 1 + dz) * ladoH + x + 1 + dx;
        const v = nivelH[kv];
        // R48: junto à borda de uma queda, só dos vizinhos do mesmo lado dela.
        if (corte && v > (corte.q.topo + corte.q.baixo) / 2 !== corte.ao < 0) continue;
        if (Number.isNaN(v)) continue;
        const peso = dx && dz ? 0.5 : 1;
        soma += peso * v;
        pesos += peso;
        menor = Math.min(menor, v);
        if (!(v <= nivel)) {
          nivel = v;
          fonte = kv;
        }
      }
      // Na água parada a conta não mexe nem no último bit.
      if (menor < nivel) nivel = soma / pesos;
    } else {
      molhado[i] = 1;
    }
    if (Number.isNaN(nivel)) {
      pos.set([wx, h - 0.01, wz], i * 3);
      continue;
    }
    pos.set([wx, nivel + 0.008, wz], i * 3);
    fluxo.set(fluxoH.subarray(fonte * 4, fonte * 4 + 4), i * 4);
    turvo[i] = turvoH[fonte];
    const d = Math.max(0, nivel - h);
    prof[i] = d;
    comNivel[i] = 1;
    mistura[i] = Math.min(1, d / PROF_DA_COR_FUNDA);
    const peso = clamp01(solto?.(wx, wz) ?? 0);
    // Água A1: cobertura cheia até a beira (a margem é a interseção com o chão
    // e a `margemAgua` desenha a linha d'água); só a faixa solta esmaece.
    alfa[i] = 1 - peso;
  }
  const entre: number[] = [], fracao: number[] = [], niveis: number[] = [], extras = new Map<number, number>();
  /** O vértice em que a aresta de `i` a `j` cruza a borda, do lado de `i`: na água dele. */
  const naBorda = (i: number, j: number): number => {
    const chave = i * total + j;
    let k = extras.get(chave);
    if (k === undefined) {
      const q = cortes[(queda![i] || queda![j]) - 1];
      extras.set(chave, k = total + fracao.length);
      entre.push(i, j);
      fracao.push(alem![i] / (alem![i] - alem![j]));
      niveis.push((comNivel[i] ? pos[i * 3 + 1] : (alem![i] < 0 ? q.topo : q.baixo) + 0.008));
    }
    return k;
  };
  const triangulo = (a: number, b: number, d: number): void => {
    if (!(molhado[a] || molhado[b] || molhado[d]) || !(alfa[a] + alfa[b] + alfa[d] > 0)) return;
    const v = [a, b, d];
    if (!alem || !v.some((i) => alem[i] < 0) || !v.some((i) => alem[i] > 0) || v.some((i) => alem[i] === 0)) {
      indices.push(a, b, d);
      return;
    }
    // R48: a borda passa por dentro: um pedaço no nível de cima, outro no do poço.
    for (const s of [-1, 1]) {
      const p: number[] = [];
      for (let k = 0; k < 3; k++) {
        const i = v[k], j = v[(k + 1) % 3], dentro = alem[i] * s > 0;
        if (dentro) p.push(i);
        if (dentro !== alem[j] * s > 0) p.push(dentro ? naBorda(i, j) : naBorda(j, i));
      }
      if (!p.some((i) => i < total && comNivel[i])) continue;
      for (let k = 1; k + 1 < p.length; k++) indices.push(p[0], p[k], p[k + 1]);
    }
  };
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
    const a = z * lado + x, b = a + 1, s = a + lado, d = s + 1;
    triangulo(a, d, b);
    triangulo(a, s, d);
  }
  if (!indices.length) return null;
  // O mesmo tipo que o `setIndex(number[])` do three escolheria.
  const idx = total > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const anel = new Float32Array(total);
  for (let i = 0; i < total; i++) anel[i] = molhado[i];
  const l: LaminaAgua = { pos, comNivel, mistura, alfa, prof, fluxo, turvo, anel, lado, indices: idx };
  const corredeira = bravaH ? corredeiraDoCampo(bravaH, fluxoH, nx, nz, r) : undefined;
  if (corredeira) l.corredeira = corredeira;
  /** Junto da borda de uma queda, também na do chunk vizinho, a lâmina cabe na largura da folha. */
  const apertar = (): void => {
    if (!cortes.length) return;
    const m = l.pos.length / 3, teto = l.tetoNaBorda = new Float32Array(m).fill(MARGEM_MAX);
    for (let i = 0; i < m; i++) {
      const v = i < total ? i : entre[(i - total) * 2], q = queda![v] ? cortes[queda![v] - 1] : null;
      if (!q || !(alem![v] < 0)) continue;
      const borda = q.naBorda();
      if (!borda) continue;
      const rx = l.pos[i * 3] - q.x, rz = l.pos[i * 3 + 2] - q.z, ao = Math.min(0, rx * q.dx + rz * q.dz), lado = rz * q.dx - rx * q.dz - borda.meio;
      teto[i] = Math.min(MARGEM_MAX, borda.w - Math.abs(lado) - APERTA_NA_BORDA[0] * ao + APERTA_NA_BORDA[1] * ao * ao);
    }
  };
  if (!fracao.length) { apertar(); return l; }
  // Os do corte levam a água do vértice do lado deles; só o lugar e o anel mudam pelo caminho.
  const n = fracao.length, corte = { entre: Uint32Array.from(entre), fracao: Float32Array.from(fracao) };
  l.pos = comOsDoCorte(pos, 3, corte);
  l.anel = comOsDoCorte(anel, 1, corte);
  const copia = <T extends Float32Array | Float64Array | Uint8Array>(de: T, para: T, canais: number): T => {
    para.set(de);
    for (let k = 0; k < n; k++) para.set(de.subarray(entre[k * 2] * canais, (entre[k * 2] + 1) * canais), (total + k) * canais);
    return para;
  };
  l.comNivel = copia(comNivel, new Uint8Array(total + n), 1).fill(1, total);
  l.mistura = copia(mistura, new Float64Array(total + n), 1);
  l.alfa = copia(alfa, new Float32Array(total + n), 1);
  l.prof = copia(prof, new Float32Array(total + n), 1);
  l.fluxo = copia(fluxo, new Float32Array((total + n) * 4), 4);
  l.turvo = copia(turvo, new Float32Array(total + n), 1);
  if (corredeira) {
    l.corredeira = copia(corredeira, new Float32Array((total + n) * 3), 3);
    // Na borda da cachoeira a onda morre: a água que cai sai do nível liso.
    for (let k = 0; k < n; k++) l.corredeira[(total + k) * 3 + 2] = 0;
  }
  for (let k = 0; k < n; k++) l.pos[(total + k) * 3 + 1] = niveis[k];
  apertar();
  l.corte = corte;
  return l;
}

/** R48: o atributo da treliça `de` com os vértices do corte no fim, interpolados. */
export function comOsDoCorte(de: Float32Array, canais: number, corte: NonNullable<LaminaAgua['corte']>): Float32Array {
  const n = corte.fracao.length, res = new Float32Array(de.length + n * canais);
  res.set(de);
  for (let k = 0; k < n; k++) for (let c = 0; c < canais; c++) {
    const a = de[corte.entre[k * 2] * canais + c], b = de[corte.entre[k * 2 + 1] * canais + c];
    res[de.length + k * canais + c] = a + (b - a) * corte.fracao[k];
  }
  return res;
}
