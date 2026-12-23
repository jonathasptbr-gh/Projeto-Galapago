import type { Reporter, TestModule } from 'vitest/node';

/** Fração do limite a partir da qual o caso é avisado: o runner lento leva ~1,6× o tempo do bom. */
const PERTO = 0.6;

/** Os casos que passaram, mas perto do limite por caso: aparecem antes de um runner lento derrubar o CI. */
export function casosLentos(casos: Iterable<{ nome: string; ms: number }>, limiteMs: number): string[] {
  return [...casos].filter((c) => c.ms >= limiteMs * PERTO).sort((a, b) => b.ms - a.ms)
    .map((c) => `${(c.ms / 1000).toFixed(1)} s  ${c.nome}`);
}

/** Imprime os casos lentos no fim da suíte; no CI, também como aviso na página do run. */
export class AvisoDeCasosLentos implements Reporter {
  constructor(private readonly limiteMs: number) {}

  onTestRunEnd(modulos: readonly TestModule[]): void {
    const casos = modulos.flatMap((m) => [...m.children.allTests()].map((t) => ({
      nome: `${m.relativeModuleId} > ${t.fullName}`, ms: t.diagnostic()?.duration ?? 0,
    })));
    const lentos = casosLentos(casos, this.limiteMs);
    if (!lentos.length) return;
    const titulo = `${lentos.length} caso(s) perto do limite de ${this.limiteMs / 1000} s: dividir (guia web, "Testes lentos")`;
    console.log(`\n${titulo}\n${lentos.join('\n')}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::warning title=${titulo}::${lentos.join('%0A')}`);
  }
}
