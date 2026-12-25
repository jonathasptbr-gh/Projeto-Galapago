import { leituraContinua } from './continuidade';
import type { Circulo } from './mapa/lajes_montanha';

/** A janela do mapa em que a altura foi lida. */
export interface JanelaDaRota {
  origem: readonly [number, number];
  largura: number;
  altura: number;
  semente: number;
}

/** A altura do ponto olha até tantos m em volta dele. */
export const FOLGA_ALTURA_M = 2;
const MAX_PONTOS = 8192;
/** A troca de janela rebaseia o traço, e o mesmo pontinho volta com o último bit diferente: a chave o arredonda a um milionésimo de metro. */
const CHAVE = 2 ** 20;

/** `troca`: a última em que o ponto ainda servia à rota. */
interface Altura { chao: number; laje: number; velha: boolean; troca: number }

/**
 * A altura do chão sob cada pontinho da rota, guardada: eles ficam nos mesmos (x, z) de um quadro ao outro.
 *
 * DS37: reler os ~400 de uma vez custava um quadro. Cada coisa que muda relê só o que alcança: a troca de
 * janela, quem não estava dentro das duas; a laje que entra ou sai, quem está no círculo dela
 * (`lajesMudadasDesde`); a edição do relevo, tudo.
 */
export class AlturaDaRota {
  private janela: JanelaDaRota | null = null;
  private edicoes = -1;
  private lajes = 0;
  private n = 0;
  private trocas = 0;
  private readonly m = new Map<number, Map<number, Altura>>();

  constructor(
    private readonly alturaDoChao: (x: number, z: number) => number,
    private readonly alturaDaLaje: (x: number, z: number) => number,
    private readonly lajesDesde: (versao: number) => readonly Circulo[] | null,
  ) {}

  /** A altura em (x, z), na janela de agora; além dela vale a do ponto da beira: de lá não há chão desenhado (B102). */
  em(x: number, z: number, janela: JanelaDaRota | null, edicoes: number, lajes: number): number {
    if (janela !== this.janela || edicoes !== this.edicoes || this.n >= MAX_PONTOS) this.mudou(janela, edicoes);
    if (lajes !== this.lajes) this.mudaramLajes(lajes);
    const cx = Math.round(x * CHAVE), cz = Math.round(z * CHAVE);
    let col = this.m.get(cx);
    if (!col) this.m.set(cx, (col = new Map()));
    let a = col.get(cz);
    if (!a || a.velha) {
      const p = naJanela(janela, x, z);
      if (!a) {
        col.set(cz, (a = { chao: this.alturaDoChao(p.x, p.z), laje: 0, velha: true, troca: 0 }));
        this.n++;
      }
      a.laje = this.alturaDaLaje(p.x, p.z);
      a.velha = false;
    }
    a.troca = this.trocas;
    return Math.max(a.chao, a.laje);
  }

  private mudaramLajes(versao: number): void {
    const onde = this.lajesDesde(this.lajes), j = this.janela;
    this.lajes = versao;
    if (onde?.length === 0) return;
    for (const [cx, col] of this.m) {
      const x = cx / CHAVE;
      for (const [cz, a] of col) {
        const z = cz / CHAVE;
        // Fora da janela a altura é a da beira, longe do ponto: relê.
        a.velha ||= !onde || (j !== null && !dentro(j, x, z)) || onde.some((c) => (x - c.x) ** 2 + (z - c.z) ** 2 <= (c.raio + FOLGA_ALTURA_M) ** 2);
      }
    }
  }

  private mudou(agora: JanelaDaRota | null, edicoes: number): void {
    const antes = this.janela;
    const andou = antes && agora && edicoes === this.edicoes && this.n < MAX_PONTOS && antes.semente === agora.semente
      && antes.largura === agora.largura && antes.altura === agora.altura
      && (antes.origem[0] !== agora.origem[0] || antes.origem[1] !== agora.origem[1]);
    this.janela = agora;
    this.edicoes = edicoes;
    if (!andou) {
      this.m.clear();
      this.n = 0;
      return;
    }
    const troca = { antes: antes.origem, agora: agora.origem, largura: agora.largura, altura: agora.altura };
    for (const [cx, col] of this.m) {
      const x = cx / CHAVE;
      for (const [cz, a] of col) {
        const z = cz / CHAVE;
        // Fora das duas a altura é a da beira, e a beira andou. O ponto que a rota não leu desde a outra troca já não é dela.
        if (a.troca === this.trocas && dentro(agora, x, z) && leituraContinua(troca, x, z, FOLGA_ALTURA_M)) continue;
        col.delete(cz);
        this.n--;
      }
      if (!col.size) this.m.delete(cx);
    }
    this.trocas++;
  }
}

/** O ponto, ou o da beira da janela mais perto dele. */
export const naJanela = (j: JanelaDaRota | null, x: number, z: number): { x: number; z: number } => j
  ? { x: Math.min(j.origem[0] + j.largura, Math.max(j.origem[0], x)), z: Math.min(j.origem[1] + j.altura, Math.max(j.origem[1], z)) }
  : { x, z };

const dentro = (j: JanelaDaRota, x: number, z: number): boolean =>
  x > j.origem[0] && z > j.origem[1] && x < j.origem[0] + j.largura && z < j.origem[1] + j.altura;
