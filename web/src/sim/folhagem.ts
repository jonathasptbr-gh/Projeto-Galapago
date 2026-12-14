/**
 * FOLHAGEM — LÓGICA PURA (fatia "folhagem" do plano de clima, 2026-11-29).
 *
 * O operador pediu que as folhas e a vegetação respondessem ao clima e à
 * estação: neve acumulada nas copas, árvores perdendo folha no inverno, chuva
 * deixando a folha molhada/brilhante, primavera mais viva e outono
 * amarelo/vermelho/marrom. Nada de asset novo: a cena já tem as copas
 * instanciadas e o que muda é a cor, a neve por cima e o brilho (§CLIMA 4.4).
 *
 * Aqui mora só o que é REGRA: a paleta de cada estação e a integração de dois
 * canais contínuos (neve nas folhas e molhado). O desenho — patch de shader,
 * uniforms — é `web/src/folhagem_view.ts`.
 *
 * PURO, como o resto da `sim/`: sem DOM, sem `three`, sem `Math.random`, sem
 * relógio real. Nada aqui sorteia: a mesma sequência de passos dá o mesmo
 * resultado, e cfg ausente ou inválido cai na reserva.
 *
 * Unidades: `passoNeveCopa` recebe `dt` em SEGUNDOS DE JOGO (já multiplicado
 * pelo acelerador, como a `superficie`); `passoMolhado` recebe `dtReal` em
 * segundos de relógio, porque a folha molhada é resposta visual imediata e não
 * deve secar instantaneamente em 1000×.
 *
 * Números de design: `dados/folhagem.json` (cópia em `web/src/data/`); o
 * `PADRAO` abaixo repete os MESMOS valores, no padrão de `sim/agua.ts` e
 * `sim/superficie.ts`.
 */

import { clamp, clamp01 } from './rng';
import { DIAS_DE_VIRADA_PADRAO, pesoDaVirada } from './tempo';

/** Paleta de desenho de UMA estação (todos os campos 0..1). */
export interface PaletaFolhagem {
  /** Primeira cor-alvo das copas (a instância escolhe entre A e B pelo hash). */
  cor_a: [number, number, number];
  /** Segunda cor-alvo das copas. */
  cor_b: [number, number, number];
  /** Quanto a cor do vértice é puxada para a paleta. */
  mistura: number;
  /** Fração de tufos de folha que some (0 no verão, alta no inverno). */
  queda: number;
  /** Força do especular quando a folha está molhada. */
  brilho: number;
}

/** Configuração lida do JSON; TUDO opcional, com reserva no `PADRAO`. */
export interface FolhagemCfg {
  /** As quatro estações, na ordem do ano (primavera … inverno). */
  estacoes?: unknown[];
  /** Acúmulo/degelo da neve nas folhas. */
  neve_copa?: Record<string, unknown>;
  /** Resposta da folha à chuva. */
  molhado?: Record<string, unknown>;
}

/** A reserva: os mesmos valores de `dados/folhagem.json` (sem o `_leia`). */
export const PADRAO = {
  estacoes: [
    { cor_a: [0.52, 0.82, 0.34], cor_b: [0.66, 0.88, 0.4], mistura: 0.3, queda: 0.04, brilho: 0.45 },
    { cor_a: [0.42, 0.72, 0.32], cor_b: [0.5, 0.78, 0.36], mistura: 0.1, queda: 0, brilho: 0.35 },
    { cor_a: [0.94, 0.7, 0.24], cor_b: [0.82, 0.34, 0.2], mistura: 0.62, queda: 0.45, brilho: 0.42 },
    { cor_a: [0.46, 0.4, 0.32], cor_b: [0.38, 0.33, 0.28], mistura: 0.72, queda: 0.7, brilho: 0.3 },
  ] as PaletaFolhagem[],
  neve_copa: { neve_por_s: 0.0003, degelo_c: 3, degelo_por_s: 0.0000875, limiar_c: 4.5 },
  molhado: { tempo_s: 1.5, escurece: 0.12 },
};

/** A seção `neve_copa` já validada. */
interface NeveCopa {
  neve_por_s: number;
  degelo_c: number;
  degelo_por_s: number;
  limiar_c: number;
}

/**
 * A seção `molhado` já validada. `escurece` fica de fora de propósito: é valor
 * de DESENHO (compilado como constante em `folhagem_view.ts`), não regra.
 */
interface Molhado {
  tempo_s: number;
}

/** Valor numérico finito, ou a reserva. */
function numero(v: unknown, padrao: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : padrao;
}

/** Taxa nunca negativa (negativa cai na reserva). */
function taxa(v: unknown, padrao: number): number {
  const n = numero(v, padrao);
  return n >= 0 ? n : padrao;
}

/** Fração 0..1 (clima, mistura, queda, brilho). */
function fracao(v: unknown, padrao: number): number {
  return clamp01(numero(v, padrao));
}

/** Registro não-array, para as seções do cfg. */
function registro(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** Cor-alvo: RGB em 0..1 (canal inválido cai no da reserva). */
function cor(v: unknown, padrao: readonly [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return [padrao[0], padrao[1], padrao[2]];
  return [fracao(v[0], padrao[0]), fracao(v[1], padrao[1]), fracao(v[2], padrao[2])];
}

/** Seção `neve_copa` do cfg, com reserva campo a campo. */
function neveDe(cfg: FolhagemCfg | null | undefined): NeveCopa {
  const se = registro(registro(cfg)?.neve_copa) ?? {};
  return {
    neve_por_s: taxa(se.neve_por_s, PADRAO.neve_copa.neve_por_s),
    degelo_c: numero(se.degelo_c, PADRAO.neve_copa.degelo_c),
    degelo_por_s: taxa(se.degelo_por_s, PADRAO.neve_copa.degelo_por_s),
    limiar_c: numero(se.limiar_c, PADRAO.neve_copa.limiar_c),
  };
}

/** Seção `molhado` do cfg, com reserva campo a campo. */
function molhadoDe(cfg: FolhagemCfg | null | undefined): Molhado {
  const mo = registro(registro(cfg)?.molhado) ?? {};
  const tempo = numero(mo.tempo_s, PADRAO.molhado.tempo_s);
  return {
    // Meia-vida zero/negativa não faz sentido: cai na reserva.
    tempo_s: tempo > 0 ? tempo : PADRAO.molhado.tempo_s,
  };
}

/** Estação inteira em 0..3; fora da faixa/NaN cai na primavera. */
function estacaoDe(estacao: number): number {
  return Number.isFinite(estacao) ? clamp(Math.floor(estacao), 0, 3) : 0;
}

/**
 * A paleta da estação. Lê as quatro estações do JSON (a reserva do código tem
 * os MESMOS valores, então cfg ausente devolve a mesma paleta).
 */
export function paletaDaEstacao(cfg: FolhagemCfg, estacao: number): PaletaFolhagem {
  const raiz = registro(cfg) ?? {};
  const lista = Array.isArray(raiz.estacoes) ? raiz.estacoes : [];
  const est = estacaoDe(estacao);
  const vindo = registro(lista[est]) ?? {};
  const padrao = PADRAO.estacoes[est];
  return {
    cor_a: cor(vindo.cor_a, padrao.cor_a),
    cor_b: cor(vindo.cor_b, padrao.cor_b),
    mistura: fracao(vindo.mistura, padrao.mistura),
    queda: fracao(vindo.queda, padrao.queda),
    brilho: fracao(vindo.brilho, padrao.brilho),
  };
}

/** Fração do ano da rampa de virada: a mesma semana do relógio (7 de 112 dias). */
export const VIRADA_FRACAO_ANO = DIAS_DE_VIRADA_PADRAO / 112;

/**
 * B8 (virada suave; operador, 2026-12-14): a paleta na fração do ano `f`
 * (0 = começo da primavera). Nos primeiros `virada` do ano de cada estação
 * (uma semana, como a temperatura do `sim/tempo`) ela sai da paleta da
 * estação anterior e chega à da atual em smoothstep — cores, mistura, queda
 * e brilho. Assim a copa amarela no começo do outono e brota no começo da
 * primavera, sem degrau à meia-noite da virada. Depois da semana, é a paleta
 * da estação, igual a `paletaDaEstacao`.
 */
export function paletaDoAno(cfg: FolhagemCfg, f: number, virada = VIRADA_FRACAO_ANO): PaletaFolhagem {
  const x = Number.isFinite(f) ? f - Math.floor(f) : 0;
  const est = Math.min(3, Math.floor(x * 4));
  const atual = paletaDaEstacao(cfg, est);
  const peso = pesoDaVirada(x - est / 4, virada);
  if (peso >= 1) return atual;
  const ant = paletaDaEstacao(cfg, (est + 3) % 4);
  const mix = (a: number, b: number): number => a + (b - a) * peso;
  const mixCor = (a: readonly number[], b: readonly number[]): [number, number, number] => [
    mix(a[0], b[0]),
    mix(a[1], b[1]),
    mix(a[2], b[2]),
  ];
  return {
    cor_a: mixCor(ant.cor_a, atual.cor_a),
    cor_b: mixCor(ant.cor_b, atual.cor_b),
    mistura: mix(ant.mistura, atual.mistura),
    queda: mix(ant.queda, atual.queda),
    brilho: mix(ant.brilho, atual.brilho),
  };
}

/**
 * Integra a neve nas copas. `dt` em SEGUNDOS DE JOGO.
 *
 * - abaixo de `limiar_c` (4,5 °C) a neve pousa a `neve_por_s × clima.neve`;
 * - acima de `degelo_c` (3 °C) derrete a `degelo_por_s × (temperatura − 3)`;
 * - a taxa é por SEGUNDO DE JOGO, não por segundo real: no relógio normal
 *   1 s real ≈ 224 s de jogo (dia de ~6,4 min, item 5), então 0,0003/s enche
 *   a copa em ~56 min de jogo ≈ 15 s reais, quase o ritmo real do dia de 24 min
 *   (era 0,0012/s com 1 s real = 60 s de jogo; taxa dividida por 4);
 * - satura em 0..1; `dt` 0, negativo ou não-finito não muda nada.
 *
 * `clima.chuva` faz parte do contrato de clima mas não entra aqui: nesta fatia
 * a chuva não lava a neve da folha (o degelo é só por temperatura), como no
 * chão da `sim/superficie.ts`.
 */
export function passoNeveCopa(
  neve: number,
  dt: number,
  clima: { neve: number; chuva: number; temperatura: number },
  cfg: FolhagemCfg
): number {
  const atual = clamp01(numero(neve, 0));
  const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
  if (d <= 0) return atual;

  const c = neveDe(cfg);
  const nevada = fracao(clima?.neve, 0);
  const temp = numero(clima?.temperatura, 0);

  let n = atual;
  if (temp < c.limiar_c && nevada > 0) n += c.neve_por_s * nevada * d;
  if (temp > c.degelo_c) n -= c.degelo_por_s * (temp - c.degelo_c) * d;
  return clamp01(n);
}

/**
 * Quanto as folhas estão molhadas (0..1), perseguindo `chuva` em meia-vida de
 * `molhado.tempo_s` (1,5 s): depois de 1,5 s de chuva cheia, metade do caminho.
 * `dtReal` em segundos de relógio; dt 0, negativo ou não-finito não mexe.
 */
export function passoMolhado(
  molhado: number,
  dtReal: number,
  chuva: number,
  cfg: FolhagemCfg
): number {
  const atual = clamp01(numero(molhado, 0));
  const d = Number.isFinite(dtReal) && dtReal > 0 ? dtReal : 0;
  if (d <= 0) return atual;

  const alvo = fracao(chuva, 0);
  const k = Math.pow(0.5, d / molhadoDe(cfg).tempo_s);
  if (!Number.isFinite(k)) return atual;
  return clamp01(alvo + (atual - alvo) * k);
}

/**
 * T3 — desfolha gradual (decisão do operador, 2026-12-14): a fração das
 * folhas da copa caduca que já caiu, pela fração do ano `f` (primavera
 * 0–0,25, verão até 0,5, outono até 0,75, inverno até 1). A copa brota no
 * começo da primavera (de toda caída a cheia até 0,08), fica cheia no verão,
 * perde as folhas aos poucos no outono (de 0,52 a 0,74, curva suave) e fica
 * nua no inverno. O shader some com cada cartão quando o
 * sorteio dele (o billboard do miolo primeiro) fica abaixo deste valor.
 * Perenes não usam.
 *
 * B31 (2026-12-14): a brotação era no começo da primavera (0–0,08), e o jogo
 * novo começa no dia 0 da primavera às 9 h (f ≈ 0,003): as árvores nasciam
 * nuas (0,995) e ficavam assim ~1 h de tempo real. Decisão do operador
 * (2026-12-14): a brotação volta ao começo da primavera e o jogo novo começa
 * DEPOIS dela, no dia 9 (o primeiro com a copa cheia; `inicio` do
 * `calendario.json`).
 */
export function desfolhaGradual(f: number): number {
  if (!Number.isFinite(f)) return 0;
  const x = f - Math.floor(f);
  const suave = (a: number, b: number, v: number): number => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  if (x < 0.25) return 1 - suave(0, 0.08, x);
  if (x < 0.5) return 0;
  if (x < 0.75) return suave(0.52, 0.74, x);
  return 1;
}
