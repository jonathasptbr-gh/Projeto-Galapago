import type { Reporter, TestModule } from 'vitest/node';
// @ts-expect-error ferramenta em .mjs, sem tipos
import { ARQUIVO_PESADO } from '../../../tools/e2e_partes.mjs';

/** Fração do limite a partir da qual o caso é avisado: o runner lento leva ~1,6× o tempo do bom. */
const PERTO = 0.6;

/** Os casos perto do limite de cada um: aparecem antes de um runner lento derrubar o CI. */
export function casosLentos(casos: Iterable<{ nome: string; ms: number; limiteMs: number }>): string[] {
  return [...casos].filter((c) => c.ms >= c.limiteMs * PERTO).sort((a, b) => b.ms / b.limiteMs - a.ms / a.limiteMs)
    .map((c) => `${(c.ms / 1000).toFixed(1)} s de ${c.limiteMs / 1000} s  ${c.nome}`);
}

/** Os arquivos que pesam demais para o grupo rápido, o mais longo primeiro. */
export function arquivosPesados(arquivos: Iterable<{ nome: string; ms: number }>): string[] {
  return [...arquivos].filter((a) => a.ms >= ARQUIVO_PESADO * 1000).sort((a, b) => b.ms - a.ms)
    .map((a) => `${(a.ms / 1000).toFixed(1)} s  ${a.nome}`);
}

/** No fim da suíte; no CI, também como aviso na página do run, que não reprova nada. */
function avisar(titulo: string, conselho: string, linhas: readonly string[]): void {
  if (!linhas.length) return;
  console.log(`\n${titulo}: ${conselho}\n${linhas.join('\n')}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::warning title=${titulo}::${[conselho, ...linhas].join('\n').replaceAll('%', '%25').replaceAll('\n', '%0A')}`);
}

/**
 * Só no grupo rápido: aponta o arquivo que passou do teto, que ninguém mede quando nasce. Avisa e não reprova,
 * porque o tempo varia de uma máquina para outra. `tools/estado.sh --ci` repete o aviso.
 */
export class AvisoDeArquivosPesados implements Reporter {
  onTestRunEnd(modulos: readonly TestModule[]): void {
    const pesados = arquivosPesados(modulos.map((m) => ({ nome: m.relativeModuleId, ms: m.diagnostic().duration })));
    avisar(`${pesados.length} arquivo(s) do grupo rápido com ${ARQUIVO_PESADO} s ou mais`,
      'rodar `node tools/e2e_partes.mjs --medir` e publicar o tempos.json; quem passa na média de várias rodadas vai para o completo', pesados);
  }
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
    avisar(`${lentos.length} caso(s) perto do limite de tempo`, 'dividir (guia web, "Testes lentos")', lentos);
  }
}
