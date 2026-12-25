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
 * Node). Enquanto esse Worker trabalha (`formasVem`), a espera delas não se esgota.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */
import { faltamFormas } from './mapa/formacoes_montanha';
import { baciasProntas } from './mapa/hidrografia';

export const ESPERA_BACIAS_S = 4;

export class EsperaBacias {
  private falta = 0;
  private faltou = false;
  private achou = false;

  constructor(private readonly formasVem: () => boolean = () => false) {}

  /**
   * Um quadro de `dt` s: conta há quanto tempo falta algo para quem pediu. Só
   * a chegada dele zera a conta: esgotada, a leitura não volta a esperar a cada anel.
   */
  quadro(dt: number): void {
    if (this.faltou) this.falta += dt;
    else if (this.achou) this.falta = 0;
    this.faltou = this.achou = false;
  }

  /** Dá para ler o chão e a água a até `raio` m de `(x, z)` sem traçar rio nem caminho nenhum (ou a espera acabou)? */
  pronto(x: number, z: number, raio: number, semente: number): boolean {
    const formas = !faltamFormas(x - raio, z - raio, x + raio, z + raio, semente);
    if (formas && baciasProntas(x - raio, z - raio, x + raio, z + raio, semente)) {
      this.achou = true;
      return true;
    }
    this.faltou = true;
    return this.falta >= ESPERA_BACIAS_S && (formas || !this.formasVem());
  }
}
