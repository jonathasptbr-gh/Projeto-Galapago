/**
 * A tela do resultado do MAPA DE TESTES, por cima do jogo, na volta do ensaio: os lugares do
 * pior ao melhor, o que mais custa, o calor e os engasgos, e os botões que copiam ou baixam tudo
 * (medidas, TESTE DE GPU, engasgos e registro). As linhas saem de `linhasDoResultado`, pura.
 */
import { baixarTexto, copiarTexto } from './copiar_baixar';
import type { ResultadoMapa } from './mapa_testes_view';
import { naoConclui, type CustoMedido, type EngasgosCorrida, type EtapaMedida } from './sim/mapa_testes';
import { porcento } from './sim/estatistica';
import type { Cor, NoRelogioPleno, Potencial } from './sim/potencial';
import type { RealEPossivel, ResumoVazao } from './sim/vazao';
import { fmt as n } from './teste_gpu';

/** As linhas de cada parte; `cores`: a da meta, na mesma ordem. */
export interface SecaoResultado { titulo: string; linhas: string[]; cores?: Cor[] }
const TINTA: Record<Cor, string> = { verde: '#6fe09a', amarelo: '#ffd166', vermelho: '#ff7b6b', incerto: '#9fb0b8' };

interface LugarReal { rotulo: string; aviso: string | null; real: ResumoVazao | null; comparado: RealEPossivel | null; comparado_fim: RealEPossivel | null; provados: number; enviados_na_prova: number }
interface FpsReal { lugares: LugarReal[]; aparelho: { carga_gpu_ms: number | null; carga_cpu_ms: number | null } }

/** FPS REAL SEM LIMITE: uma parte por lugar. */
function linhasDoReal({ lugares, aparelho }: FpsReal, energia: { carregando?: boolean } | null): SecaoResultado[] {
  const contra = (c: RealEPossivel | null, quando: string): string[] => (c ? [`FPS possível${quando}: ${n(c.possivel, 0)} · o real ficou ${Math.abs(c.dif_pct) < 1 ? 'igual' : `${n(Math.abs(c.dif_pct), 0)}% ${c.dif_pct < 0 ? 'abaixo' : 'acima'}`}${c.incerto ? ' · POSSÍVEL INCERTO' : ''}`] : []);
  const s = lugares.map(({ rotulo, aviso, real, comparado, comparado_fim, provados, enviados_na_prova }): SecaoResultado => ({
    titulo: rotulo,
    linhas: real ? [
      `FPS real: ${n(real.fps, 0)} · nos 5% piores quadros: ${n(real.fps_5pc, 0)}`,
      `no começo ${n(real.fps_comeco, 0)}, no fim dos ${n(real.s, 0)} s ${n(real.fps_fim, 0)}${real.queda_pct >= 1 ? ` (caiu ${n(real.queda_pct, 0)}%)` : ''}`,
      ...contra(comparado, comparado_fim ? ' no começo' : ''), ...contra(comparado_fim, ' no fim'),
      `quem limita: ${real.limita}`,
      ...(provados === enviados_na_prova ? [] : [`⚠ a GPU contou ${provados} de ${enviados_na_prova} quadros: não confie neste número`]),
      ...(aviso ? [`⚠ cena errada: ${aviso}`] : []),
    ] : ['parou antes de medir'],
  }));
  if (!s.length) s.push({ titulo: 'FPS REAL', linhas: ['nenhum lugar foi medido'] });
  const { carga_gpu_ms: g, carga_cpu_ms: c } = aparelho;
  s.push({ titulo: 'PARA COMPARAR CELULARES (menor é mais rápido)', linhas: [`conta fixa: GPU ${g === null ? 'sem medida' : `${n(g, 2)} ms`} · CPU ${c === null ? 'sem medida' : `${n(c, 2)} ms`}`, ...(energia?.carregando ? ['⚠ o celular estava no carregador: ele esquenta mais'] : [])] });
  return s;
}

export function linhasDoResultado(r: ResultadoMapa): SecaoResultado[] {
  if (r.fps_real) return linhasDoReal(r.fps_real as FpsReal, r.energia as { carregando?: boolean } | null);
  const lista = r.do_pior_ao_melhor as { estacao: string; rotulo: string; potencial: Potencial; cor: Cor; fps: number; fps_1pc: number; aviso: string | null; relogio?: number | null; relogio_cheio?: boolean | null; perdidos?: { perdidos: number; culpado: string | null } | null; corrigido?: NoRelogioPleno | null }[];
  const nome = (id: string): string => lista.find((l) => l.estacao === id)?.rotulo ?? id;
  const caras = r.mais_caras as CustoMedido[], calor = r.calor as { frio: number; quente: number; queda_pct: number; incerto?: boolean; relogio?: [number, number] | null; corrigido?: [number, number] | null } | null;
  const c = r.corrida as (EngasgosCorrida & { s: number; aviso: string | null }) | null, energia = r.energia as { carregando?: boolean } | null;
  const s: SecaoResultado[] = [{
    titulo: 'DO PIOR AO MELHOR, EM FPS POTENCIAL (nos piores momentos)',
    linhas: lista.length ? lista.map((l, i) => {
      const p = l.potencial, gpu = p.gpu_ms === null ? ' · GPU sem medida,' : ` · GPU ${n(p.gpu_ms)}`;
      const cru = `o teste mediu ${n(p.medido_fps, 0)}`;
      return (p.contradiz === 'segurou' ? `${i + 1}. ${l.rotulo}: 60 ou mais · MEDIDA INCERTA\n   a tela segurou 60, e ${cru}`
        : `${i + 1}. ${l.rotulo}: ${n(p.fps, 0)} (${n(p.fps_5pc, 0)}) · folga ${n(p.folga_pct, 0)}%${p.contradiz ? `\n   a tela ${p.contradiz === 'caiu' ? 'caiu de 60' : 'deu mais'}, e ${cru}` : ''}`)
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

const ESTILO = 'position:fixed;inset:0;z-index:9999;overflow:auto;background:#10151a;color:#eef3f0;'
  + 'font:15px/1.5 system-ui,sans-serif;padding:max(16px,env(safe-area-inset-top)) 16px 24px;box-sizing:border-box';
const BOTAO = 'display:block;width:100%;min-height:52px;margin:10px 0;border:0;border-radius:10px;font:600 17px system-ui,sans-serif';
/** COPIAR e BAIXAR: lado a lado onde cabem, um sob o outro na tela estreita. */
const BOTAO_PAR = `${BOTAO};flex:1 1 170px;width:auto;margin:0;background:#ffd166;color:#10151a`;

/** O arquivo do BAIXAR: a versão do ensaio e a data e a hora do aparelho. */
function nomeDoArquivo(teste: string, versao: string, d: Date): string {
  const dois = (v: number): string => String(v).padStart(2, '0');
  return `galapago-${teste}-${versao}-${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}-${dois(d.getHours())}h${dois(d.getMinutes())}m${dois(d.getSeconds())}.json`;
}

/** Abre a tela; fechar volta ao jogo, que já está atrás. */
export function mostrarResultadoDoMapa(r: ResultadoMapa): void {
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
  por('div', r.fps_real ? 'FPS REAL SEM LIMITE' : 'MAPA DE TESTES', 'font-size:20px;font-weight:700');
  if (r.fps_real) por('div', 'Quadros por segundo que o aparelho fez de verdade, sem esperar a tela. No jogo a tela segue mandando no ritmo.', 'opacity:.75');
  const energia = r.energia as { tela_hz?: number; economia?: string } | null;
  if (energia?.tela_hz) por('div', `melhor ritmo na tela: ${energia.tela_hz} quadros/s · economia de energia: ${energia.economia ?? '?'}`, 'opacity:.75');
  por('div', `${r.estado === 'fim' ? 'completo' : `interrompido (${String(r.motivo)})`} em ${Math.round(r.duracao_s / 6) / 10} min · versão ${String(r.versao)}`, 'opacity:.75');
  const par = por('div', '', 'display:flex;flex-wrap:wrap;gap:8px;margin:10px 0');
  const copiar = por('button', 'COPIAR RESULTADO', BOTAO_PAR);
  copiar.id = 'mapaTestesCopiar';
  const baixar = por('button', 'BAIXAR RESULTADO', BOTAO_PAR);
  baixar.id = 'mapaTestesBaixar';
  par.append(copiar, baixar);
  const tudo = (): string => JSON.stringify({ mapa_testes: r });
  copiar.addEventListener('click', () => {
    void copiarTexto(tudo()).then((ok) => {
      copiar.textContent = ok ? 'COPIADO: COLE NO CHAT' : 'NÃO COPIOU: TENTE DE NOVO';
    });
  });
  baixar.addEventListener('click', () => {
    try {
      baixarTexto(nomeDoArquivo(r.fps_real ? 'fps-real' : 'mapa-testes', String(r.versao), new Date()), tudo(), 'application/json');
      baixar.textContent = 'BAIXADO: VEJA EM DOWNLOADS';
    } catch {
      baixar.textContent = 'NÃO BAIXOU: USE O COPIAR';
    }
  });
  for (const s of linhasDoResultado(r)) {
    por('div', s.titulo, 'margin-top:16px;font-weight:700;color:#ffd166');
    s.linhas.forEach((l, i) => por('div', l, `white-space:pre-line;padding:3px 0;border-bottom:1px solid #ffffff1a;color:${s.cores?.[i] ? TINTA[s.cores[i]] : 'inherit'}`));
  }
  const fechar = por('button', 'VOLTAR AO JOGO', `${BOTAO};background:#2b3a42;color:#eef3f0;margin-top:20px`);
  fechar.id = 'mapaTestesFechar';
  fechar.addEventListener('click', () => tela.remove());
  document.body.appendChild(tela);
}
