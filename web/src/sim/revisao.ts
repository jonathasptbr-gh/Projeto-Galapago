/**
 * LC4 — REVISÃO (⚙ › MEDIÇÃO E TESTES): as cenas à espera do sim do operador e
 * a conta de por onde se passa. Um pacote (`dados/revisao.json`) é um nome, as
 * opções de TESTES DA VERSÃO que ele julga e até 6 cenas; quem anda por elas no
 * jogo é `revisao_view.ts`, e quem confere os dados, `tests/apoio/revisao.ts`.
 */
import { TAMANHO_CHUNK } from './mapa/campo';

/** Um momento do mundo: o clima, o relógio, o zoom e a água no chão. */
export interface MomentoCena {
  /** Opção do botão CLIMA (`forcar` do `clima.json`), que já traz estação e hora. */
  clima: string;
  /** Mês do ano (0 primavera … 3 inverno), dia dele (14 = lua cheia, 0 = nova) e hora, se não os do clima. */
  mes?: number;
  dia?: number;
  hora?: number;
  /** Altura da vista (m); sem ela, a de partida. */
  zoom?: number;
  /** Há uma poça de chuva junto dela: sem nenhuma, chove na hora. */
  poca?: boolean;
  /** Abre uma cratera à frente dela. */
  cratera?: boolean;
  /** Rios e lagos na cheia. */
  cheia?: boolean;
}

/** Uma cena: um lugar (um dos quatro) num momento. */
export interface CenaRevisao extends MomentoCena {
  nome: string;
  /** O que olhar, numa frase curta. */
  olhe: string;
  /** Estação do MAPA DE TESTES, pelo `id`. */
  estacao?: string;
  /** Botão de TELEPORTE › LUGARES, pelo `id`; a busca parte do começo do mundo. */
  lugar?: string;
  /** Parada do TELEPORTE › MONTANHA. */
  montanha?: string;
  /** Parada do TELEPORTE › SERRA (`lugares_serra`), a mais perto do começo do mundo. */
  serra?: string;
  /** Parada do TELEPORTE › MATA (`lugares_mata_zonas`), a mais perto do começo do mundo. */
  mata?: string;
}

export interface PacoteRevisao {
  nome: string;
  /** `param` das opções de TESTES DA VERSÃO: todas desligadas no ANTES, ligadas no DEPOIS. */
  opcoes: string[];
  /** `param` das opções ligadas dos dois lados: as que o pacote precisa para aparecer. */
  fixas?: string[];
  cenas: CenaRevisao[];
}

export interface ConfigRevisao { semente: number; pacotes: PacoteRevisao[] }

export interface CenaNaFila { cena: CenaRevisao; pacote: PacoteRevisao; /** `A1`: a letra do pacote e o número da cena. */ codigo: string }

/** As cenas de todos os pacotes, na ordem em que se passa por elas. */
export function filaDaRevisao(cfg: ConfigRevisao): CenaNaFila[] {
  return cfg.pacotes.flatMap((pacote, k) => pacote.cenas.map((cena, i) => ({ cena, pacote, codigo: `${String.fromCharCode(65 + k)}${i + 1}` })));
}

/** O índice da cena a `passo` da `i`, dando a volta. */
export function cenaVizinha(total: number, i: number, passo: number): number {
  return (((i + passo) % total) + total) % total;
}

/** A primeira cena do pacote seguinte ao da `i` (ele mesmo, se só há um). */
export function pacoteSeguinte(fila: readonly CenaNaFila[], i: number): number {
  for (let k = i + 1; k < fila.length; k++) if (fila[k].pacote !== fila[i].pacote) return k;
  return 0;
}

/** Como cada opção fica: o padrão do código, menos as `fixas`, ligadas, e as do pacote, que seguem o ANTES (falso) ou o DEPOIS. */
export function opcoesDaCena(padrao: Readonly<Record<string, boolean>>, pacote: PacoteRevisao, depois: boolean): Record<string, boolean> {
  return { ...padrao, ...Object.fromEntries((pacote.fixas ?? []).map((o) => [o, true])), ...Object.fromEntries(pacote.opcoes.map((o) => [o, depois])) };
}

/** O canto da janela de `lado` m que tem o ponto no meio, na grade dos chunks. */
export function cantoDaJanela(x: number, z: number, lado: number): [number, number] {
  const em = (v: number): number => Math.round((v - lado / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK;
  return [em(x), em(z)];
}
