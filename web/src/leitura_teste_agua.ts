/**
 * A leitura do TESTE DA ÁGUA, DO CHÃO E DAS COPAS em português simples: quanto a água enxuta poupa além de tirar o
 * contato, e quanto poupa a copa sem a conta do furo. As réguas são as do estudo do S20 FE: abaixo de `POUCO_MS` não
 * rende, de `RENDE_MS` para cima vale a obra, e no meio (ou com as faixas se cruzando) a resposta é repetir. Pura.
 */
import type { EtapaMedida } from './sim/mapa_testes';
import { fmt as n } from './teste_gpu';

/** O TESTE DE GPU de um lugar, como sai em `gpu` do resultado. */
export interface GpuDoLugar {
  estacao: string;
  aviso: string | null;
  estado?: string;
  motivo?: string | null;
  erros?: string[];
  nao_medidas?: string[];
  etapas_quebradas?: string[];
  relogio?: [number | null, number | null] | null;
  relogio_cheio?: boolean | null;
  resultado?: { etapas?: EtapaMedida[] } | null;
}
export interface SecaoDaLeitura { titulo: string; linhas: string[] }

const RENDE_MS = 5;
const POUCO_MS = 3;
/** O corte de verdade nas copas guarda a conta perto do furo: rende uns dois terços do que o teste mostra. */
const PARTE_DO_CORTE = 2 / 3;
const NOMES: Readonly<Record<string, string>> = {
  agua: 'a água inteira', 'agua-contato': 'a água sem o contato', 'agua-enxuta': 'a água enxuta', 'agua-lastro': 'a enxuta com lastro',
  chao: 'o chão inteiro', 'chao-sem-pedra': 'a pedra e o cascalho do chão', copas: 'as copas inteiras', 'copa-sem-furo': 'a copa sem furo',
};
export const nomeDaEtapa = (id: string): string => NOMES[id] ?? id;

/** Uma diferença (ms) com a faixa, a parte do quadro (%) e o relógio mais baixo em que se mediu (fração do pleno). */
interface Diferenca { ms: number; faixa: [number, number]; pct: number; relogio: number }
type Veredito = 'rende' | 'nao' | 'repetir';

/** Relógio baixo aumenta os ms: para render, a diferença tem de passar da régua também no pleno. */
function veredito(d: Diferenca): Veredito {
  if (d.ms * d.relogio >= RENDE_MS && d.faixa[0] > 0) return 'rende';
  return d.ms < POUCO_MS && d.faixa[1] < RENDE_MS ? 'nao' : 'repetir';
}

/** Só o que vale: cena certa, programa pronto e aceito, etapa medida até o fim. */
function medidasQueValem(g: GpuDoLugar | undefined): Map<string, EtapaMedida> {
  if (!g || g.aviso) return new Map();
  // A interrupção corta a última no meio, com poucos blocos.
  const etapas = (g.resultado?.etapas ?? []).slice(0, g.estado === 'interrompido' ? -1 : undefined);
  const semPrograma = (e: EtapaMedida): boolean => !!g.etapas_quebradas?.includes(e.id) || !!g.erros?.some((x) => x.startsWith(`${e.rotulo}: programa`));
  return new Map(etapas.filter((e) => e.faixa_ms && !semPrograma(e)).map((e) => [e.id, e]));
}
const relogioDo = (g: GpuDoLugar | undefined): number => Math.min(1, g?.relogio?.[0] ?? 1, g?.relogio?.[1] ?? 1);

/** Quanto `a` poupa além de `b`; a faixa é a mais larga que as duas permitem. */
function alemDe(a: EtapaMedida, b: EtapaMedida, relogio: number): Diferenca {
  const [a0, a1] = a.faixa_ms!, [b0, b1] = b.faixa_ms!;
  return { ms: a.dif_ms - b.dif_ms, faixa: [a0 - b1, a1 - b0], pct: a.pct - b.pct, relogio };
}
const texto = (d: Pick<Diferenca, 'ms' | 'faixa' | 'pct'>): string => `${n(d.ms)} ms (de ${n(d.faixa[0])} a ${n(d.faixa[1])}), ${n(d.pct, 0)}% do quadro`;

const NO_LUGAR: Record<Veredito, string> = { rende: 'rende', nao: 'não rende', repetir: 'não dá para dizer' };
function respostaDaAgua(lago: Veredito | null, noite: Veredito | null): string {
  if (!lago) return 'sem resposta: o lago, que decide, não foi medido. Repetir';
  if (lago === 'repetir') return 'sem resposta: a diferença no lago ficou na dúvida. Repetir';
  if (noite && noite !== 'repetir' && noite !== lago) return 'sem resposta: os dois lugares discordam. Repetir';
  const confirma = noite === lago ? 'os vagalumes confirmam' : 'os vagalumes não confirmam nem negam';
  return lago === 'rende' ? `enxugar a água rende neste celular, no lago; ${confirma}` : `enxugar a água não rende neste celular; ${confirma}`;
}

/** Por que a enxuta rende, pelo lastro. Só combina com a causa: não a prova. */
function causa(contato: EtapaMedida, enxuta: EtapaMedida, lastro: EtapaMedida): string {
  const igual = (d: number): boolean => Math.abs(d) < POUCO_MS;
  const doContato = alemDe(lastro, contato, 1), daEnxuta = alemDe(enxuta, lastro, 1);
  const mais = (d: Diferenca): boolean => d.ms >= RENDE_MS && d.faixa[0] > 0;
  if (doContato.ms <= -POUCO_MS) return 'o lastro pesa por si: não diz a causa';
  if (igual(doContato.ms) && mais(daEnxuta)) return 'com lastro o ganho some: combina com o tamanho do programa como causa';
  if (mais(doContato) && igual(daEnxuta.ms)) return 'com lastro o ganho fica: a causa não é o tamanho do programa';
  if (mais(doContato) && mais(daEnxuta)) return 'com lastro fica parte do ganho: o tamanho do programa é só parte da causa';
  return 'o lastro não deixou clara a causa';
}

/** `rotulo`: o nome do lugar na tela. */
export function leituraDoTesteDaAgua(gpu: readonly GpuDoLugar[], rotulo: (estacao: string) => string): SecaoDaLeitura[] {
  const de = (id: string): GpuDoLugar | undefined => gpu.find((g) => g.estacao === id);
  const agua = (['lago', 'vagalumes'] as const).map((id) => {
    const g = de(id), m = medidasQueValem(g), contato = m.get('agua-contato'), enxuta = m.get('agua-enxuta'), lastro = m.get('agua-lastro');
    if (!contato || !enxuta) return { v: null, linhas: [`${rotulo(id)}: sem medida que valha`] };
    const d = alemDe(enxuta, contato, relogioDo(g)), v = veredito(d);
    return { v, linhas: [`${rotulo(id)}: ${NO_LUGAR[v]}\n   a enxuta poupa ${texto(d)}, além do contato`,
      ...(v === 'rende' && id === 'lago' ? [lastro ? causa(contato, enxuta, lastro) : 'o lastro não foi medido: sem pista da causa'] : [])] };
  });
  const mata = de('mata'), furo = medidasQueValem(mata).get('copa-sem-furo');
  const d = furo && { ms: furo.dif_ms, faixa: furo.faixa_ms!, pct: furo.pct, relogio: relogioDo(mata) }, v = d && veredito(d);
  const custos = gpu.flatMap((g) => {
    const m = medidasQueValem(g);
    return ['agua', 'agua-contato', 'chao', 'chao-sem-pedra', 'copas'].flatMap((id) => {
      const e = m.get(id);
      if (!e) return [];
      return [`${rotulo(g.estacao)}: ${id === 'agua-contato' ? 'o contato da água' : nomeDaEtapa(id)}, ${texto({ ms: e.dif_ms, faixa: e.faixa_ms!, pct: e.pct })}${e.faixa_ms![0] <= 0 && e.faixa_ms![1] >= 0 ? ' · não conclusivo' : ''}`];
    });
  });
  const avisos = gpu.flatMap((g) => {
    const onde = rotulo(g.estacao);
    return [
      ...(g.aviso ? [`⚠ cena errada em ${onde}, medida descartada: ${g.aviso}`] : []),
      ...(g.estado === 'interrompido' ? [`⚠ teste parado no meio em ${onde}: ${g.motivo}`] : []),
      ...(g.nao_medidas?.length ? [`⚠ não deu tempo em ${onde}: ${g.nao_medidas.map(nomeDaEtapa).join(', ')}`] : []),
      ...(g.etapas_quebradas?.length ? [`⚠ o celular recusou o programa em ${onde}, medida descartada: ${g.etapas_quebradas.map(nomeDaEtapa).join(', ')}`] : []),
      ...(g.erros ?? []).map((x) => `⚠ ${onde}: ${x}`),
      ...(g.relogio_cheio === false ? [`⚠ a GPU não ficou no relógio cheio em ${onde}: os ms saem maiores do que são`] : []),
    ];
  });
  return [
    { titulo: 'ÁGUA: A MESMA IMAGEM COM MENOS PROGRAMA', linhas: [`RESPOSTA: ${respostaDaAgua(agua[0].v, agua[1].v)}`, ...agua.flatMap((x) => x.linhas)] },
    { titulo: 'COPAS: O FURO EM VOLTA DELA', linhas: !d ? ['RESPOSTA: sem resposta, a mata não teve medida que valha. Repetir'] : [
      `RESPOSTA: ${v === 'rende' ? `fazer a conta só perto do furo rende neste celular, uns ${n(d.ms * PARTE_DO_CORTE, 0)} ms` : v === 'nao' ? 'fazer a conta só perto do furo não rende neste celular' : 'sem resposta, a diferença ficou na dúvida. Repetir'}`,
      `${rotulo('mata')}: a copa sem furo poupa ${texto(d)}`] },
    ...(custos.length ? [{ titulo: 'QUANTO CADA PARTE CUSTA HOJE', linhas: custos }] : []),
    ...(avisos.length ? [{ titulo: 'AVISOS', linhas: avisos }] : []),
    { titulo: 'COMO LER', linhas: [`Tudo é medido com a placa de vídeo sem descanso, então os ms são maiores que os do jogo. Rende: ${RENDE_MS} ms ou mais, com as faixas separadas. Menos de ${POUCO_MS} ms não rende. No meio, repetir. A régua é a do S20 FE; no S24 Ultra, de quadro curto, olhe também a porcentagem.`] },
  ];
}
