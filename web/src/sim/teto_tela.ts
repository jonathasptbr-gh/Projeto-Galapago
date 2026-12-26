/**
 * TETO DA TELA: as contas e as frases do teste que diz quantos quadros por segundo o navegador deixa chegar à
 * tela, na página e num Worker, com e sem o dedo (puro). Quem mede é `teto_tela_view.ts`.
 */
import { percentilOrdenado } from './estatistica';

/** Na ordem do teste: primeiro sem tocar, porque o toque deixa a tela acelerada por um tempo. */
export const FASES_DO_TETO = [
  { id: 'pagina', rotulo: 'na página, sem tocar', worker: false, dedo: false },
  { id: 'worker', rotulo: 'fora da página, sem tocar', worker: true, dedo: false },
  { id: 'pagina_dedo', rotulo: 'na página, com o dedo na tela', worker: false, dedo: true },
  { id: 'worker_dedo', rotulo: 'fora da página, com o dedo na tela', worker: true, dedo: true },
] as const;
export type FaseDoTeto = (typeof FASES_DO_TETO)[number];
export type Trecho = readonly [de: number, ate: number];

export interface MedidaDoTeto {
  id: FaseDoTeto['id'];
  /** Quadros por segundo, na média do tempo medido; `null`: não mediu, e `aviso` diz por quê. */
  fps: number | null;
  /** O ritmo do quadro do meio (1000 / a mediana do intervalo): a pista da taxa da tela. */
  ritmo: number | null;
  quadros: number;
  s: number;
  aviso: string | null;
}

/** Acima disto o navegador passou de 60 de verdade, e não por ruído do relógio. */
const PASSA_DE_60 = 66;
/** Abaixo disto nem os 60 comuns saem, com a tela quase vazia. */
const NEM_60 = 54;
/** Com menos quadros que isto não há número que preste. */
const QUADROS_MIN = 20;
/** As taxas que as telas têm. */
const TAXAS = [30, 48, 60, 72, 90, 96, 120, 144, 165, 240];

const r1 = (v: number): number => Math.round(v * 10) / 10;

/** A soma dos trechos (ms). */
export const duracao = (trechos: readonly Trecho[]): number => trechos.reduce((s, [de, ate]) => s + ate - de, 0);

/** `tempos`: a hora de cada quadro; só contam os que caem dentro dos `trechos`, na mesma escala (ms). */
export function medirFase(id: MedidaDoTeto['id'], tempos: readonly number[], trechos: readonly Trecho[], aviso: string | null = null): MedidaDoTeto {
  const intervalos: number[] = [], ms = duracao(trechos);
  let quadros = 0;
  for (const [de, ate] of trechos) {
    const dentro = tempos.filter((t) => t >= de && t < ate);
    quadros += dentro.length;
    for (let i = 1; i < dentro.length; i++) intervalos.push(dentro[i] - dentro[i - 1]);
  }
  const s = r1(ms / 1000);
  if (quadros < QUADROS_MIN) return { id, fps: null, ritmo: null, quadros, s, aviso: aviso ?? 'o navegador quase não entregou quadros' };
  const meio = percentilOrdenado(intervalos.sort((a, b) => a - b), 50);
  return { id, fps: r1((quadros * 1000) / ms), ritmo: meio > 0 ? r1(1000 / meio) : null, quadros, s, aviso };
}

/** As horas do Worker na escala da página: cada um conta do seu nascimento, e a hora de parede dos dois se separa quando o celular dorme. */
export const naEscalaDaPagina = (tempos: readonly number[], agoraNoWorker: number, agoraNaPagina: number): number[] => tempos.map((t) => t - agoraNoWorker + agoraNaPagina);

/** A taxa da tela que o maior ritmo visto deixa supor (a tela pode ir além); `null`: nada medido. */
export function taxaDaTela(medidas: readonly MedidaDoTeto[]): number | null {
  const maior = Math.max(0, ...medidas.map((m) => m.ritmo ?? 0));
  return maior ? taxaComum(maior) : null;
}
/** A taxa comum de tela mais perto de `hz`; longe de todas, ele mesmo, inteiro. */
export function taxaComum(hz: number): number {
  const perto = TAXAS.reduce((a, b) => (Math.abs(b - hz) < Math.abs(a - hz) ? b : a));
  return Math.abs(perto - hz) / perto < 0.07 ? perto : Math.round(hz);
}

export interface RespostaDoTeto { titulo: string; destaque?: string; linhas: string[] }

/** O que um lugar fez sem tocar e com o dedo. `null` é o que não se mediu, e dele não se fala. */
function passouDe60(semTocar: boolean | null, comDedo: boolean | null): string | null {
  if (semTocar === null) return comDedo === null ? null : `${comDedo ? '' : 'não '}passa de 60 com o dedo na tela`;
  if (comDedo === null) return `${semTocar ? '' : 'não '}passa de 60 sem tocar`;
  if (semTocar) return comDedo ? 'passa de 60 com e sem o dedo na tela' : 'passa de 60 sem tocar, mas não com o dedo na tela';
  return comDedo ? 'só passa de 60 com o dedo na tela' : 'não passa de 60';
}

/** A tela do resultado, em palavras simples. */
export function respostaDoTeto(medidas: readonly MedidaDoTeto[]): RespostaDoTeto[] {
  const de = (id: MedidaDoTeto['id']): number | null => medidas.find((m) => m.id === id)?.fps ?? null;
  const passa = (id: MedidaDoTeto['id']): boolean | null => { const f = de(id); return f === null ? null : f > PASSA_DE_60; };
  const n = (v: number): string => String(Math.round(v));
  const maior = (...ids: MedidaDoTeto['id'][]): string => n(Math.max(...ids.map((id) => de(id) ?? 0)));
  const mediu = medidas.filter((m) => m.fps !== null), algum = mediu.some((m) => passa(m.id)), tela = taxaDaTela(medidas);
  const [pagina, comDedo, worker, workerComDedo] = [passa('pagina'), passa('pagina_dedo'), passa('worker'), passa('worker_dedo')];
  const nem60 = mediu.every((m) => m.fps! < NEM_60), faltou = FASES_DO_TETO.filter((f) => de(f.id) === null).map((f) => f.rotulo);

  let destaque: string;
  const linhas: string[] = [];
  if (!mediu.length) {
    destaque = 'Não deu para medir';
    linhas.push('Tente de novo com a tela ligada e o jogo à frente.');
  } else if (algum) {
    if (pagina) destaque = `${comDedo === false ? 'Sem tocar, a página vai' : 'A página já vai'} a ${maior('pagina', 'pagina_dedo')}`;
    else if (comDedo) destaque = `Com o dedo na tela, a página vai a ${maior('pagina_dedo')}`;
    else destaque = `${pagina === false && comDedo === false ? 'Só fora da página passa de 60: vai' : 'Fora da página vai'} a ${maior('worker', 'worker_dedo')}`;
    const naPagina = passouDe60(pagina, comDedo), fora = passouDe60(worker, workerComDedo);
    if (naPagina) linhas.push(`Na página, onde o jogo desenha hoje, ${naPagina}.`);
    if (fora) linhas.push(`Fora da página (num Worker), ${fora}.`);
    if (pagina && comDedo) linhas.push('Aqui o navegador não prende o jogo em 60: se ele for leve o bastante, os quadros a mais aparecem na tela.');
  } else if (nem60) {
    destaque = `Nem 60: ficou em ${n(Math.max(...mediu.map((m) => m.fps!)))}`;
    linhas.push('Com a tela quase vazia, o normal seria ao menos 60: veja abaixo.');
  } else {
    destaque = faltou.length ? 'O que foi medido não passou de 60' : 'Nada passou de 60';
    linhas.push(mediu.some((m) => m.fps! < NEM_60) ? 'Em parte da medida nem 60 saiu: o celular pode estar quente ou poupando bateria. Veja abaixo.'
      : 'A tela, ou o navegador, está segurando em 60. Este resultado só vale com a economia de bateria desligada: veja abaixo.');
  }
  if (mediu.length && faltou.length) linhas.push(`⚠ Faltou medir: ${faltou.join('; ')}. A resposta é só do que foi medido.`);

  const daTela: string[] = [];
  if (tela !== null) daTela.push(`o ritmo mais rápido que apareceu foi o de uma tela de ${tela} por segundo`);
  if (algum) daTela.push('sem sinal de economia de bateria: a tela passou de 60');
  else if (mediu.length) {
    if (nem60) daTela.push('⚠ nem 60 saíram com a tela quase vazia: sinal forte de economia de bateria ou de celular muito quente');
    daTela.push('⚠ pode ser a economia de bateria: ela trava a tela em 60, e o navegador não conta se está ligada. Desligue e meça de novo',
      'se ela já estava desligada, veja em Configurações › Visor se a suavidade de movimentos está em Adaptável, e não em Padrão');
  }
  return [
    { titulo: 'RESPOSTA', destaque, linhas },
    { titulo: 'QUADROS POR SEGUNDO', linhas: FASES_DO_TETO.map(({ id, rotulo }) => {
      const m = medidas.find((x) => x.id === id);
      return `${rotulo}: ${m?.fps == null ? `sem medida${m?.aviso ? ` (${m.aviso})` : ''}` : n(m.fps)}`;
    }) },
    ...(daTela.length ? [{ titulo: 'A SUA TELA', linhas: daTela }] : []),
  ];
}

/** O quadradinho que muda a cada quadro: sem mudar nada, o navegador poderia não mostrar o quadro. */
export function pintarPasso(c: { fillStyle: unknown; fillRect(x: number, y: number, l: number, a: number): void }, lado: number, i: number): void {
  c.fillStyle = '#22303a';
  c.fillRect(0, 0, lado, lado);
  c.fillStyle = '#ffd166';
  c.fillRect((i * 2) % lado, 0, lado / 8, lado);
}
