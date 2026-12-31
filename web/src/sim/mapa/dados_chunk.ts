/**
 * O PACOTE DO WORKER DE UM CHUNK — e a resposta a "ainda vale?" para o chunk que já está na cena.
 *
 * O Worker faz a grama, o relevo, a margem, a lâmina e a flora de um chunk com
 * os selos de cratera e aterro que existiam no pedido. Quando a cena vai usar
 * cada parte, pode haver selo novo. Quem pergunta é a montagem do chunk
 * (`montagem_chunk`); quem responde é só este arquivo, com duas réguas que não
 * são a mesma:
 *
 * | parte | vale se nenhum selo novo... | contado desde |
 * |---|---|---|
 * | pesos do relevo, margem, lâmina, flora | ALCANÇA o chunk (`selosAlcancamChunk`) | o menor entre os selos do Worker e os do campo da janela |
 * | grama (o lote) | TOCA o chunk com o disco dele (`edicoesTocamChunk`) | os selos que o plantio viu |
 * | trilha, tom, cachoeiras | sempre: não dependem dos selos, e sobrevivem a `soltarVelhos` | — |
 * | blocos | sempre, mas `soltarVelhos` os solta e a malha os refaz | — |
 *
 * Antes de o chunk existir, quem filtra os dados em voo e os guardados é o `coordenador_fila`, com a mesma `selosAlcancamChunk`:
 * mudar a régua é nela, não aqui.
 *
 * `edicoes()` é a lista viva: cada pergunta a lê na hora.
 */

import type { LoteGrama } from '../grama_lote';
import { edicoesTocamChunk, selosAlcancamChunk, type CampoEditavel, type EdicaoRelevo } from './edicao_relevo';
import type { MapaGerado } from './janela';
import type { FloraChunk, MargemChunk } from './preparo';
import type { VegetacaoMapa } from './vegetacao';

/** L4: a janela cujo campo e vegetação um chunk usa para nascer. */
export interface FonteChunk {
  mapa: MapaGerado;
  vegetacao: VegetacaoMapa;
}

/** M-L6: o que o Worker prepara de um chunk. */
export interface DadosDoChunk {
  lote: LoteGrama | null;
  agua?: MargemChunk;
  flora?: FloraChunk;
  baseSelos: number;
}

/** O que o chunk recebe ao nascer. Sem `baseSelos`: os selos do pedido da janela inteira (`edicoesGrama` do mapa). */
export type DadosAoNascer = Partial<DadosDoChunk> & { temDados: boolean };

export interface PacoteDoChunk {
  /** L4: há dados do Worker (sem eles, a fila por chunk não monta o chunk). */
  readonly temDados: boolean;
  /** O lote da grama, do Worker ou plantado aqui; `null` depois que as malhas o gastam. */
  readonly lote: LoteGrama | null;
  /** Troca o pacote inteiro pelo que chegou. */
  receber(d: DadosDoChunk): void;
  /** L4: um selo depois dos dados alcança o chunk: solta tudo o que depende dos selos. Devolve se soltou. */
  soltarVelhos(): boolean;
  /** L11: os pesos do relevo, se valem para `selos`; senão o relevo os calcula. */
  pesos(selos: readonly EdicaoRelevo[]): Uint8Array | undefined;
  /** LC5: a trilha (não depende dos selos: sobrevive a `soltarVelhos`). */
  readonly trilha: MargemChunk['trilha'];
  /** O tom do lugar no chão (como a trilha). */
  readonly tom: MargemChunk['tom'];
  readonly blocos: MargemChunk['blocos'];
  /** R48: as cachoeiras (como a trilha). */
  readonly quedas: MargemChunk['quedas'];
  /** A margem e a lâmina, se valem para `selos`. Decide UMA vez, no job da margem: `agua` e `flora` seguem essa resposta. */
  decidirAgua(selos: readonly EdicaoRelevo[]): MargemChunk | undefined;
  /** O que `decidirAgua` respondeu. */
  readonly agua: MargemChunk | undefined;
  /** A flora planejada no Worker, se a água dele valeu e nenhum selo de agora alcança o chunk. */
  flora(selos: readonly EdicaoRelevo[]): FloraChunk | null;
  /** T6: larga o lote semeado antes de um selo que toca o chunk (a grama ficaria no chão velho). */
  conferirLote(): void;
  /** O lote plantado nesta thread, que viu `selos` selos. */
  plantou(lote: LoteGrama, selos: number): void;
  /** As malhas da grama estão feitas: o lote não serve mais. */
  gastarLote(): void;
  /** Uma conta feita aqui quando havia `desde` selos ficou velha (um selo depois dela alcança o chunk)? */
  envelheceu(desde: number): boolean;
}

export function criarPacoteDoChunk(
  cx: number,
  cz: number,
  mapa: MapaGerado,
  edicoes: () => readonly EdicaoRelevo[],
  inicial: DadosAoNascer
): PacoteDoChunk {
  let temDados = inicial.temDados;
  let lote = inicial.lote ?? null;
  let agua = inicial.agua;
  let flora = inicial.flora;
  let baseSelos = inicial.baseSelos;
  let trilhaGuardada: MargemChunk['trilha'];
  let tomGuardado: MargemChunk['tom'];
  let quedasGuardadas: MargemChunk['quedas'];
  let aguaVale = false;

  /** Os selos que o Worker viu e os que o campo da janela já tem (o relevo do chunk sai dele): o menor dos dois. */
  const desde = (): number => Math.min(
    baseSelos ?? mapa.edicoesGrama ?? 0,
    (mapa.relevo as CampoEditavel | undefined)?.edicoes ?? 0
  );
  const velho = (selos: readonly EdicaoRelevo[]): boolean => selosAlcancamChunk(selos, desde(), cx, cz);

  return {
    get temDados(): boolean {
      return temDados;
    },
    get lote(): LoteGrama | null {
      return lote;
    },
    receber(d: DadosDoChunk): void {
      lote = d.lote;
      agua = d.agua;
      flora = d.flora;
      baseSelos = d.baseSelos;
      temDados = true;
    },
    soltarVelhos(): boolean {
      if (!temDados || !velho(edicoes())) return false;
      if (agua) {
        trilhaGuardada = agua.trilha;
        tomGuardado = agua.tom;
        quedasGuardadas = agua.quedas;
      }
      lote = null;
      agua = undefined;
      flora = undefined;
      baseSelos = undefined;
      temDados = false;
      return true;
    },
    pesos: (selos) => (agua?.pesos && !velho(selos) ? agua.pesos : undefined),
    get trilha(): MargemChunk['trilha'] {
      return agua ? agua.trilha : trilhaGuardada;
    },
    get tom(): MargemChunk['tom'] {
      return agua ? agua.tom : tomGuardado;
    },
    get blocos(): MargemChunk['blocos'] {
      return agua?.blocos;
    },
    get quedas(): MargemChunk['quedas'] {
      return agua?.quedas ?? quedasGuardadas;
    },
    decidirAgua(selos: readonly EdicaoRelevo[]): MargemChunk | undefined {
      aguaVale = agua !== undefined && !velho(selos);
      return aguaVale ? agua : undefined;
    },
    get agua(): MargemChunk | undefined {
      return aguaVale ? agua : undefined;
    },
    flora: (selos) => (flora && aguaVale && !velho(selos) ? flora : null),
    conferirLote(): void {
      if (lote && edicoesTocamChunk(edicoes(), baseSelos ?? mapa.edicoesGrama ?? 0, cx, cz)) lote = null;
    },
    plantou(novo: LoteGrama, selos: number): void {
      lote = novo;
      baseSelos = selos;
    },
    gastarLote(): void {
      lote = null;
    },
    envelheceu: (desdeQuando) => selosAlcancamChunk(edicoes(), desdeQuando, cx, cz),
  };
}
