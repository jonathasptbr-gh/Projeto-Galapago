/**
 * DO1: QUEM LÊ A ÁGUA ESPERA O WORKER. A primeira leitura do chão num lugar
 * cujas bacias a thread principal não tem traça os rios de até nove delas no
 * quadro (~90 ms no Node, ~200 ms no celular). O Worker manda as da janela
 * seguinte com ela; aqui se sabe se já chegaram. Se não chegam em
 * `ESPERA_BACIAS_S` (sem Worker, ou janela que nunca vem), a leitura sai assim
 * mesmo, para o lugar não ficar vazio.
 *
 * DS23: o maciço pede também as formas da montanha, que chegam segundos depois do boot, por um Worker próprio: a janela
 * que só o anel dos bichos leva até lá vem sem elas, e a primeira leitura traçaria os caminhos no quadro (~1,3 s no
 * Node). Enquanto esse Worker trabalha (`formasVem`), só as células de lá esperam (`rocha`); as outras nascem.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */
import { faltamFormas } from './mapa/formacoes_montanha';
import { baciasProntas } from './mapa/hidrografia';

export const ESPERA_BACIAS_S = 4;
/** DS23: até onde (u) do centro da célula as leituras dela chegam ao chão: a mancha, a planta e as pedras da serra que a grama dela procura em volta. */
const ALCANCE_DA_CELULA = 32;

export class EsperaBacias {
  private falta = 0;
  private faltou = false;
  private achou = false;

  constructor(private readonly formasVem: () => boolean = () => false) {}

  /**
   * Um quadro de `dt` s: conta há quanto tempo falta bacia para quem pediu. Só
   * a chegada delas zera a conta: esgotada, a leitura não volta a esperar a cada anel.
   */
  quadro(dt: number): void {
    if (this.faltou) this.falta += dt;
    else if (this.achou) this.falta = 0;
    this.faltou = this.achou = false;
  }

  /** Dá para ler a água a até `raio` m de `(x, z)` sem traçar rio nenhum (ou a espera acabou)? */
  pronto(x: number, z: number, raio: number, semente: number): boolean {
    if (baciasProntas(x - raio, z - raio, x + raio, z + raio, semente)) {
      this.achou = true;
      return true;
    }
    this.faltou = true;
    return this.falta >= ESPERA_BACIAS_S;
  }

  /** DS23: a célula de centro `(x, z)` se lê sem traçar os caminhos da montanha (ou ninguém os traz)? */
  rocha(x: number, z: number, semente: number): boolean {
    return !faltamFormas(x - ALCANCE_DA_CELULA, z - ALCANCE_DA_CELULA, x + ALCANCE_DA_CELULA, z + ALCANCE_DA_CELULA, semente) || !this.formasVem();
  }
}
