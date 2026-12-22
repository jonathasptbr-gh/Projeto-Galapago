import { clamp01 } from './rng';

/**
 * LEITURA DOS NÚMEROS DE DESIGN — os leitores que todo módulo usa contra a
 * sua reserva: valor de tipo errado, NaN ou infinito cai no padrão e não
 * contamina a conta. Quem apara e quem descarta tem nome diferente.
 */

export type Registro = Record<string, unknown>;

/** É dicionário (e não array)? */
export function ehRegistro(v: unknown): v is Registro {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Valor que é dicionário (e não array); senão, `null`. */
export function registro(v: unknown): Registro | null {
  return ehRegistro(v) ? v : null;
}

/** A seção `nome` de um cfg; ausente ou de outro tipo, vazia (cada campo cai na sua reserva). */
export function secao(cfg: unknown, nome: string): Registro {
  return registro(registro(cfg)?.[nome]) ?? {};
}

/** É número, e nem NaN nem infinito? */
export function finito(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Número finito, ou a reserva. */
export function numero(v: unknown, padrao: number): number {
  return finito(v) ? v : padrao;
}

/** Número positivo; zero ou negativo cai na reserva. */
export function positivo(v: unknown, padrao: number): number {
  const n = numero(v, padrao);
  return n > 0 ? n : padrao;
}

/** Taxa: negativa cai na reserva; zero vale. */
export function taxa(v: unknown, padrao: number): number {
  const n = numero(v, padrao);
  return n >= 0 ? n : padrao;
}

/** Fração 0..1: fora da faixa é APARADA; lixo cai na reserva. */
export function fracao(v: unknown, padrao: number): number {
  return clamp01(numero(v, padrao));
}

/** Três números (cor, vetor), cada um com a sua reserva; sem os três, a reserva inteira. */
export function triplo(v: unknown, padrao: readonly [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return [padrao[0], padrao[1], padrao[2]];
  return [numero(v[0], padrao[0]), numero(v[1], padrao[1]), numero(v[2], padrao[2])];
}

/** `triplo` com cada componente aparado em 0..1 (cor). */
export function triploAparado(v: unknown, padrao: readonly [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return [padrao[0], padrao[1], padrao[2]];
  return [fracao(v[0], padrao[0]), fracao(v[1], padrao[1]), fracao(v[2], padrao[2])];
}

/** Texto não vazio, ou a reserva. */
export function texto(v: unknown, padrao: string): string {
  return typeof v === 'string' && v ? v : padrao;
}

/**
 * Os números de `cfg` na forma do `padrao` (seção → chave → número): o que
 * faltar ou não for número finito vale o do `padrao`, e só entram as chaves dele.
 */
export function numerosDe<T extends Record<string, Record<string, number>>>(cfg: unknown, padrao: T): T {
  const out: Record<string, Record<string, number>> = {};
  for (const nome of Object.keys(padrao)) {
    const s = secao(cfg, nome);
    out[nome] = {};
    for (const chave of Object.keys(padrao[nome])) out[nome][chave] = numero(s[chave], padrao[nome][chave]);
  }
  return out as T;
}

/** Cópia profunda de um valor de configuração. */
export function clonar(v: unknown): unknown {
  const r = registro(v);
  if (!r) return Array.isArray(v) ? v.map(clonar) : v;
  const out: Registro = {};
  for (const chave of Object.keys(r)) out[chave] = clonar(r[chave]);
  return out;
}

/**
 * Mescla `sobre` no `base`, seção a seção (cfg parcial é aceito), sem tocar em
 * nenhum dos dois. Valor que não é dicionário sobrescreve, mesmo de tipo
 * errado: quem lê o número cai na reserva.
 */
export function mesclar(base: Registro, sobre: unknown): Registro {
  const out = clonar(base) as Registro;
  const s = registro(sobre);
  if (!s) return out;
  for (const chave of Object.keys(s)) {
    const v = s[chave];
    const atual = registro(out[chave]);
    const novo = registro(v);
    out[chave] = atual && novo ? mesclar(atual, novo) : v;
  }
  return out;
}
