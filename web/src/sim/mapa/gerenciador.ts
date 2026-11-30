/**
 * Gerenciador da janela ativa — streaming em chunks, sem DOM e sem three.
 *
 * A janela é uma 80×80 células gerada por `gerarJanela` e a origem anda de 16
 * em 16 células (um chunk). O gerenciador só decide *quando* regenerar: a
 * geração continua pura em `(origem, semente)`. Quando a janela muda, o
 * `deslocamento` diz quanto as coordenadas locais andaram em células, para o
 * chamador rebasear corpo, câmera e efeitos (1 célula = 32 px).
 */

import {
  ALTURA_JANELA,
  LARGURA_JANELA,
  MUNDO_CELULAS,
  SEMENTE_MUNDO,
  TAMANHO_CHUNK,
} from './campo';
import { gerarJanela, type MapaGerado } from './janela';

const MEIA_LARGURA_MUNDO = MUNDO_CELULAS / 2;
const ORIGEM_MINIMA = -MEIA_LARGURA_MUNDO;
const ORIGEM_MAXIMA_X = MEIA_LARGURA_MUNDO - LARGURA_JANELA;
const ORIGEM_MAXIMA_Z = MEIA_LARGURA_MUNDO - ALTURA_JANELA;
const PASSOS_POR_EIXO = 8;

function limitar(v: number, minimo: number, maximo: number): number {
  return Math.max(minimo, Math.min(maximo, v));
}

function exigirChunk(v: number, nome: string): void {
  if (!Number.isInteger(v) || v % TAMANHO_CHUNK !== 0) {
    throw new Error(`${nome}=${v} precisa ser múltiplo de ${TAMANHO_CHUNK}`);
  }
}

export class GerenciadorJanela {
  readonly semente: number;
  private origemX: number;
  private origemZ: number;
  private janela: MapaGerado;
  private deslocamentoX = 0;
  private deslocamentoZ = 0;

  constructor(origemX: number, origemZ: number, semente: number = SEMENTE_MUNDO) {
    exigirChunk(origemX, 'origemX');
    exigirChunk(origemZ, 'origemZ');
    this.semente = semente;
    this.origemX = limitar(origemX, ORIGEM_MINIMA, ORIGEM_MAXIMA_X);
    this.origemZ = limitar(origemZ, ORIGEM_MINIMA, ORIGEM_MAXIMA_Z);
    this.janela = gerarJanela(this.origemX, this.origemZ, this.semente);
  }

  get origem(): [number, number] {
    return [this.origemX, this.origemZ];
  }

  get mapa(): MapaGerado {
    return this.janela;
  }

  /** Deslocamento em CÉLULAS desde a última mudança (0,0 se não mudou). */
  get deslocamento(): [number, number] {
    return [this.deslocamentoX, this.deslocamentoZ];
  }

  /**
   * Garante que a célula local `(localX, localZ)` fique a `margem` células da
   * borda, andando um chunk por vez. Devolve `true` se a janela mudou.
   */
  atualizar(localX: number, localZ: number, margem = 16): boolean {
    const dx = this.deslizarEixo(localX, margem, true);
    const dz = this.deslizarEixo(localZ, margem, false);
    const mudou = dx !== 0 || dz !== 0;

    if (mudou) {
      this.janela = gerarJanela(this.origemX, this.origemZ, this.semente);
      this.deslocamentoX = dx;
      this.deslocamentoZ = dz;
    } else {
      this.deslocamentoX = 0;
      this.deslocamentoZ = 0;
    }

    return mudou;
  }

  /** Move a janela em chunks (debug). A origem fica limitada ao mundo. */
  mover(dxChunks: number, dzChunks: number): void {
    if (!Number.isInteger(dxChunks) || !Number.isInteger(dzChunks)) {
      throw new Error(`mover(${dxChunks}, ${dzChunks}) precisa de chunks inteiros`);
    }
    const novoX = limitar(
      this.origemX + dxChunks * TAMANHO_CHUNK,
      ORIGEM_MINIMA,
      ORIGEM_MAXIMA_X,
    );
    const novoZ = limitar(
      this.origemZ + dzChunks * TAMANHO_CHUNK,
      ORIGEM_MINIMA,
      ORIGEM_MAXIMA_Z,
    );
    const dx = novoX - this.origemX;
    const dz = novoZ - this.origemZ;

    if (dx === 0 && dz === 0) {
      this.deslocamentoX = 0;
      this.deslocamentoZ = 0;
      return;
    }

    this.origemX = novoX;
    this.origemZ = novoZ;
    this.janela = gerarJanela(this.origemX, this.origemZ, this.semente);
    this.deslocamentoX = dx;
    this.deslocamentoZ = dz;
  }

  /**
   * Converte uma posição local em px da janela ANTERIOR para a nova:
   * subtrai `deslocamento * 32`.
   */
  rebasear(pos: { x: number; y: number }): { x: number; y: number } {
    return {
      x: pos.x - this.deslocamentoX * 32,
      y: pos.y - this.deslocamentoZ * 32,
    };
  }

  /** Um eixo por vez, no máximo 8 chunks — borda do mundo não trava o laço. */
  private deslizarEixo(local: number, margem: number, eixoX: boolean): number {
    const tamanho = eixoX ? LARGURA_JANELA : ALTURA_JANELA;
    let posicao = local;
    let delta = 0;

    for (let passo = 0; passo < PASSOS_POR_EIXO; passo++) {
      if (posicao < margem && this.podeDeslocar(eixoX, -1)) {
        this.aplicar(eixoX, -TAMANHO_CHUNK);
        posicao += TAMANHO_CHUNK;
        delta -= TAMANHO_CHUNK;
      } else if (posicao > tamanho - margem && this.podeDeslocar(eixoX, 1)) {
        this.aplicar(eixoX, TAMANHO_CHUNK);
        posicao -= TAMANHO_CHUNK;
        delta += TAMANHO_CHUNK;
      } else {
        break;
      }
    }

    return delta;
  }

  private podeDeslocar(eixoX: boolean, direcao: -1 | 1): boolean {
    if (eixoX) {
      return direcao < 0 ? this.origemX > ORIGEM_MINIMA : this.origemX < ORIGEM_MAXIMA_X;
    }
    return direcao < 0 ? this.origemZ > ORIGEM_MINIMA : this.origemZ < ORIGEM_MAXIMA_Z;
  }

  private aplicar(eixoX: boolean, delta: number): void {
    if (eixoX) this.origemX += delta;
    else this.origemZ += delta;
  }
}
