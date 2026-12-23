/**
 * DO1: QUEM LÊ A ÁGUA ESPERA O WORKER. A primeira leitura do chão num lugar
 * cujas bacias a thread principal não tem traça os rios de até nove delas no
 * quadro (~90 ms no Node, ~200 ms no celular). O Worker manda as da janela
 * seguinte com ela; aqui se sabe se já chegaram. Se não chegam em
 * `ESPERA_BACIAS_S` (sem Worker, ou janela que nunca vem), a leitura sai assim
 * mesmo, para o lugar não ficar vazio.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */
import { baciasProntas } from './mapa/hidrografia';

export const ESPERA_BACIAS_S = 4;

export class EsperaBacias {
  private falta = 0;
  private faltou = false;
  private achou = false;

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
}
