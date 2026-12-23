/**
 * FLUIDEZ DA ÁGUA (A5, parte 2) — regras puras do movimento que o desenho mostra.
 *
 * Nada aqui é simulação nova: a correnteza usa a `direcao` e o `declive` que a
 * água fixa já tem (`AguaFixa`, da hidrografia), a chuva usa a precipitação do
 * clima e os anéis usam posições que já existem (criatura, rochas e troncos
 * caídos da flora). Determinístico, sem DOM/`three`/sorteio.
 *
 * Números (calibrados na semente 42, rios num quadrado de 400 u): o declive do
 * nível tem mediana 0,004, p75 0,029, p90 0,064, p97 0,11 e máximo 0,22.
 */

import { COMPRIMENTO_CAIDO } from './caidos_malha';
import { formaDaCaida } from './arvore_deitada';
import { correntezaNoObstaculo, type Capsula, type Correnteza } from './agua_esteira';
import { cortar, eixoDoTronco, formaDaPedra, pedacosDoTronco, type CorteNaAgua, type SubidaDaAgua } from './agua_corte';
import { CHUVA_SEM_PINGO } from './chuva_agua';
import { clamp01, smoothstep } from './rng';

/** Velocidade mínima da correnteza (u/s): rio plano ainda escorre. */
export const CORRENTEZA_MIN = 0.3;
/** Teto da velocidade desenhada (u/s): corredeira forte. */
export const CORRENTEZA_MAX = 1.6;
/** Ganho de Manning (v ∝ √declive). */
const GANHO_MANNING = 3.2;
/** Faixa de declive onde a água vira branca (≈ p88 → p97 da semente 42). */
export const CORREDEIRA_INICIO = 0.05;
export const CORREDEIRA_CHEIA = 0.12;

/**
 * Velocidade da correnteza (u/s) pelo declive do nível (queda por unidade de
 * caminho), como em Manning: v cresce com √declive. Lago (declive 0) → 0.
 * O mínimo 0,3 fica acima de `CORRENTE` (0,25) da grade: a célula de rio solta
 * continua contando como água corrente, igual ao 0,9 fixo de antes.
 */
export function velocidadeCorrenteza(declive: number, tipo: 'lago' | 'rio' = 'rio'): number {
  if (tipo === 'lago' || !Number.isFinite(declive)) return 0;
  return Math.min(CORRENTEZA_MAX, CORRENTEZA_MIN + GANHO_MANNING * Math.sqrt(Math.max(0, declive)));
}

/** Água branca 0..1: zero no rio calmo, cheia onde o nível cai rápido. */
export function corredeira(declive: number, tipo: 'lago' | 'rio' = 'rio'): number {
  if (tipo === 'lago' || !Number.isFinite(declive)) return 0;
  return smoothstep(CORREDEIRA_INICIO, CORREDEIRA_CHEIA, declive);
}

/**
 * Densidade dos anéis de chuva na água (0..1, fração das células do desenho
 * com gota caindo). Só com precipitação de chuva > 0; garoa já mostra alguns.
 */
export function densidadeAneisChuva(chuva: number): number {
  if (!(chuva > 0)) return 0;
  return Math.min(1, 0.15 + 0.85 * chuva);
}

/**
 * ACERTOS DA ÁGUA: os anéis só onde há pingo no ar (acima de `CHUVA_SEM_PINGO`),
 * entrando aos poucos.
 */
export function densidadeAneisComPingo(chuva: number): number {
  return densidadeAneisChuva(chuva) * clamp01((chuva - CHUVA_SEM_PINGO) / 0.12);
}

/** Pluma da foz (A5b): meio-ângulo do leque, faixa de mistura a montante, alcance. */
export const PLUMA_ABERTURA = 28;
export const PLUMA_MISTURA = 3;
export const PLUMA_ALCANCE = 0.85;

/** O que a pluma lê da boca (`BocaRio` da hidrografia). */
export interface BocaPluma {
  x: number; z: number; dx: number; dz: number;
  meiaLargura: number; declive: number;
  lagoX: number; lagoZ: number; margem: number;
}
/** Água fixa no ponto, só o que o desenho do fluxo lê. */
export interface AguaFluxo {
  direcao: { x: number; y: number };
  declive: number;
  tipo: 'lago' | 'rio';
  /** N2: fração da velocidade na seção do rio (0..1, ausente = 1); só desenho. */
  corrente?: number;
  /** R5: água branca da quedinha d'água (0..1, ausente = 0; na cachoeira da montanha, até 1,9); só desenho. */
  queda?: number;
}

/**
 * Fluxo DESENHADO (dir x/z unitária, velocidade, corredeira), com a pluma das
 * bocas: o rio entra no lago em leque (direção radial a partir de uma fonte
 * virtual atrás da boca) e a velocidade cai suave até zero em ~0,85 do raio da
 * lâmina. Peso 1 em toda a lâmina do lago e caindo até 0 a `PLUMA_MISTURA` u
 * para fora dela, multiplicado pelos envelopes lateral e longitudinal: como o
 * peso é 1 nos dois lados da margem real, não há degrau rio→lago. Só desenho:
 * `velocidadeCorrenteza`, `Agua.rio` e a hidrografia não mudam. Determinístico,
 * mesma ordem de bocas → mesmo resultado nos dois chunks da divisa.
 */
export function fluxoVisual(
  agua: AguaFluxo, x: number, z: number, bocas: readonly BocaPluma[],
): [number, number, number, number] {
  let dx = agua.direcao.x, dz = agua.direcao.y;
  // N2: a correnteza desenhada é rápida sobre o talvegue e para na beira.
  let v = velocidadeCorrenteza(agua.declive, agua.tipo) * (agua.corrente ?? 1);
  let corr = corredeira(agua.declive, agua.tipo);
  // R5: na quedinha d'água a lâmina despenca branca e rápida, beira a beira.
  const queda = agua.tipo === 'rio' ? agua.queda ?? 0 : 0;
  if (queda > 0) {
    corr = Math.max(corr, queda);
    v = Math.max(v, CORRENTEZA_MAX * Math.min(1, queda));
  }
  if (agua.tipo === 'lago') { dx = 0; dz = 0; }
  const tg = Math.tan(PLUMA_ABERTURA * Math.PI / 180);
  for (const b of bocas) {
    const rx = x - b.x, rz = z - b.z;
    const s = rx * b.dx + rz * b.dz;
    const l = -rx * b.dz + rz * b.dx;
    const r = Math.hypot(x - b.lagoX, z - b.lagoZ);
    const dentro = 1 - smoothstep(b.margem, b.margem + PLUMA_MISTURA, r);
    if (dentro <= 0) continue;
    const w0 = b.meiaLargura * 1.3;
    const w = w0 + Math.max(0, s) * tg;
    const lateral = 1 - smoothstep(w, w + b.meiaLargura * 1.5 + Math.max(0, s) * tg, Math.abs(l));
    const atras = smoothstep(-3 * PLUMA_MISTURA, -1.5 * PLUMA_MISTURA, s);
    const alcance = PLUMA_ALCANCE * b.margem;
    // Além do alcance a pluma solta o ponto: não apaga o rio da margem oposta.
    const k = dentro * lateral * atras * (1 - smoothstep(0.5 * alcance, alcance, s));
    if (k <= 0) continue;
    const vp = velocidadeCorrenteza(b.declive) * (1 - smoothstep(0, alcance, s));
    // Leque: radial a partir de uma fonte virtual atrás da boca.
    const s0 = w0 / tg;
    const ls = Math.max(0.1, s + s0);
    const ll = Math.hypot(ls, l);
    const px = (ls * b.dx - l * b.dz) / ll, pz = (ls * b.dz + l * b.dx) / ll;
    dx = dx + (px - dx) * k;
    dz = dz + (pz - dz) * k;
    v = v + (vp - v) * k;
    corr *= 1 - k;
  }
  const l = Math.hypot(dx, dz);
  if (!(v > 1e-4) || l < 1e-6) return [0, 0, 0, 0];
  return [dx / l, dz / l, v, corr];
}

/** Profundidade (u) a partir da qual o corpo marca a água. */
export const PROF_RASTRO = 0.03;

/**
 * Rastro da criatura na água: `aneis` (contato, mesmo parada) e `esteira`
 * (o V atrás dela, cresce com a velocidade em u/s). Zero em seco.
 */
export function rastroCriatura(profundidade: number, velocidade: number): { aneis: number; esteira: number } {
  const molhado = smoothstep(PROF_RASTRO, PROF_RASTRO + 0.12, profundidade);
  if (molhado <= 0) return { aneis: 0, esteira: 0 };
  return { aneis: molhado, esteira: molhado * smoothstep(0.15, 1.6, Math.max(0, velocidade)) };
}

/** Histórico visual limitado; posições em MUNDO, tempo no relógio da água. */
export const MAX_EPICENTROS_AGUA = 24;
export const VIDA_EPICENTRO = 3.6;
export const PASSO_EPICENTRO = 0.35;
export interface EpicentroAgua {
  x: number; z: number; t0: number; forca: number;
  tipo: 'passo' | 'acao';
  /** Velocidade RELATIVA à água (u/s), não unitária; zero na ação isotrópica. */
  dx: number; dz: number;
  /** A corrente (u/s) onde ele nasceu; ausente = água parada. Só o V DO RASTRO a lê. */
  correnteX?: number; correnteZ?: number;
}
export interface AmostraRastro {
  x: number; z: number; tempo: number; profundidade: number;
  /** Fluxo visual local (inclui pluma), em u/s. Ausente = água parada. */
  correnteX?: number; correnteZ?: number;
  /** Orientação do corpo, independente do deslocamento. */
  dirX?: number; dirZ?: number;
  /** Pulso de decolagem, pouso ou início de ataque; não um estado sustentado. */
  acao?: boolean;
}
export interface HistoricoRastro {
  epicentros: readonly EpicentroAgua[];
  anterior: AmostraRastro | null;
  percorrido: number;
  /** Anéis e esteira do corpo na última amostra (`rastroCriatura`). */
  contato: { aneis: number; esteira: number };
  /** V DO RASTRO: o corpo na última amostra, como o epicentro que ele soltaria agora; `null` parado ou no seco. */
  ponta?: EpicentroAgua | null;
}
export function criarRastroAgua(): HistoricoRastro {
  return { epicentros: [], anterior: null, percorrido: 0, contato: { aneis: 0, esteira: 0 } };
}

/** Mede o corpo por posição/tempo; o olhar não fabrica movimento lateral. */
function velocidadeRelativaRastro(h: HistoricoRastro, a: AmostraRastro): [number, number] {
  const p = h.anterior, dt = p ? a.tempo - p.tempo : 0;
  if (!p || dt <= 0) return [0, 0];
  return [(a.x - p.x) / dt - ((p.correnteX ?? 0) + (a.correnteX ?? 0)) * 0.5,
    (a.z - p.z) / dt - ((p.correnteZ ?? 0) + (a.correnteZ ?? 0)) * 0.5];
}

/** Duas amostras mais perto que isto (s) são o mesmo passo de física. */
const MESMA_AMOSTRA_S = 1e-3;

/**
 * O instante da posição do corpo: ele anda em passos fixos, e `acumulado` é o
 * tempo que o relógio já andou sem virar passo. Medir a velocidade pelo tempo
 * do quadro dava zero no quadro sem passo e o dobro no seguinte.
 */
export function tempoDoPasso(tempo: number, acumulado: number): number {
  return tempo - acumulado;
}

/** Não muda o estado anterior. Distância relativa integrada no tempo: parado
 * no rio emite; acompanhando a água não. Teleporte/seco/relógio cortam a linha. */
export function avancarRastroAgua(h: HistoricoRastro, a: AmostraRastro): HistoricoRastro {
  const p = h.anterior;
  // O quadro sem passo de física (tela acima de 60 Hz) não é ela parada: a mesma amostra, só o tempo passa.
  if (p && Math.abs(a.tempo - p.tempo) < MESMA_AMOSTRA_S) {
    const c = a.acao ? rastroCriatura(a.profundidade, 0) : null;
    return c && c.aneis > 0
      ? { ...h, epicentros: [...h.epicentros, { x: a.x, z: a.z, t0: a.tempo, forca: c.aneis, tipo: 'acao' as const, dx: 0, dz: 0 }].slice(-MAX_EPICENTROS_AGUA) }
      : h;
  }
  const voltou = p !== null && a.tempo < p.tempo;
  const epicentros = h.epicentros.filter((e) => !voltou && a.tempo - e.t0 < VIDA_EPICENTRO);
  const [dx, dz] = velocidadeRelativaRastro(h, a), v = Math.hypot(dx, dz);
  const contato = rastroCriatura(a.profundidade, v);
  const molhado = contato.aneis > 0;
  const eraMolhado = p !== null && rastroCriatura(p.profundidade, 0).aneis > 0;
  let percorrido = h.percorrido;
  let ponta: EpicentroAgua | null = null;
  const correnteX = a.correnteX ?? 0, correnteZ = a.correnteZ ?? 0;
  const dt = p ? a.tempo - p.tempo : 0;
  const distancia = p ? Math.hypot(a.x - p.x, a.z - p.z) : 0;
  const salto = p !== null && distancia > Math.max(2, dt * 8);
  if (!molhado || !eraMolhado || voltou || salto || v < 0.15) percorrido = 0;
  else if (p && dt > 0) {
    const relativa = v * dt;
    // Parado: frente hidrodinâmica (contra fluxo). Andando: frente do corpo.
    const orientacao = Math.hypot(a.dirX ?? 0, a.dirZ ?? 0);
    const usarCorpo = distancia / dt > 0.08 && orientacao > 1e-4;
    const fx = usarCorpo ? a.dirX! / orientacao : dx / v;
    const fz = usarCorpo ? a.dirZ! / orientacao : dz / v;
    for (let d = PASSO_EPICENTRO - percorrido; d <= relativa + 1e-9; d += PASSO_EPICENTRO) {
      const u = Math.min(1, d / relativa);
      epicentros.push({ x: p.x + (a.x - p.x) * u + fx * RASTRO_FRENTE_CORPO,
        z: p.z + (a.z - p.z) * u + fz * RASTRO_FRENTE_CORPO,
        t0: p.tempo + dt * u, forca: contato.aneis * (0.4 + 0.6 * contato.esteira), tipo: 'passo', dx, dz, correnteX, correnteZ });
    }
    ponta = { x: a.x + fx * RASTRO_FRENTE_CORPO, z: a.z + fz * RASTRO_FRENTE_CORPO, t0: a.tempo,
      forca: contato.aneis * (0.4 + 0.6 * contato.esteira), tipo: 'passo', dx, dz, correnteX, correnteZ };
    percorrido = (percorrido + relativa) % PASSO_EPICENTRO;
    if (percorrido < 1e-9 || PASSO_EPICENTRO - percorrido < 1e-9) percorrido = 0;
  }
  if (molhado && !voltou && !salto && (a.acao || (p !== null && !eraMolhado))) {
    epicentros.push({ x: a.x, z: a.z, t0: a.tempo, forca: contato.aneis, tipo: 'acao', dx: 0, dz: 0 });
  }
  if (epicentros.length > MAX_EPICENTROS_AGUA) epicentros.splice(0, epicentros.length - MAX_EPICENTROS_AGUA);
  return { epicentros, anterior: { ...a }, percorrido, contato, ponta };
}

/** Os epicentros no relógio da água, que andou `atraso` s a mais que o do rastro (a pausa). */
export function adiarEpicentros(epicentros: readonly EpicentroAgua[], atraso: number): readonly EpicentroAgua[] {
  return atraso === 0 ? epicentros : epicentros.map((e) => ({ ...e, t0: e.t0 + atraso }));
}

/** Envelope estilizado, não dispersão Kelvin física. Cada emissão é circular;
 * só perto da tangência radial·Uhat = c/|U| fica forte. O histórico faz a curva. */
export const RASTRO_FRENTE_CORPO = 0.45;
export const RASTRO_ARRASTO = 1;
export const RASTRO_VIDA_CORRENTE = 0.9;
export const RASTRO_RAZAO_ONDA = 0.38;
export const RASTRO_ONDA_MAX = 0.65;
export const RASTRO_TANGENCIA = 0.24;
/** Até esta velocidade (u/s) a emissão é uma ação parada: um anel inteiro, sem o V. */
export const ANDOU_RASTRO = 0.1;
/**
 * c adapta-se para até o rio mínimo deixar rastro, sem alegar limiar físico.
 * Espelho do GLSL de `agua_relevo_view` (o `c` do laço dos epicentros).
 */
export function velocidadeOndaRastro(v: number): number {
  return v > ANDOU_RASTRO ? Math.min(RASTRO_ONDA_MAX, RASTRO_RAZAO_ONDA * v) : RASTRO_ONDA_MAX;
}
/**
 * O envelope angular, sem recorte lateral nem braços retos. Espelho do GLSL de
 * `agua_relevo_view` (o `angular` do laço dos epicentros).
 * @soTeste cópia em TS da conta do shader; `tests/glsl_agua.test.ts` a compara com ele.
 */
export function pesoTangenciaRastro(cosseno: number, v: number, idade: number): number {
  if (!(v > ANDOU_RASTRO)) return 1;
  const largura = RASTRO_TANGENCIA + 0.2 * Math.exp(-Math.max(0, idade) / 0.22);
  const faixa = (cosseno - velocidadeOndaRastro(v) / Math.max(v, 1e-4)) / largura;
  return Math.exp(-faixa * faixa);
}
/**
 * Vida (s) do rastro na água que corre a `velocidade` u/s: parado 3,6 s.
 * Espelho do GLSL de `agua_relevo_view` (o `vidaMax` do laço dos epicentros).
 * @soTeste cópia em TS da conta do shader; `tests/glsl_agua.test.ts` a compara com ele.
 */
export function vidaRastro(velocidade: number): number {
  return VIDA_EPICENTRO / (1 + RASTRO_VIDA_CORRENTE * Math.max(0, velocidade));
}

/** Preserva vizinhos recentes (e tangências): BAIXA encurta, não pontilha a cauda. */
export function selecionarEpicentros(lista: readonly EpicentroAgua[], teto: number): readonly EpicentroAgua[] {
  const n = Math.max(0, Math.min(lista.length, Math.floor(teto)));
  return n ? lista.slice(-n) : [];
}

/** Obstáculo parado na água (rocha, tronco caído): centro e raio em u. */
export interface ObstaculoAgua {
  x: number;
  z: number;
  raio: number;
  /**
   * R8: a forma de verdade (cápsula: a pedra pelo giro, o tronco da raiz à
   * ponta) e a correnteza NO objeto, amostrada uma vez no chunk. Ausente =
   * o círculo de `x, z, raio` parado (lago, teste antigo).
   */
  cap?: Capsula;
  corr?: Correnteza;
  pedra?: boolean;
  /**
   * B45b: a força do padrão (0..1) pela parte do objeto fora d'água e a
   * fervura (0..1) do objeto inteiro abaixo dela (só o "boil", sem anel nem
   * V). Ausentes = 1 e 0 (o objeto de pé na água, como antes).
   */
  forca?: number;
  fervura?: number;
  /** O corte, para refazer a seção na cheia; ausente = a seção não muda (item sem altura). */
  corte?: CorteNaAgua;
  /** O tronco que só toca a água pela cápsula, não pela raiz: fora da lista do padrão, que desenha a raiz. */
  foraDoAntigo?: boolean;
}

/**
 * Os obstáculos que o RASTRO NA ÁGUA desenha, no nível da água desenhada
 * (`sobe`: a cheia, a casca de lama): só quem a superfície corta. O que está inteiro
 * abaixo dela, ou acima, não marca a água.
 *
 * Com `linha` (o CONTORNO NA LINHA D'ÁGUA e os retoques da correnteza), a
 * seção inteira, e o ponto da escolha dos mais perto é o meio dela;
 * `forcaMinima` (ESPUMA NA CORRENTEZA) tira também quem está quase todo
 * afundado. No padrão, o círculo do pé: o da pedra encolhe com o corte, e o do
 * tronco só vale se o corte chega nele.
 */
export function obstaculosDoModo(lista: readonly ObstaculoAgua[], linha = false, forcaMinima = 0, sobe?: SubidaDaAgua): ObstaculoAgua[] {
  const out: ObstaculoAgua[] = [];
  for (const o of lista) {
    const secao = o.corte && sobe ? cortar(o.corte, sobe) : o.cap ? { cap: o.cap, forca: o.forca ?? 1, fervura: o.fervura ?? 0 } : null;
    if (!secao || secao.fervura > 0) continue;
    const { cap, forca } = secao;
    if (linha) {
      if (forca > forcaMinima) out.push({ ...o, cap, forca, x: (cap.ax + cap.bx) / 2, z: (cap.az + cap.bz) / 2 });
      continue;
    }
    if (o.foraDoAntigo) continue;
    const c = o.corte;
    if (!c) out.push(o);
    else if ('pe' in c) out.push({ ...o, raio: o.raio * Math.min(1, cap.r / c.pe.r) });
    else if (Math.min(Math.hypot(cap.ax - o.x, cap.az - o.z), Math.hypot(cap.bx - o.x, cap.bz - o.z)) < o.raio) out.push(o);
  }
  return out;
}

/** Item de flora (só o que a regra lê). */
export interface ItemObstaculo {
  tipo: string;
  /** Malha (o comprimento do tronco caído) e giro em Y (o +X local). */
  malha?: string;
  giro?: number;
  x: number;
  z: number;
  escala: readonly number[];
  /** B45b: a base do item (y de mundo) e a inclinação do tronco ([ângulo, dx, dz]); sem y, a pegada inteira. */
  y?: number;
  inclina?: readonly number[];
  /** R37: a inclinação só do desenho (a caída recente assentada na encosta): a espuma segue o tronco que se vê. */
  assenta?: readonly number[];
  /** Escombro de cratera: submerso quando ela enche, sem anel nem espuma (A7b). */
  escombro?: boolean;
  /** O seixo que ela pisa (margem da montanha): miúdo demais para espuma, e tomaria a vaga da pedra grande. */
  solta?: boolean;
}

/** Raio da pegada por tipo, por unidade de escala do item. */
const RAIO_OBSTACULO: Readonly<Record<string, number>> = { rocha: 0.55, tronco_caido: 0.6 };

/**
 * Rochas e troncos caídos que tocam a água fixa: o centro ou um dos quatro
 * pontos da pegada cai em lago/rio. `aguaEm` é a água fixa no ponto de mundo
 * (`aguaFixaEm`). A flora não nasce em célula de água, então quase todos ficam
 * na margem, meio dentro d'água.
 */
export function obstaculosNaAgua(
  itens: readonly ItemObstaculo[],
  aguaEm: (x: number, z: number) => unknown,
): ObstaculoAgua[] {
  const out: ObstaculoAgua[] = [];
  for (const it of itens) {
    const k = RAIO_OBSTACULO[it.tipo];
    if (k === undefined || it.escombro || it.solta) continue;
    const raio = k * Math.max(...it.escala.map((v) => Math.abs(v)), 0);
    if (!(raio > 0)) continue;
    const pe = capsulaDoItem(it);
    let nivel = Number.NaN;
    const molha = (x: number, z: number): boolean => {
      const a = aguaEm(x, z);
      if (a == null) return false;
      // B45b: o nível da primeira água achada (o centro vem primeiro).
      if (Number.isNaN(nivel)) nivel = nivelDe(a);
      return true;
    };
    // B45c: `tocaAntigo` é o critério da 0.1.106 (o centro ou um dos quatro
    // pontos da pegada); o RASTRO NA ÁGUA ANTIGO desenha só esses.
    const tocaAntigo = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => molha(it.x + dx * raio, it.z + dz * raio)).some(Boolean);
    const toca = tocaAntigo ||
      [0.25, 0.5, 0.75, 1].map((t) => molha(pe.ax + (pe.bx - pe.ax) * t, pe.az + (pe.bz - pe.az) * t)).some(Boolean);
    if (!toca) continue;
    cortesDoItem(it, pe, nivel, aguaEm).forEach((corte, i) => {
      const secao = corte ? cortar(corte) : { cap: pe, forca: 1, fervura: 0 };
      // Fora da água de agora: só a cheia pode trazê-lo.
      const cap = secao?.cap;
      // R8: a correnteza no objeto (a mais rápida em volta dele), uma vez aqui.
      const corr = correntezaNoObstaculo(cap ?? pe, (x, z) => {
        const a = aguaEm(x, z);
        return eAguaFluxo(a) ? fluxoVisual(a, x, z, []) : null;
      });
      const o: ObstaculoAgua = { x: it.x, z: it.z, raio, corr, pedra: it.tipo === 'rocha' };
      if (cap) o.cap = cap;
      if (corte) o.corte = corte;
      if (secao && secao.forca < 1) o.forca = secao.forca;
      if (secao && secao.fervura > 0) o.fervura = secao.fervura;
      if (!tocaAntigo || i > 0) o.foraDoAntigo = true;
      out.push(o);
    });
  }
  return out;
}

const nivelDe = (a: unknown): number => {
  const n = (a as { nivel?: unknown } | null)?.nivel;
  return typeof n === 'number' ? n : Number.NaN;
};

/**
 * O que corta o item na água (`sim/agua_corte`), um por pedaço do tronco. Nele, o nível é
 * o de cada ponto (o rio desce), e na terra o do ponto molhado mais perto.
 * Sem a base (`y`) ou sem nível, `null`: vale a pegada inteira.
 */
function cortesDoItem(it: ItemObstaculo, pe: Capsula, nivel: number, aguaEm: (x: number, z: number) => unknown): (CorteNaAgua | null)[] {
  const { y } = it;
  if (typeof y !== 'number' || !Number.isFinite(nivel)) return [null];
  if (it.tipo !== 'tronco_caido') {
    const { alto, quina } = formaDaPedra(it.malha);
    return [{ pe, y, alto: alto * Math.abs(it.escala[1] ?? it.escala[0] ?? 1), quina, nivel }];
  }
  return pedacosDoTronco(it.malha).map((p) => {
    const tronco = eixoDoTronco(p, { ...it, y }, it.inclina ?? it.assenta).map((e) => ({ ...e, nivel: nivelDe(aguaEm(e.x, e.z)) }));
    const molhados = tronco.flatMap((e, i) => (Number.isFinite(e.nivel) ? [i] : []));
    return { tronco: tronco.map((e, i) => {
      if (Number.isFinite(e.nivel)) return e;
      const perto = molhados.reduce((m, k) => (Math.abs(k - i) < Math.abs(m - i) ? k : m), molhados[0] ?? -1);
      return { ...e, nivel: perto < 0 ? nivel : tronco[perto].nivel };
    }) };
  });
}

const eAguaFluxo = (a: unknown): a is AguaFluxo =>
  !!a && typeof a === 'object' && 'direcao' in a && 'declive' in a && 'tipo' in a;

/**
 * R8: a pegada do item na água como cápsula. Pedra: um ovo curto pelo giro
 * (`FORMA_PEDRA`). Tronco caído: da raiz (a origem da
 * malha, na margem) até a ponta, em +X local girado.
 */
export function capsulaDoItem(it: ItemObstaculo): Capsula {
  const g = it.giro ?? 0;
  const ux = Math.cos(g), uz = -Math.sin(g);
  const sx = Math.abs(it.escala[0] ?? 1), sz = Math.abs(it.escala[2] ?? sx);
  if (it.tipo === 'tronco_caido') {
    // B45b: inclinado (a ponta descendo para a água), o comprimento no chão encurta.
    const L = (COMPRIMENTO_CAIDO[formaDaCaida(it.malha ?? '')] ?? 3.7) * sx * Math.cos(it.inclina?.[0] ?? 0);
    const r = 0.16 * sx;
    return { ax: it.x, az: it.z, bx: it.x + ux * L, bz: it.z + uz * L, r };
  }
  const { meia, r } = formaDaPedra(it.malha), h = meia * sx;
  return { ax: it.x - ux * h, az: it.z - uz * h, bx: it.x + ux * h, bz: it.z + uz * h, r: r * sz };
}

/**
 * Os `max` obstáculos mais perto de `(x, z)` (empate pela ordem da lista), em
 * ordem de distância — o shader recebe só esses, por quadro.
 */
export function obstaculosPerto(lista: readonly ObstaculoAgua[], x: number, z: number, max: number): ObstaculoAgua[] {
  if (max <= 0) return [];
  return lista
    .map((o, i) => ({ o, i, d: Math.hypot(o.x - x, o.z - z) }))
    .sort((a, b) => a.d - b.d || a.i - b.i)
    .slice(0, max)
    .map((e) => e.o);
}

/**
 * N1 (2026-12-15): o mesmo resultado de `obstaculosPerto`, sem ordenar a
 * lista inteira: guarda só os `max` melhores, inseridos na ordem (distância,
 * índice) — o empate fica com o de menor índice, como no `sort` estável.
 * Distância NaN (coordenada inválida) cai na conta antiga.
 */
export function obstaculosMaisPerto(lista: readonly ObstaculoAgua[], x: number, z: number, max: number): ObstaculoAgua[] {
  if (max <= 0) return [];
  const n = Math.min(Math.floor(max), lista.length);
  if (!(n > 0)) return obstaculosPerto(lista, x, z, max);
  const ds: number[] = [];
  const os: ObstaculoAgua[] = [];
  for (let i = 0; i < lista.length; i++) {
    const o = lista[i];
    const d = Math.hypot(o.x - x, o.z - z);
    if (Number.isNaN(d)) return obstaculosPerto(lista, x, z, max);
    if (ds.length === n && !(d < ds[n - 1])) continue;
    // Depois de todos com distância ≤ d (os de índice menor ficam na frente).
    let k = ds.length;
    while (k > 0 && ds[k - 1] > d) k--;
    ds.splice(k, 0, d);
    os.splice(k, 0, o);
    if (ds.length > n) { ds.pop(); os.pop(); }
  }
  return os;
}
