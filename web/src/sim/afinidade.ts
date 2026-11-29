import { Rng, clamp } from './rng';
import type { Comando } from './comandos';
import type { Vec2 } from './vec';
import afinidadeJson from '../data/afinidade.json';

export type Decisao = 'obedece' | 'hesita' | 'reinterpreta' | 'desobedece';
export type Modo = 'sincronia' | 'autonomia';

export const DECISOES: Decisao[] = ['obedece', 'hesita', 'reinterpreta', 'desobedece'];
export const MODOS: Modo[] = ['sincronia', 'autonomia'];

export interface AfinidadeConfig {
  estado_inicial: {
    temperamento: Record<string, number>;
    humor: number;
    afinidade: number;
    modo: Modo;
  };
  pesos: Record<Decisao, Record<string, number>>;
  afinidade_peso: Record<Decisao, number>;
  humor_peso: Record<Decisao, number>;
  modo_ajuste: Record<Modo, Record<Decisao, number>>;
  sincronia_limiar: number;
  hesita_atraso_s: number;
  reinterpreta_desvio_px: number;
  ganhos: Record<Decisao, { afinidade: number; humor: number }>;
}

export interface DecisaoResult {
  decisao: Decisao;
  atraso_s: number;
  comando: Comando | null;
}

export function config(): AfinidadeConfig {
  return afinidadeJson as unknown as AfinidadeConfig;
}

export class Afinidade {
  readonly cfg: AfinidadeConfig | null;
  temperamento: Record<string, number> = {};
  humor = 0;
  afinidade = 0;
  modo: Modo = 'sincronia';

  constructor(cfg: AfinidadeConfig | null = config()) {
    this.cfg = cfg;
    if (!cfg) return;
    const e = cfg.estado_inicial;
    this.temperamento = { ...e.temperamento };
    this.humor = clamp(e.humor, 0, 1);
    this.afinidade = clamp(e.afinidade, 0, 1);
    this.modo = e.modo;
  }

  static novo(cfg: AfinidadeConfig | null = config()): Afinidade {
    return new Afinidade(cfg);
  }

  probabilidades(): Record<Decisao, number> | null {
    const cfg = this.cfg;
    if (!cfg) return null;
    const bruto: Record<Decisao, number> = { obedece: 0, hesita: 0, reinterpreta: 0, desobedece: 0 };
    let total = 0;
    for (const d of DECISOES) {
      let s = 0;
      const pesos = cfg.pesos[d];
      for (const t of Object.keys(pesos)) s += pesos[t] * (this.temperamento[t] ?? 0);
      s += cfg.afinidade_peso[d] * this.afinidade;
      s += cfg.humor_peso[d] * this.humor;
      s += cfg.modo_ajuste[this.modo]?.[d] ?? 0;
      s = Math.max(0, s);
      bruto[d] = s;
      total += s;
    }
    const p: Record<Decisao, number> = { obedece: 0, hesita: 0, reinterpreta: 0, desobedece: 0 };
    for (const d of DECISOES) p[d] = total > 0 ? bruto[d] / total : 0;
    return p;
  }

  decidir(comando: Comando | null, rng: Rng): DecisaoResult | null {
    const cfg = this.cfg;
    if (!comando || !cfg) return null;
    if (this.modo === 'sincronia' && this.afinidade >= cfg.sincronia_limiar) {
      return { decisao: 'obedece', atraso_s: 0, comando };
    }
    const p = this.probabilidades();
    if (!p) return { decisao: 'obedece', atraso_s: 0, comando };
    let total = 0;
    for (const d of DECISOES) total += p[d];
    if (total <= 0) return { decisao: 'obedece', atraso_s: 0, comando };
    const r = rng.next();
    let acumulado = 0;
    for (const d of DECISOES) {
      acumulado += p[d];
      if (r <= acumulado) return this.executar(d, comando, rng);
    }
    return this.executar('obedece', comando, rng);
  }

  private executar(decisao: Decisao, comando: Comando, rng: Rng): DecisaoResult {
    const cfg = this.cfg!;
    if (decisao === 'hesita') return { decisao, atraso_s: cfg.hesita_atraso_s, comando };
    if (decisao === 'reinterpreta') return { decisao, atraso_s: 0, comando: this.reinterpretar(comando, rng) };
    if (decisao === 'desobedece') return { decisao, atraso_s: 0, comando: null };
    return { decisao: 'obedece', atraso_s: 0, comando };
  }

  private reinterpretar(comando: Comando, rng: Rng): Comando {
    const cfg = this.cfg!;
    const c: Comando = {
      ...comando,
      alvo: { ...comando.alvo },
      pontos: comando.pontos.map((p) => ({ ...p })),
      direcao: { ...comando.direcao },
    };
    const angulo = rng.next() * Math.PI * 2;
    const desvio: Vec2 = {
      x: Math.cos(angulo) * cfg.reinterpreta_desvio_px,
      y: Math.sin(angulo) * cfg.reinterpreta_desvio_px,
    };
    if (c.acao === 'mover') {
      if (!c.pontos.length) {
        c.alvo = { x: c.alvo.x + desvio.x, y: c.alvo.y + desvio.y };
      } else {
        const last = c.pontos[c.pontos.length - 1];
        c.pontos[c.pontos.length - 1] = { x: last.x + desvio.x, y: last.y + desvio.y };
      }
    } else {
      c.alvo = { x: c.alvo.x + desvio.x, y: c.alvo.y + desvio.y };
    }
    return c;
  }

  registrar(dec: DecisaoResult | null): void {
    const cfg = this.cfg;
    if (!cfg || !dec) return;
    const g = cfg.ganhos[dec.decisao];
    if (!g) return;
    this.afinidade = clamp(this.afinidade + g.afinidade, 0, 1);
    this.humor = clamp(this.humor + g.humor, 0, 1);
  }
}
