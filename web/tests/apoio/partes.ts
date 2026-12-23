import { relative, resolve } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
// @ts-expect-error ferramenta em .mjs, sem tipos
import { ARQUIVO_LEVE, repartir } from '../../../tools/e2e_partes.mjs';
import tempos from '../tempos.json' with { type: 'json' };

const SEGUNDOS: Readonly<Record<string, number>> = tempos;

/** A suíte pelo tempo de cada arquivo (`tests/tempos.json`): `--shard` de mesmo tempo, e o mais longo primeiro. */
export class PartesPorTempo extends BaseSequencer {
  private nome(spec: TestSpecification): string {
    return relative(resolve(this.ctx.config.root, 'tests'), spec.moduleId).replaceAll('\\', '/');
  }

  override async shard(specs: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    const meus = new Set<string>(repartir(specs.map((s) => this.nome(s)), SEGUNDOS, count, ARQUIVO_LEVE)[index - 1].testes);
    return specs.filter((s) => meus.has(this.nome(s)));
  }

  override async sort(specs: TestSpecification[]): Promise<TestSpecification[]> {
    const peso = (s: TestSpecification): number => SEGUNDOS[this.nome(s)] ?? ARQUIVO_LEVE;
    return [...specs].sort((a, b) => peso(b) - peso(a));
  }
}
