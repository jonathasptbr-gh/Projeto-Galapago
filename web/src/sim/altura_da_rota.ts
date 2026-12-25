import { leituraContinua } from './continuidade';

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

interface Altura { chao: number; laje: number; lajes: number }

/**
 * A altura do chão sob cada pontinho da rota, guardada: eles ficam nos mesmos (x, z) de um quadro ao outro.
 *
 * DS37: reler os ~400 de uma vez custava um quadro. Cada coisa que muda relê só o que alcança: a troca de
 * janela, quem não estava dentro das duas; a laje que entra ou sai, só a laje (`alturaDaLaje`, barata); a
 * edição do relevo, tudo. O número é sempre o de agora.
 */
export class AlturaDaRota {
  private janela: JanelaDaRota | null = null;
  private edicoes = -1;
  private n = 0;
  private readonly m = new Map<number, Map<number, Altura>>();

  constructor(
    private readonly alturaDoChao: (x: number, z: number) => number,
    private readonly alturaDaLaje: (x: number, z: number) => number,
  ) {}

  /** A altura em (x, z), na janela de agora; além dela vale a do ponto da beira: de lá não há chão desenhado (B102). */
  em(x: number, z: number, janela: JanelaDaRota | null, edicoes: number, lajes: number): number {
    if (janela !== this.janela || edicoes !== this.edicoes || this.n >= MAX_PONTOS) this.mudou(janela, edicoes);
    let col = this.m.get(x);
    if (!col) this.m.set(x, (col = new Map()));
    let a = col.get(z);
    if (a && a.lajes === lajes) return Math.max(a.chao, a.laje);
    const px = janela ? Math.min(janela.origem[0] + janela.largura, Math.max(janela.origem[0], x)) : x;
    const pz = janela ? Math.min(janela.origem[1] + janela.altura, Math.max(janela.origem[1], z)) : z;
    if (!a) {
      col.set(z, (a = { chao: this.alturaDoChao(px, pz), laje: 0, lajes }));
      this.n++;
    }
    a.laje = this.alturaDaLaje(px, pz);
    a.lajes = lajes;
    return Math.max(a.chao, a.laje);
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
    const dentro = (x: number, z: number): boolean =>
      x > agora.origem[0] && z > agora.origem[1] && x < agora.origem[0] + agora.largura && z < agora.origem[1] + agora.altura;
    for (const [x, col] of this.m) {
      for (const z of col.keys()) {
        // Fora das duas a altura é a da beira, e a beira andou.
        if (dentro(x, z) && leituraContinua(troca, x, z, FOLGA_ALTURA_M)) continue;
        col.delete(z);
        this.n--;
      }
      if (!col.size) this.m.delete(x);
    }
  }
}
