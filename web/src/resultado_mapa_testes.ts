/**
 * A tela do resultado do MAPA DE TESTES, por cima do jogo, na volta do ensaio: os lugares do
 * pior ao melhor, o que mais custa, o calor e os engasgos, e os botões que copiam ou baixam tudo
 * (medidas, TESTE DE GPU, engasgos e registro). As linhas saem de `linhasDoResultado`, pura. O TETO DA TELA
 * mostra o dele na mesma tela (`abrirTelaDeResultado`).
 */
import { baixarTexto, copiarTexto } from './copiar_baixar';
import { leituraDoTesteDaAgua, type GpuDoLugar } from './leitura_teste_agua';
import { ehEstresse, nomeDoRoteiro, type ResultadoMapa } from './mapa_testes_view';
import { naoConclui, type CustoMedido, type EngasgosCorrida, type EtapaMedida, type PapelDaVazao } from './sim/mapa_testes';
import { porcento } from './sim/estatistica';
import type { Cor, NoRelogioPleno, Potencial } from './sim/potencial';
import type { RealEPossivel, ResumoVazao } from './sim/vazao';
import { media, type ResumoEstresse } from './sim/estresse';
import { fmt as n } from './teste_gpu';

/** As linhas de cada parte; `cores`: a da meta, na mesma ordem; `destaque`: o número que se procura, em letra grande. */
export interface SecaoResultado { titulo: string; destaque?: string; linhas: string[]; cores?: Cor[] }
const TINTA: Record<Cor, string> = { verde: '#6fe09a', amarelo: '#ffd166', vermelho: '#ff7b6b', incerto: '#9fb0b8' };

interface LugarReal {
  estacao: string; rodada?: number; rotulo: string;
  /** No teste que mede quente: a visita fria e o aquecimento; nas outras, se a medida firmou e o relógio da GPU nela (partes do pleno). */
  papel?: PapelDaVazao; firmou?: boolean; relogio?: number | null; trechos?: { t_s: number }[]; aviso: string | null; real: ResumoVazao | null; comparado: RealEPossivel | null; comparado_fim: RealEPossivel | null; provados: number; enviados_na_prova: number;
}
interface FpsReal { lugares: LugarReal[]; aparelho: { carga_gpu_ms: number | null; carga_cpu_ms: number | null } }

/** Abaixo disto (s), menos que um trecho, o FPS real é de poucos quadros. */
const REAL_MIN_S = 4;
/** FPS REAL SEM LIMITE: uma parte por lugar. */
function linhasDoReal({ lugares, aparelho }: FpsReal, energia: { carregando?: boolean } | null): SecaoResultado[] {
  const quanto = (c: RealEPossivel): string => (Math.abs(c.dif_pct) < 1 ? 'praticamente iguais' : `o real ficou ${n(Math.abs(c.dif_pct), 0)}% ${c.dif_pct < 0 ? 'abaixo' : 'acima'}`) + (c.incerto ? '\n   ⚠ o possível é uma medida incerta' : '');
  const lado = (quando: string, c: RealEPossivel): string => `${quando}: real ${n(c.real, 0)}, possível ${n(c.possivel, 0)}\n   ${quanto(c)}`;
  const s = lugares.map(({ rotulo, aviso, real, comparado, comparado_fim, provados, enviados_na_prova }): SecaoResultado => ({
    titulo: rotulo,
    ...(real ? { destaque: `${n(real.fps, 0)} FPS reais` } : {}),
    linhas: real ? [
      `nos 5% piores quadros: ${n(real.fps_5pc, 0)} FPS`,
      ...(real.s < REAL_MIN_S ? [`⚠ mediu só ${n(real.s, 1)} s: não confie no FPS real`] : []),
      ...(comparado_fim ? [...(comparado ? [lado('no começo', comparado)] : []), lado(`no fim dos ${n(real.s, 0)} s`, comparado_fim)]
        : [...(comparado ? [`FPS possível: ${n(comparado.possivel, 0)}\n   ${quanto(comparado)}`] : []), `no começo ${n(real.fps_comeco, 0)}, no fim dos ${n(real.s, 0)} s ${n(real.fps_fim, 0)}`]),
      ...(real.queda_pct >= 1 ? [`do começo ao fim caiu ${n(real.queda_pct, 0)}%`] : []),
      `quem limita: ${real.limita}`,
      ...(provados === enviados_na_prova ? [] : [`⚠ a GPU contou ${provados} de ${enviados_na_prova} quadros: não confie no FPS real`]),
      ...(aviso ? [`⚠ cena errada: ${aviso}`] : []),
    ] : ['parou antes de medir'],
  }));
  if (!s.length) s.push({ titulo: 'FPS REAL', linhas: ['nenhum lugar foi medido'] });
  s.push(paraCompararCelulares(aparelho, energia));
  return s;
}

function paraCompararCelulares({ carga_gpu_ms: g, carga_cpu_ms: c }: FpsReal['aparelho'], energia: { carregando?: boolean } | null): SecaoResultado {
  return { titulo: 'PARA COMPARAR CELULARES', linhas: [`conta fixa, menor é mais rápido:\n   GPU ${g === null ? 'sem medida' : `${n(g, 2)} ms`} · CPU ${c === null ? 'sem medida' : `${n(c, 2)} ms`}`, ...(energia?.carregando ? ['⚠ o celular estava no carregador: ele esquenta mais'] : [])] };
}

/** A última rodada mais lenta que a primeira por mais que isto (%): o aparelho esquentou no meio do teste. */
const ESQUENTOU_PCT = 5;
/** MAPA DE ESTRESSE: uma parte por estação, da mais pesada para a mais leve, e o quanto confiar no teste. */
function linhasDoEstresse(e: ResumoEstresse | null, { lugares, aparelho }: FpsReal, energia: { carregando?: boolean } | null): SecaoResultado[] {
  if (!e) return [{ titulo: 'MAPA DE ESTRESSE', linhas: ['nenhuma rodada chegou ao fim: sem resultado'] }, paraCompararCelulares(aparelho, energia)];
  const sinal = (v: number): string => `${Math.round(v) > 0 ? '+' : Math.round(v) < 0 ? '−' : ''}${n(Math.abs(v), 0)}%`;
  const aquecer = lugares.find((v) => v.papel === 'aquecer'), valem = lugares.filter((v) => !v.papel && v.rodada !== undefined && e.rodadas.includes(v.rodada));
  const s = e.estacoes.map((l): SecaoResultado => {
    const visitas = valem.filter((v) => v.estacao === l.estacao), reais = visitas.flatMap((v) => v.real ?? []), piores = Math.min(...reais.map((r) => r.fps_5pc));
    const passada = lugares.find((v) => v.papel === 'fria' && v.estacao === l.estacao), fria = passada?.real?.fps;
    return {
      titulo: visitas[0]?.rotulo ?? l.estacao,
      destaque: `${n(l.fps, 0)} FPS com o celular quente`,
      linhas: [
        ...(l.faixa ? [`entre ${n(l.faixa[0], 0)} e ${n(l.faixa[1], 0)}, com 95% de confiança`] : []),
        `em cada rodada: ${l.rodadas.map((f) => n(f, 0)).join(' · ')}`,
        ...(Number.isFinite(piores) ? [`nos 5% piores quadros: ${n(piores, 0)} FPS`] : []),
        ...(fria ? [`frio, antes de esquentar: ${n(fria, 0)} FPS${fria > l.fps ? `\n   o calor tira ${n(100 * (1 - l.fps / fria), 0)}%` : ''}`] : []),
        // Quem limita não é um nome: a thread do jogo trabalha a maior parte do quadro e espera a GPU no resto.
        ...(reais.length ? [`a CPU trabalha ${n(media(reais.map((r) => r.cpu_ms)), 1)} ms por quadro\n   e espera a GPU em ${n(media(reais.map((r) => r.espera_gpu_pct)), 0)}% do tempo`] : []),
        ...(passada?.aviso ? [`⚠ cena errada na passada fria: ${passada.aviso}`] : []),
        ...visitas.flatMap((v) => [
          ...(v.firmou === false ? [`⚠ na rodada ${v.rodada! + 1} o FPS não firmou`] : []),
          ...(v.aviso ? [`⚠ cena errada na rodada ${v.rodada! + 1}: ${v.aviso}`] : []),
          ...(v.provados === v.enviados_na_prova ? [] : [`⚠ na rodada ${v.rodada! + 1} a GPU contou ${v.provados} de ${v.enviados_na_prova} quadros`]),
        ]),
      ],
    };
  });
  const ultima = e.rodada_pct[e.rodada_pct.length - 1] ?? 0, feitas = new Set(lugares.flatMap((v) => (v.rodada === undefined ? [] : [v.rodada]))).size;
  const relogios = valem.flatMap((v) => v.relogio ?? []), pct = (v: number): string => n(100 * v, 0);
  s.push({
    titulo: 'QUANTO CONFIAR',
    linhas: [
      e.margem_pct === null ? '⚠ uma rodada só: sem margem de erro' : `margem de cada lugar: ${n(e.margem_pct, 1)}% para mais ou para menos\n   vale dentro deste teste; entre dois testes a diferença tem de ser maior`,
      ...(e.ruido_pct === null ? [] : [`uma visita sozinha varia ${n(e.ruido_pct, 1)}%`]),
      `cada rodada em relação à primeira: ${e.rodada_pct.map(sinal).join(' · ')}`,
      ...(ultima <= -ESQUENTOU_PCT ? [`⚠ o celular esquentou: a última rodada ficou ${n(-ultima, 0)}% mais lenta`] : []),
      ...(feitas > e.rodadas.length ? [`⚠ só ${e.rodadas.length} de ${feitas} rodadas chegaram ao fim e entraram na conta`] : []),
      ...(aquecer ? [`antes de medir, esquentou por ${n(aquecer.trechos?.at(-1)?.t_s ?? 0, 0)} s${aquecer.firmou === false ? '\n   ⚠ o relógio da GPU não parou: o celular ainda esquentava' : ''}`] : []),
      ...(relogios.length ? [`relógio da GPU nas medidas: de ${pct(Math.min(...relogios))}% a ${pct(Math.max(...relogios))}% do pleno`] : []),
    ],
  });
  s.push(paraCompararCelulares(aparelho, energia));
  return s;
}

const limiteDe = (r: ResultadoMapa): number => (r.configuracao as { limite_quadros?: number } | undefined)?.limite_quadros ?? 60;

export function linhasDoResultado(r: ResultadoMapa): SecaoResultado[] {
  if (r.fps_real && ehEstresse(r.roteiro)) return linhasDoEstresse((r.estresse ?? null) as ResumoEstresse | null, r.fps_real as FpsReal, r.energia as { carregando?: boolean } | null);
  if (r.fps_real) return linhasDoReal(r.fps_real as FpsReal, r.energia as { carregando?: boolean } | null);
  if (r.roteiro === 'agua') return leituraDoTesteDaAgua((r.gpu ?? []) as GpuDoLugar[], (id) => (r.estacoes as { id: string; rotulo: string }[] | undefined)?.find((e) => e.id === id)?.rotulo ?? id, !!(r.energia as { carregando?: boolean } | null)?.carregando);
  const lista = r.do_pior_ao_melhor as { estacao: string; rotulo: string; potencial: Potencial; cor: Cor; fps: number; fps_1pc: number; aviso: string | null; relogio?: number | null; relogio_cheio?: boolean | null; perdidos?: { perdidos: number; culpado: string | null } | null; corrigido?: NoRelogioPleno | null }[];
  const limite = limiteDe(r);
  const nome = (id: string): string => lista.find((l) => l.estacao === id)?.rotulo ?? id;
  const caras = r.mais_caras as CustoMedido[], calor = r.calor as { frio: number; quente: number; queda_pct: number; incerto?: boolean; relogio?: [number, number] | null; corrigido?: [number, number] | null } | null;
  const c = r.corrida as (EngasgosCorrida & { s: number; aviso: string | null }) | null, energia = r.energia as { carregando?: boolean } | null;
  const s: SecaoResultado[] = [{
    titulo: 'DO PIOR AO MELHOR, EM FPS POTENCIAL (nos piores momentos)',
    linhas: lista.length ? lista.map((l, i) => {
      const p = l.potencial, gpu = p.gpu_ms === null ? ' · GPU sem medida,' : ` · GPU ${n(p.gpu_ms)}`;
      const cru = `o teste mediu ${n(p.medido_fps, 0)}`;
      return (p.contradiz === 'segurou' ? `${i + 1}. ${l.rotulo}: ${limite} ou mais · MEDIDA INCERTA\n   a tela segurou ${limite}, e ${cru}`
        : `${i + 1}. ${l.rotulo}: ${n(p.fps, 0)} (${n(p.fps_5pc, 0)}) · folga ${n(p.folga_pct, 0)}%${p.contradiz ? `\n   a tela ${p.contradiz === 'caiu' ? `caiu de ${limite}` : 'deu mais'}, e ${cru}` : ''}`)
        + `\n   limita: ${p.gargalo} · CPU ${n(p.cpu_ms)}${gpu} ms · na tela ${n(l.fps, 0)} FPS (1% pior ${n(l.fps_1pc, 0)})`
        + (l.relogio && l.corrigido ? `\n   relógio da GPU a ${porcento(l.relogio)}: no pleno, ${n(l.corrigido.fps, 0)} FPS (GPU ${n(l.corrigido.gpu_ms)} ms)` : '')
        + (l.relogio_cheio === false ? '\n   ⚠ a GPU não chegou ao relógio cheio: não compare a GPU daqui com a de outra rodada' : '')
        + (l.perdidos?.perdidos ? `\n   quadros perdidos: ${l.perdidos.perdidos} (mais por ${l.perdidos.culpado})` : '')
        + (l.aviso ? `\n   ⚠ cena errada: ${l.aviso}` : '');
    }) : ['nenhum lugar foi medido'],
    cores: lista.map((l) => l.cor),
  }];
  const gpu = (r.gpu as { estacao: string; aviso: string | null; estado?: string; motivo?: string | null; nao_medidas?: string[]; relogio_cheio?: boolean | null; resultado?: { etapas?: EtapaMedida[] } | null }[] | undefined) ?? [];
  const duvida = gpu.map((g) => ({ g, etapas: (g.resultado?.etapas ?? []).filter(naoConclui) })).filter((x) => x.etapas.length);
  if (gpu.length) {
    s.push({
      titulo: `O QUE MAIS CUSTA${caras.some((e) => e.cru_ms !== undefined) ? ' (no relógio pleno da GPU)' : ''}`,
      linhas: [...(caras.length ? caras.map((e, i) => `${i + 1}. ${e.rotulo}: ${n(e.ms)} ms${e.por_redesenho_ms === undefined ? '' : ` por quadro em média (${n(e.por_redesenho_ms)} por redesenho)`} em ${nome(e.estacao)}${e.cru_ms === undefined || n(e.cru_ms) === n(e.ms) ? '' : ` (medido: ${n(e.cru_ms)})`}`) : ['nenhuma parte foi medida']),
        ...gpu.filter((g) => g.aviso).map((g) => `⚠ cena errada em ${nome(g.estacao)}: ${g.aviso}`),
        ...gpu.filter((g) => g.estado === 'interrompido').map((g) => `⚠ teste parado no meio em ${nome(g.estacao)}: ${g.motivo}`),
        ...gpu.filter((g) => g.relogio_cheio === false).map((g) => `⚠ a GPU não ficou no relógio cheio em ${nome(g.estacao)}`),
        ...duvida.map(({ g, etapas }) => `não conclusivo em ${nome(g.estacao)}: ${etapas.map((e) => e.rotulo).join(', ')}`),
        ...gpu.filter((g) => g.nao_medidas?.length).map((g) => `não deu tempo em ${nome(g.estacao)}: ${g.nao_medidas!.join(', ')}`)],
    });
  }
  if (calor) {
    s.push({
      titulo: 'CALOR (o 1º lugar de novo no fim)',
      linhas: [`${n(calor.frio, 0)} → ${n(calor.quente, 0)} FPS potencial (${calor.queda_pct > 0 ? `caiu ${n(calor.queda_pct, 0)}%` : 'não caiu'})${calor.incerto ? ' · MEDIDA INCERTA' : ''}`,
        ...(calor.relogio && calor.corrigido ? [`relógio da GPU: ${porcento(calor.relogio[0])} → ${porcento(calor.relogio[1])}; no pleno, ${n(calor.corrigido[0], 0)} → ${n(calor.corrigido[1], 0)} FPS`,
          ...(calor.relogio[1] > calor.relogio[0] * 1.05 ? ['⚠ o relógio estava mais baixo no começo: a diferença não é calor'] : [])] : []),
        ...(energia?.carregando ? ['⚠ o celular estava no carregador: ele esquenta mais'] : [])],
    });
  }
  if (c) {
    s.push({
      titulo: 'ENGASGOS NA CORRIDA',
      linhas: [`${c.engasgos} em ${c.trocas} trocas de janela (${n(c.s, 0)} s); pior quadro ${n(c.pior_ms, 0)} ms`,
        ...(c.aviso ? [`⚠ ${c.aviso}`] : []),
        ...c.trabalhos.slice(0, 3).map((t) => `${t.nome}: ${t.engasgos} (pior ${n(t.pior_ms, 0)} ms)`)],
    });
  }
  return s;
}

/** A tela inteira por cima do jogo, também a do teste do TETO DA TELA. */
export const ESTILO = 'position:fixed;inset:0;z-index:9999;overflow:auto;background:#10151a;color:#eef3f0;'
  + 'font:15px/1.5 system-ui,sans-serif;padding:max(16px,env(safe-area-inset-top)) 16px 24px;box-sizing:border-box';
export const BOTAO = 'display:block;width:100%;min-height:52px;margin:10px 0;border:0;border-radius:10px;font:600 17px system-ui,sans-serif';
/** COPIAR e BAIXAR: lado a lado onde cabem, um sob o outro na tela estreita. */
const BOTAO_PAR = `${BOTAO};flex:1 1 170px;width:auto;margin:0;background:#ffd166;color:#10151a`;

/** O arquivo do BAIXAR: a versão do ensaio e a data e a hora do aparelho. */
function nomeDoArquivo(teste: string, versao: string, d: Date): string {
  const dois = (v: number): string => String(v).padStart(2, '0');
  return `galapago-${teste}-${versao}-${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}-${dois(d.getHours())}h${dois(d.getMinutes())}m${dois(d.getSeconds())}.json`;
}

export interface TelaDeResultado {
  titulo: string;
  /** Linhas apagadas sob o título. */
  notas: string[];
  secoes: SecaoResultado[];
  /** O começo do nome do arquivo do BAIXAR, e a versão que vai nele. */
  arquivo: string;
  versao: string;
  /** O que o COPIAR e o BAIXAR levam. */
  tudo(): string;
}

/** Abre a tela; fechar volta ao jogo, que já está atrás. */
export function abrirTelaDeResultado(r: TelaDeResultado): void {
  document.getElementById('mapaTestesTela')?.remove();
  const tela = document.createElement('div');
  tela.id = 'mapaTestesTela';
  tela.style.cssText = ESTILO;
  // Os toques na tela não viram traço da criatura.
  for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove']) tela.addEventListener(ev, (e) => e.stopPropagation());
  const por = (tag: string, texto: string, css = ''): HTMLElement => {
    const e = document.createElement(tag);
    e.textContent = texto;
    e.style.cssText = css;
    tela.appendChild(e);
    return e;
  };
  por('div', r.titulo, 'font-size:20px;font-weight:700');
  for (const nota of r.notas) por('div', nota, 'opacity:.75');
  const par = por('div', '', 'display:flex;flex-wrap:wrap;gap:8px;margin:10px 0');
  const copiar = por('button', 'COPIAR RESULTADO', BOTAO_PAR);
  copiar.id = 'mapaTestesCopiar';
  const baixar = por('button', 'BAIXAR RESULTADO', BOTAO_PAR);
  baixar.id = 'mapaTestesBaixar';
  par.append(copiar, baixar);
  copiar.addEventListener('click', () => {
    void copiarTexto(r.tudo()).then((ok) => {
      copiar.textContent = ok ? 'COPIADO: COLE NO CHAT' : 'NÃO COPIOU: TENTE DE NOVO';
    });
  });
  baixar.addEventListener('click', () => {
    try {
      baixarTexto(nomeDoArquivo(r.arquivo, r.versao, new Date()), r.tudo(), 'application/json');
      baixar.textContent = 'BAIXADO: VEJA EM DOWNLOADS';
    } catch {
      baixar.textContent = 'NÃO BAIXOU: USE O COPIAR';
    }
  });
  for (const s of r.secoes) {
    por('div', s.titulo, 'margin-top:16px;font-weight:700;color:#ffd166');
    if (s.destaque) por('div', s.destaque, 'font-size:30px;line-height:1.3;font-weight:700');
    s.linhas.forEach((l, i) => por('div', l, `white-space:pre-line;padding:3px 0;border-bottom:1px solid #ffffff1a;color:${s.cores?.[i] ? TINTA[s.cores[i]] : 'inherit'}`));
  }
  const fechar = por('button', 'VOLTAR AO JOGO', `${BOTAO};background:#2b3a42;color:#eef3f0;margin-top:20px`);
  fechar.id = 'mapaTestesFechar';
  fechar.addEventListener('click', () => tela.remove());
  document.body.appendChild(tela);
}

export function mostrarResultadoDoMapa(r: ResultadoMapa): void {
  const energia = r.energia as { tela_hz?: number; economia?: string } | null;
  abrirTelaDeResultado({
    titulo: nomeDoRoteiro(r.roteiro),
    notas: [
      ...(r.fps_real ? [`${ehEstresse(r.roteiro) ? 'Os piores casos do jogo, um por tipo de peso, medidos em rodadas. ' : ''}Quantos quadros por segundo o celular fez de verdade, sem esperar a tela. No jogo, o limite da tela continua.`] : []),
      ...(energia?.tela_hz && !r.fps_real ? [`melhor ritmo da tela: ${energia.tela_hz} Hz · economia de energia: ${energia.economia ?? '?'}`] : []),
      ...(limiteDe(r) === 60 ? [] : [`medido com o LIMITE DE QUADROS em ${limiteDe(r)}: a folga e os quadros perdidos são desse ritmo`]),
      `${r.estado === 'fim' ? 'completo' : `interrompido (${String(r.motivo)})`} em ${Math.round(r.duracao_s / 6) / 10} min · versão ${String(r.versao)}`,
    ],
    secoes: linhasDoResultado(r),
    arquivo: ehEstresse(r.roteiro) ? 'mapa-estresse' : r.fps_real ? 'fps-real' : r.roteiro === 'agua' ? 'teste-agua' : 'mapa-testes',
    versao: String(r.versao),
    tudo: () => JSON.stringify({ mapa_testes: r }),
  });
}
