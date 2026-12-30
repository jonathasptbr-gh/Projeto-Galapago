import type { Planta } from './cenario_vivo';
import { leituraContinua, type TrocaDeJanela } from './continuidade';

/**
 * O CHÃO LEMBRADO do cenário vivo: a altura sob cada ser e o chão de cada planta, lidos uma vez e guardados. Só aqui se decide se uma
 * leitura AINDA VALE: quem muda o chão (cratera, aterro, troca de janela) avisa, e quem lê não pergunta por quê.
 * Com que pressa se redesenha o que mudou é da `rasteira_view`.
 */

/** DS20: a leitura do chão de uma planta olha até tantos m em volta dela (a encosta). */
const FOLGA_CHAO_M = 2;
/** DS20: com tantas mudanças do chão guardadas, tudo é relido, aos poucos, e a lista recomeça. */
export const MAX_EDICOES = 256;

/** Um lugar em que o relevo mudou. */
export interface LugarMudado { x: number; z: number; raio: number }

/** O mundo como o cenário vivo o lê. */
export interface LeituraDoChao {
  /** Altura visível do chão (ou da água) no ponto (m, mundo). */
  altura(x: number, z: number): number;
  /**
   * Quanto a grama cresce no ponto (1 o normal; maior na beira; abaixo de
   * 0,45 ela não nasce). Sem ele, 1.
   */
  grama?(x: number, z: number): number;
  /**
   * R17 (d): a planta não fica aqui (o fundo da cratera, onde grama,
   * sub-bosque e árvore também saem). Sem ele, fica em todo lugar.
   */
  semPlanta?(x: number, z: number): boolean;
}

/** O chão de uma planta: a altura, quanto a grama cresce ali e se a planta saiu (o fundo da cratera). */
export interface ChaoDaPlanta { readonly chao: number; readonly crescer: number; readonly fora: boolean }

export interface ChaoLembrado {
  /** A altura do chão de um ser em `(x, z)`: relida só quando ele anda `tol` m ou o chão muda. */
  doSer(id: string, x: number, z: number, m: LeituraDoChao, tol: number): number;
  /** O chão de uma planta: relido só se `vale` diz que não. */
  daPlanta(p: Planta, m: LeituraDoChao): ChaoDaPlanta;
  /** O chão desta planta já foi lido, e nada que mudou desde então a alcança? */
  vale(p: Planta): boolean;
  /** R17 (d): o relevo mudou num lugar: todo ser relê; das plantas, só as dali. */
  relevoMudou(onde: LugarMudado): void;
  /** DS20: a janela andou: relê só o que a troca ou os `lugares` alcançam, seres e plantas. */
  janelaMudou(troca: TrocaDeJanela, lugares: readonly LugarMudado[]): void;
  /** Uma vez por quadro: esquece os seres guardados quando passam muito do teto da cena. */
  enxugar(): void;
}

export function criarChaoLembrado(tetoSeres: number): ChaoLembrado {
  /** Altura do chão de cada ser (só reconsulta quando ele anda) e de cada planta. */
  const alturas = new Map<string, { x: number; z: number; y: number }>();
  let chaoPlantas = new WeakMap<Planta, ChaoDaPlanta & { edicao: number }>();
  /** B72: os lugares em que o relevo mudou desde a última leitura geral, e as trocas de janela; a planta que um mais novo que a leitura dela alcança é relida. */
  const edicoes: (LugarMudado | TrocaDeJanela)[] = [];
  const alcanca = (e: (typeof edicoes)[number], x: number, z: number): boolean => ('antes' in e ? !leituraContinua(e, x, z, FOLGA_CHAO_M) : (x - e.x) ** 2 + (z - e.z) ** 2 <= e.raio ** 2);
  const vale = (p: Planta): boolean => {
    const a = chaoPlantas.get(p);
    if (!a) return false;
    for (; a.edicao < edicoes.length; a.edicao++) if (alcanca(edicoes[a.edicao], p.x, p.z)) return false;
    return true;
  };
  return {
    vale,
    doSer(id, x, z, m, tol) {
      const a = alturas.get(id);
      if (a && Math.abs(a.x - x) < tol && Math.abs(a.z - z) < tol) return a.y;
      const y = m.altura(x, z);
      alturas.set(id, { x, z, y });
      return y;
    },
    daPlanta(p, m) {
      let a = chaoPlantas.get(p);
      if (a === undefined || !vale(p)) {
        a = {
          chao: m.altura(p.x, p.z), crescer: m.grama ? m.grama(p.x, p.z) : 1, fora: m.semPlanta?.(p.x, p.z) ?? false, edicao: edicoes.length,
        };
        chaoPlantas.set(p, a);
      }
      return a;
    },
    relevoMudou(onde) {
      alturas.clear();
      edicoes.push(onde);
    },
    janelaMudou(troca, lugares) {
      const novas = [troca, ...lugares];
      for (const [id, a] of alturas) if (novas.some((e) => alcanca(e, a.x, a.z))) alturas.delete(id);
      // As duas juntas: a leitura velha com a lista curta valeria para sempre.
      if (edicoes.length + novas.length > MAX_EDICOES) {
        chaoPlantas = new WeakMap();
        edicoes.length = 0;
      }
      edicoes.push(...novas);
    },
    enxugar() {
      if (alturas.size > tetoSeres * 4) alturas.clear();
    },
  };
}
