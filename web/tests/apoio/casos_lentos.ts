import type { Reporter, TestModule } from 'vitest/node';

/** Fração do limite a partir da qual o caso é avisado: o runner lento leva ~1,6× o tempo do bom. */
const PERTO = 0.6;

/** Os casos perto do limite de cada um: aparecem antes de um runner lento derrubar o CI. */
export function casosLentos(casos: Iterable<{ nome: string; ms: number; limiteMs: number }>): string[] {
  return [...casos].filter((c) => c.ms >= c.limiteMs * PERTO).sort((a, b) => b.ms / b.limiteMs - a.ms / a.limiteMs)
    .map((c) => `${(c.ms / 1000).toFixed(1)} s de ${c.limiteMs / 1000} s  ${c.nome}`);
}

/** Imprime os casos lentos no fim da suíte; no CI, também como aviso na página do run. */
export class AvisoDeCasosLentos implements Reporter {
  private readonly limiteMs: number;

  constructor(limiteMs: number) {
    this.limiteMs = limiteMs;
  }

  onTestRunEnd(modulos: readonly TestModule[]): void {
    const lentos = casosLentos(modulos.flatMap((m) => {
      const casos = [...m.children.allTests()].map((t) => ({
        nome: `${m.relativeModuleId} > ${t.fullName}`,
        ms: t.diagnostic()?.duration ?? 0,
        limiteMs: t.options.timeout ?? this.limiteMs,
      }));
      // O que o arquivo gastou fora dos casos é dos `beforeAll` e afins, que têm o mesmo limite.
      const ganchos = m.diagnostic().duration - casos.reduce((s, c) => s + c.ms, 0);
      return [...casos, { nome: `${m.relativeModuleId} > beforeAll e outros ganchos`, ms: ganchos, limiteMs: this.limiteMs }];
    }));
    if (!lentos.length) return;
    const titulo = `${lentos.length} caso(s) perto do limite de tempo`;
    console.log(`\n${titulo}: dividir (guia web, "Testes lentos")\n${lentos.join('\n')}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::warning title=${titulo}::${lentos.join('\n').replaceAll('%', '%25').replaceAll('\n', '%0A')}`);
  }
}
