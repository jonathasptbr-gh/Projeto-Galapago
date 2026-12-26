/**
 * A leitura do TESTE DA ÁGUA, DO CHÃO E DAS COPAS em português simples: quanto a água enxuta poupa além de tirar o
 * contato, quanto poupa a copa sem a conta do furo e quanto poupa cada valor da opção ÁGUA. As réguas são as do estudo do S20 FE: abaixo de `POUCO_MS` não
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

/** Uma etapa inteira tem 32 blocos: metade é dela, com 2 quadros medidos em cada. */
export const QUADROS_DA_ETAPA = 32;
const RENDE_MS = 5;
const POUCO_MS = 3;
/** Com o quadro mais curto que isto (ms) a régua do S20 FE não serve: 3 ms já são boa parte dele. */
const QUADRO_CURTO_MS = 25;
/** No quadro curto, faixa que não chega a esta parte dele é ganho nenhum. */
const POUCO_DO_QUADRO = 0.1;
/** O corte de verdade nas copas guarda a conta perto do furo: rende uns dois terços do que o teste mostra. */
const PARTE_DO_CORTE = 2 / 3;
const NOMES: Readonly<Record<string, string>> = {
  agua: 'a água inteira', 'agua-contato': 'a água sem o contato', 'agua-enxuta': 'a água enxuta', 'agua-lastro': 'a enxuta com lastro',
  'agua-2-3': 'a água em 2/3', 'agua-1-3': 'a água em 1/3', 'agua-troca': 'a troca de alvo',
  chao: 'o chão inteiro', 'chao-sem-pedra': 'a pedra e o cascalho do chão', copas: 'as copas inteiras', 'copa-sem-furo': 'a copa sem furo',
};
export const nomeDaEtapa = (id: string): string => NOMES[id] ?? id;

type Etapa = EtapaMedida & { ref_ms: number; quadros: number };
/** Uma diferença (ms) com a faixa, a parte do quadro (%), o quadro de referência (ms) e o relógio mais baixo em que se mediu (fração do pleno; null: faltou o de uma ponta). */
interface Diferenca { ms: number; faixa: [number, number]; pct: number; quadro: number; relogio: number | null }
/** `curto`: poupa, mas a régua em ms não decide num quadro tão curto. */
type Veredito = 'rende' | 'nao' | 'curto' | 'repetir';

/** O quadro no relógio pleno; sem relógio, o medido. */
const quadroCurto = (d: Diferenca): boolean => d.quadro * (d.relogio ?? 1) < QUADRO_CURTO_MS;
/** Relógio baixo aumenta os ms: para render, a diferença tem de passar da régua também no pleno, e sem o relógio não se sabe. */
function veredito(d: Diferenca): Veredito {
  if (d.relogio !== null && d.ms * d.relogio >= RENDE_MS && d.faixa[0] > 0) return 'rende';
  if (quadroCurto(d)) return d.faixa[1] < d.quadro * POUCO_DO_QUADRO ? 'nao' : d.faixa[0] > 0 ? 'curto' : 'repetir';
  return d.ms < POUCO_MS && d.faixa[1] < RENDE_MS ? 'nao' : 'repetir';
}

const semPrograma = (g: GpuDoLugar, e: EtapaMedida): boolean => !!g.erros?.some((x) => x.startsWith(`${e.rotulo}: programa`));
/** Só o que vale: cena certa, programa pronto e aceito, etapa medida até o fim (a interrupção corta a última no meio). */
function medidasQueValem(g: GpuDoLugar | undefined): Map<string, Etapa> {
  if (!g || g.aviso) return new Map();
  const etapas = (g.resultado?.etapas ?? []) as Etapa[];
  return new Map(etapas.filter((e) => e.faixa_ms && e.quadros >= QUADROS_DA_ETAPA && !g.etapas_quebradas?.includes(e.id) && !semPrograma(g, e)).map((e) => [e.id, e]));
}
/** O do fim só existe quando o teste acaba: parado no meio, a GPU pode ter baixado sem ninguém ver. */
function relogioDo(g: GpuDoLugar | undefined): number | null {
  const [inicio, fim] = g?.relogio ?? [null, null];
  return inicio === null || fim === null ? null : Math.min(1, inicio, fim);
}

/** Quanto `a` poupa além de `b`; a faixa é a mais larga que as duas permitem. */
function alemDe(a: Etapa, b: Etapa, relogio: number | null): Diferenca {
  const [a0, a1] = a.faixa_ms!, [b0, b1] = b.faixa_ms!;
  return { ms: a.dif_ms - b.dif_ms, faixa: [a0 - b1, a1 - b0], pct: a.pct - b.pct, quadro: Math.min(a.ref_ms, b.ref_ms), relogio };
}
const texto = (d: Pick<Diferenca, 'ms' | 'faixa' | 'pct'>): string => `${n(d.ms)} ms (de ${n(d.faixa[0])} a ${n(d.faixa[1])}), ${n(d.pct, 0)}% do quadro`;

const NO_LUGAR: Record<Veredito, string> = { rende: 'rende', nao: 'não rende', curto: 'poupa, mas a régua não decide', repetir: 'não dá para dizer' };
const SO_PORCENTAGEM = 'poupa, mas o quadro deste celular é curto, e a régua do S20 FE não decide aqui: olhe a porcentagem';
const poupa = (v: Veredito): boolean => v === 'rende' || v === 'curto';
/** As faixas, em parte do quadro, têm trecho em comum. */
const seCruzam = (a: Diferenca, b: Diferenca): boolean => a.faixa[0] / a.quadro <= b.faixa[1] / b.quadro && b.faixa[0] / b.quadro <= a.faixa[1] / a.quadro;
function respostaDaAgua(l: Diferenca | null, v: Diferenca | null): string {
  const lago = l && veredito(l), noite = v && veredito(v);
  if (!l || !lago) return 'sem resposta: o lago, que decide, não foi medido. Repetir';
  if (lago === 'repetir') return 'sem resposta: a diferença no lago ficou na dúvida. Repetir';
  const concordam = noite && noite !== 'repetir' && poupa(noite) === poupa(lago);
  if (v && noite !== 'repetir' && !concordam && !seCruzam(l, v)) return 'sem resposta: os dois lugares discordam. Repetir';
  const confirma = concordam ? (noite === lago ? 'os vagalumes confirmam' : 'nos vagalumes também poupa') : noite ? 'os vagalumes não confirmam nem negam' : 'os vagalumes ficaram sem medida';
  if (lago === 'curto') return `${SO_PORCENTAGEM}; ${confirma}`;
  return lago === 'rende' ? `enxugar a água rende neste celular, no lago; ${confirma}` : `enxugar a água não rende neste celular; ${confirma}`;
}

/** Por que a enxuta rende, pelo lastro. Só combina com a causa: não a prova. */
function causa(contato: Etapa, enxuta: Etapa, lastro: Etapa): string {
  const igual = (d: number): boolean => Math.abs(d) < POUCO_MS;
  const doContato = alemDe(lastro, contato, 1), daEnxuta = alemDe(enxuta, lastro, 1);
  const mais = (d: Diferenca): boolean => d.ms >= RENDE_MS && d.faixa[0] > 0;
  if (doContato.ms <= -POUCO_MS) return 'o lastro pesa por si: não diz a causa';
  if (igual(doContato.ms) && mais(daEnxuta)) return 'com lastro o ganho some: combina com o tamanho do programa como causa';
  if (mais(doContato) && igual(daEnxuta.ms)) return 'com lastro o ganho fica: a causa não é o tamanho do programa';
  if (mais(doContato) && mais(daEnxuta)) return 'com lastro fica parte do ganho: o tamanho do programa é só parte da causa';
  return 'o lastro não deixou clara a causa';
}

/** Cada valor da opção ÁGUA contra a água cheia; o lago responde. */
function aguaEmMenosPixels(gpu: readonly GpuDoLugar[], rotulo: (estacao: string) => string): SecaoDaLeitura {
  const lugares = (['lago', 'vagalumes'] as const).map((id) => ({ id, m: medidasQueValem(gpu.find((g) => g.estacao === id)) }));
  const curto = (e: Etapa | undefined): string => !e ? 'não foi medida'
    : e.faixa_ms![0] > 0 ? `poupa ${n(e.dif_ms)} ms, ${n(e.pct, 0)}% do quadro` : e.faixa_ms![1] < 0 ? `sai ${n(-e.dif_ms)} ms mais cara` : 'ficou na dúvida: repetir';
  const dif = (e: Etapa): string => texto({ ms: e.dif_ms, faixa: e.faixa_ms!, pct: e.pct }), doLago = lugares[0].m;
  return { titulo: 'ÁGUA EM MENOS PIXELS, CONTRA A ÁGUA CHEIA', linhas: [
    `RESPOSTA: ${doLago.has('agua-2-3') || doLago.has('agua-1-3') ? `no lago, a água em 2/3 ${curto(doLago.get('agua-2-3'))}; em 1/3, ${curto(doLago.get('agua-1-3'))}` : 'sem resposta, o lago não foi medido. Repetir'}`,
    ...lugares.flatMap(({ id, m }) => ['agua-2-3', 'agua-1-3', 'agua-troca'].flatMap((etapa) => {
      const e = m.get(etapa);
      return e ? [`${rotulo(id)}: ${etapa === 'agua-troca' ? `a troca de alvo sozinha custa ${texto({ ms: -e.dif_ms, faixa: [-e.faixa_ms![1], -e.faixa_ms![0]], pct: -e.pct })}` : `${nomeDaEtapa(etapa)} poupa ${dif(e)}`}`] : [];
    })),
  ] };
}

/** `rotulo`: o nome do lugar na tela. */
export function leituraDoTesteDaAgua(gpu: readonly GpuDoLugar[], rotulo: (estacao: string) => string, carregando = false): SecaoDaLeitura[] {
  const de = (id: string): GpuDoLugar | undefined => gpu.find((g) => g.estacao === id);
  const agua = (['lago', 'vagalumes'] as const).map((id) => {
    const g = de(id), m = medidasQueValem(g), contato = m.get('agua-contato'), enxuta = m.get('agua-enxuta'), lastro = m.get('agua-lastro');
    if (!contato || !enxuta) return { d: null, linhas: [`${rotulo(id)}: sem medida que valha`] };
    const d = alemDe(enxuta, contato, relogioDo(g)), v = veredito(d);
    return { d, linhas: [`${rotulo(id)}: ${NO_LUGAR[v]}\n   a enxuta poupa ${texto(d)}, além do contato`,
      ...(v === 'rende' && id === 'lago' && !quadroCurto(d) ? [lastro ? causa(contato, enxuta, lastro) : 'o lastro não foi medido: sem pista da causa'] : [])] };
  });
  const mata = de('mata'), furo = medidasQueValem(mata).get('copa-sem-furo');
  const d: Diferenca | undefined = furo && { ms: furo.dif_ms, faixa: furo.faixa_ms!, pct: furo.pct, quadro: furo.ref_ms, relogio: relogioDo(mata) }, v = d && veredito(d);
  const custos = gpu.flatMap((g) => {
    const m = medidasQueValem(g);
    return ['agua', 'agua-contato', 'chao', 'chao-sem-pedra', 'copas'].flatMap((id) => {
      const e = m.get(id);
      if (!e) return [];
      return [`${rotulo(g.estacao)}: ${id === 'agua-contato' ? 'o contato da água' : nomeDaEtapa(id)}, ${texto({ ms: e.dif_ms, faixa: e.faixa_ms!, pct: e.pct })}${e.faixa_ms![0] <= 0 && e.faixa_ms![1] >= 0 ? ' · não conclusivo' : ''}`];
    });
  });
  const avisos = [...(carregando ? ['⚠ o celular estava no carregador: ele esquenta mais'] : []), ...gpu.flatMap((g) => {
    const onde = rotulo(g.estacao), semProntos = (g.resultado?.etapas ?? []).filter((e) => semPrograma(g, e));
    return [
      ...(g.aviso ? [`⚠ cena errada em ${onde}, medida descartada: ${g.aviso}`] : []),
      ...(g.estado === 'interrompido' ? [`⚠ teste parado no meio em ${onde}: ${g.motivo}`] : []),
      ...(g.nao_medidas?.length ? [`⚠ não deu tempo em ${onde}: ${g.nao_medidas.map(nomeDaEtapa).join(', ')}`] : []),
      ...(g.etapas_quebradas?.length ? [`⚠ o celular recusou o programa em ${onde}, medida descartada: ${g.etapas_quebradas.map(nomeDaEtapa).join(', ')}`] : []),
      ...semProntos.map((e) => `⚠ o programa não ficou pronto a tempo em ${onde}, medida descartada: ${nomeDaEtapa(e.id)}`),
      ...(g.erros ?? []).filter((x) => !semProntos.some((e) => x.startsWith(`${e.rotulo}: programa`))).map((x) => `⚠ ${onde}: ${x}`),
      ...(g.relogio_cheio === false ? [`⚠ a GPU não ficou no relógio cheio em ${onde}: os ms saem maiores do que são`] : []),
      ...(medidasQueValem(g).size && relogioDo(g) === null ? [`⚠ faltou o relógio da GPU em ${onde}: os ms podem sair maiores do que são`] : []),
    ];
  })];
  return [
    { titulo: 'ÁGUA: A MESMA IMAGEM COM MENOS PROGRAMA', linhas: [`RESPOSTA: ${respostaDaAgua(agua[0].d, agua[1].d)}`, ...agua.flatMap((x) => x.linhas)] },
    { titulo: 'COPAS: O FURO EM VOLTA DELA', linhas: !d ? ['RESPOSTA: sem resposta, a mata não teve medida que valha. Repetir'] : [
      `RESPOSTA: ${v === 'rende' ? `fazer a conta só perto do furo rende neste celular, uns ${n(d.ms * (d.relogio ?? 1) * PARTE_DO_CORTE, 0)} ms` : v === 'curto' ? SO_PORCENTAGEM : v === 'nao' ? 'fazer a conta só perto do furo não rende neste celular' : 'sem resposta, a diferença ficou na dúvida. Repetir'}`,
      `${rotulo('mata')}: a copa sem furo poupa ${texto(d)}`] },
    aguaEmMenosPixels(gpu, rotulo),
    ...(custos.length ? [{ titulo: 'QUANTO CADA PARTE CUSTA HOJE', linhas: custos }] : []),
    ...(avisos.length ? [{ titulo: 'AVISOS', linhas: avisos }] : []),
    { titulo: 'COMO LER', linhas: [`Tudo é medido com a placa de vídeo sem descanso, então os ms são maiores que os do jogo. Rende: ${RENDE_MS} ms ou mais, com as faixas separadas. Menos de ${POUCO_MS} ms não rende. No meio, repetir. A régua é a do S20 FE; num quadro curto, como o do S24 Ultra, vale a porcentagem.`] },
  ];
}
