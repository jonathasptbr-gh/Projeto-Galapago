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
  LIMITE_COORDENADA,
  SEMENTE_MUNDO,
  TAMANHO_CHUNK,
} from './campo';
import { gerarJanela, type MapaGerado } from './janela';
import { clamp } from '../rng';

/**
 * A janela anda quando o corpo chega a esta distância (células) de uma borda.
 *
 * 16 → 24 (2026-12-03): a câmera alta mostra ~14,4 células à frente do foco
 * e o foco ainda se adianta até ~6,2 células na rota (`sistemas/camera.ts`): ~20,6
 * células à frente do corpo. Com 16 o operador via a borda da janela (o vazio
 * sem chunk) no topo da tela andando em linha reta. A troca continua de 16 em
 * 16 células (um chunk); muda só onde ela acontece. As funções puras daqui
 * mantêm 16 como padrão do parâmetro; o jogo passa esta margem (ou uma maior,
 * com a tela deitada: `margemDaVista`, em `controls.ts`) pelo coordenador.
 */
export const MARGEM_JANELA = 24;

/**
 * O mundo não tem borda (G1 do habitat): estes limites são só o de sanidade
 * das coordenadas (`LIMITE_COORDENADA`), não uma borda do mapa.
 */
const MEIA_LARGURA_MUNDO = LIMITE_COORDENADA;
const ORIGEM_MINIMA = -MEIA_LARGURA_MUNDO;
const ORIGEM_MAXIMA_X = MEIA_LARGURA_MUNDO - LARGURA_JANELA;
const ORIGEM_MAXIMA_Z = MEIA_LARGURA_MUNDO - ALTURA_JANELA;
/** Só o salto (TELEPORTE) passa de um passo; o teto (16 km) é o de sanidade, para um salto longe trocar de janela uma vez só (DO1). */
const PASSOS_POR_EIXO = 1024;

/**
 * A origem que a janela de canto pedido de fato usa (limitada ao mundo), sem
 * gerar o mapa: o boot manda o pedido ao Worker antes de o gerente existir.
 */
export function origemDaJanela(origemX: number, origemZ: number): [number, number] {
  return [clamp(origemX, ORIGEM_MINIMA, ORIGEM_MAXIMA_X), clamp(origemZ, ORIGEM_MINIMA, ORIGEM_MAXIMA_Z)];
}

function exigirChunk(v: number, nome: string): void {
  if (!Number.isInteger(v) || v % TAMANHO_CHUNK !== 0) {
    throw new Error(`${nome}=${v} precisa ser múltiplo de ${TAMANHO_CHUNK}`);
  }
}

/** Quantos chunks a janela andou em um eixo, e onde ela ficou. */
export interface DeslizeJanela {
  origemX: number;
  origemZ: number;
  /** Deslocamento em CÉLULAS (positivo = a janela andou para +x/+z). */
  dx: number;
  dz: number;
  mudou: boolean;
}

/**
 * A REGRA DO STREAMING, pura: dada a origem da janela e a posição LOCAL do
 * jogador (em células), devolve o próximo canto e o deslocamento, andando um
 * chunk por vez até o jogador caber. É esta função que `atualizar`
 * aplica e que a pré-construção usa para prever a janela seguinte — as duas
 * não podem divergir, então existe uma só.
 */
export function deslizarJanela(
  origemX: number,
  origemZ: number,
  localX: number,
  localZ: number,
  margem = 16
): DeslizeJanela {
  let ox = origemX;
  let oz = origemZ;
  let px = localX;
  let pz = localZ;
  let dx = 0;
  let dz = 0;

  for (let passo = 0; passo < PASSOS_POR_EIXO; passo++) {
    if (px < margem && ox > ORIGEM_MINIMA) {
      ox -= TAMANHO_CHUNK;
      px += TAMANHO_CHUNK;
      dx -= TAMANHO_CHUNK;
    } else if (px > LARGURA_JANELA - margem && ox < ORIGEM_MAXIMA_X) {
      ox += TAMANHO_CHUNK;
      px -= TAMANHO_CHUNK;
      dx += TAMANHO_CHUNK;
    } else {
      break;
    }
  }
  for (let passo = 0; passo < PASSOS_POR_EIXO; passo++) {
    if (pz < margem && oz > ORIGEM_MINIMA) {
      oz -= TAMANHO_CHUNK;
      pz += TAMANHO_CHUNK;
      dz -= TAMANHO_CHUNK;
    } else if (pz > ALTURA_JANELA - margem && oz < ORIGEM_MAXIMA_Z) {
      oz += TAMANHO_CHUNK;
      pz -= TAMANHO_CHUNK;
      dz += TAMANHO_CHUNK;
    } else {
      break;
    }
  }

  // O salto que não reaproveita nenhum chunk (TELEPORTE, ensaio) cai com ela no meio da janela: andando
  // só até caber, a janela de quem chega dependia do lado de onde veio, e as árvores de uma borda mudavam.
  if (Math.abs(dx) >= LARGURA_JANELA || Math.abs(dz) >= ALTURA_JANELA) {
    const [cx, cz] = origemDaJanela(...cantoDaJanela(origemX + localX, origemZ + localZ));
    const lx = origemX + localX - cx, lz = origemZ + localZ - cz;
    if (Math.min(lx, lz) >= margem && lx <= LARGURA_JANELA - margem && lz <= ALTURA_JANELA - margem) {
      return { origemX: cx, origemZ: cz, dx: cx - origemX, dz: cz - origemZ, mudou: true };
    }
  }
  return { origemX: ox, origemZ: oz, dx, dz, mudou: dx !== 0 || dz !== 0 };
}

/** O canto da janela que tem o ponto do mundo no meio, na grade dos chunks. */
export function cantoDaJanela(x: number, z: number): [number, number] {
  const em = (v: number, lado: number): number => Math.round((v - lado / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK;
  return [em(x, LARGURA_JANELA), em(z, ALTURA_JANELA)];
}

/** A janela que vai valer quando o jogador cruzar a borda. */
export interface AproximacaoJanela {
  origem: [number, number];
  dx: number;
  dz: number;
}

/**
 * PRÉ-CONSTRUÇÃO: a janela que VAI valer quando o jogador cruzar a margem, sem
 * esperar o cruzamento. `distancia` é a antecedência em células (24 = 5,7 s de
 * caminhada a 4,2 unidade/s) e `dir` é o deslocamento do corpo no último quadro
 * (em células), que evita preparar a borda errada quando ele está no miolo.
 *
 * Escolhe UM eixo: o de menor distância até o disparo, entre os eixos em que o
 * corpo está andando na direção daquela borda. Um corpo que atravessa duas
 * bordas no mesmo quadro (canto) não é previsto — o shift cai no fallback, o
 * que é raro e não erra o desenho.
 */
export function preverAproximacao(
  origemX: number,
  origemZ: number,
  localX: number,
  localZ: number,
  distancia = 24,
  margem = 16,
  dir: { x: number; z: number } = { x: 0, z: 0 }
): AproximacaoJanela {
  const d = Math.max(0, Math.min(distancia, LARGURA_JANELA / 2));
  const oeste = localX - margem;
  const leste = LARGURA_JANELA - margem - localX;
  const norte = localZ - margem;
  const sul = ALTURA_JANELA - margem - localZ;

  let dx = 0;
  let dz = 0;
  let escolha = Infinity;
  if (dir.x < -1e-4 && oeste >= 0 && oeste <= d && origemX > ORIGEM_MINIMA && oeste < escolha) {
    dx = -TAMANHO_CHUNK;
    escolha = oeste;
  }
  if (dir.x > 1e-4 && leste >= 0 && leste <= d && origemX < ORIGEM_MAXIMA_X && leste < escolha) {
    dx = TAMANHO_CHUNK;
    escolha = leste;
  }
  if (dir.z < -1e-4 && norte >= 0 && norte <= d && origemZ > ORIGEM_MINIMA && norte < escolha) {
    dz = -TAMANHO_CHUNK;
    dx = 0;
    escolha = norte;
  }
  if (dir.z > 1e-4 && sul >= 0 && sul <= d && origemZ < ORIGEM_MAXIMA_Z && sul < escolha) {
    dz = TAMANHO_CHUNK;
    dx = 0;
    escolha = sul;
  }
  return { origem: [origemX + dx, origemZ + dz], dx, dz };
}

/** Uma troca prevista pela trajetória (`preverSequencia`). */
export interface TrocaPrevista {
  /** Canto da janela depois desta troca. */
  origem: [number, number];
  /** Deslocamento desta troca em células (um chunk por eixo, como `deslizarJanela`). */
  dx: number;
  dz: number;
  /** Tempo até esta troca desde o início, na unidade da velocidade dada (ex.: quadros). */
  tempo: number;
}

/** Folga para o ponto do disparo cair DEPOIS dele (o disparo é estrito em `deslizarJanela`). */
const FOLGA_DISPARO = 1e-6;

/**
 * L4 (2026-12-15): AS PRÓXIMAS TROCAS PELA TRAJETÓRIA. A partir do canto
 * `(origemX, origemZ)` e da posição LOCAL do corpo (células), andando em linha
 * reta com a velocidade `vel` (células por unidade de tempo), devolve até `n`
 * trocas na ordem em que acontecem: em cada uma, o eixo cujo disparo de borda
 * (`margem`) chega primeiro — os dois, se chegam juntos — e a janela que
 * `deslizarJanela` escolhe ali; a posição segue rebaseada para a janela nova.
 * Parado (ou sem eixo a cruzar, ou no limite de sanidade), a lista para.
 * É o que o streaming usa para prever a janela DEPOIS da próxima (W2).
 */
export function preverSequencia(
  origemX: number,
  origemZ: number,
  localX: number,
  localZ: number,
  vel: { x: number; z: number },
  margem = 16,
  n = 1
): TrocaPrevista[] {
  const tempoAte = (v: number, p: number, lado: number): number => {
    if (v > 1e-9) return Math.max(0, lado - margem - p) / v;
    if (v < -1e-9) return Math.max(0, p - margem) / -v;
    return Infinity;
  };
  const out: TrocaPrevista[] = [];
  let ox = origemX;
  let oz = origemZ;
  let px = localX;
  let pz = localZ;
  let tempo = 0;
  for (let i = 0; i < n; i++) {
    const tx = tempoAte(vel.x, px, LARGURA_JANELA);
    const tz = tempoAte(vel.z, pz, ALTURA_JANELA);
    const dt = Math.min(tx, tz);
    if (!Number.isFinite(dt)) break;
    let nx = px + vel.x * dt;
    let nz = pz + vel.z * dt;
    // O eixo que dispara passa um fio do disparo (o outro anda o que andou).
    if (tx === dt) nx += Math.sign(vel.x) * FOLGA_DISPARO;
    if (tz === dt) nz += Math.sign(vel.z) * FOLGA_DISPARO;
    const d = deslizarJanela(ox, oz, nx, nz, margem);
    if (!d.mudou) break;
    tempo += dt;
    ox = d.origemX;
    oz = d.origemZ;
    px = nx - d.dx;
    pz = nz - d.dz;
    out.push({ origem: [ox, oz], dx: d.dx, dz: d.dz, tempo });
  }
  return out;
}

/**
 * DIREÇÃO PARA CORPO PARADO (2026-11-30). A pré-construção só sabia apostar na
 * borda quando o corpo andava: `preverAproximacao` depende da direção do último
 * quadro, e parado ela é zero — a janela seguinte nunca começava a ser montada e
 * a borda chegava com o jogo caindo no shift síncrono.
 *
 * Devolve um vetor UNITÁRIO para o eixo cujo disparo de borda está mais perto,
 * medido como em `preverAproximacao`: em células, do corpo até o disparo
 * (`localX - margem` no oeste, `LARGURA_JANELA - margem - localX` no leste, idem
 * em z). Só entra eixo dentro de `distancia` e com a origem ainda podendo andar
 * naquele sentido — na borda do mundo o vetor não aponta para fora.
 *
 * Sem candidato, ou com dois eixos EXATAMENTE à mesma distância, devolve
 * `{x:0,z:0}`: não há lado mais perto para apostar. É o caso do miolo de uma
 * janela 80×80, onde os quatro disparos ficam a `40 − margem` células (com a
 * antecedência de 40 do jogo, todo o resto da janela tem um lado a preferir).
 */
export function direcaoMaisProxima(
  origemX: number,
  origemZ: number,
  localX: number,
  localZ: number,
  margem = 16,
  distancia = 40
): { x: number; z: number } {
  const candidatos = [
    { d: localX - margem, x: -1, z: 0, pode: origemX > ORIGEM_MINIMA },
    {
      d: LARGURA_JANELA - margem - localX,
      x: 1,
      z: 0,
      pode: origemX < ORIGEM_MAXIMA_X,
    },
    { d: localZ - margem, x: 0, z: -1, pode: origemZ > ORIGEM_MINIMA },
    {
      d: ALTURA_JANELA - margem - localZ,
      x: 0,
      z: 1,
      pode: origemZ < ORIGEM_MAXIMA_Z,
    },
  ];
  let melhor: (typeof candidatos)[number] | null = null;
  let empate = false;
  for (const c of candidatos) {
    if (!c.pode || c.d < 0 || c.d > distancia) continue;
    if (!melhor) {
      melhor = c;
      continue;
    }
    const diferenca = melhor.d - c.d;
    if (diferenca > 1e-9) {
      melhor = c;
      empate = false;
    } else if (diferenca > -1e-9) {
      empate = true;
    }
  }
  if (!melhor || empate) return { x: 0, z: 0 };
  return { x: melhor.x, z: melhor.z };
}

export class GerenciadorJanela {
  readonly semente: number;
  private origemX: number;
  private origemZ: number;
  private janela: MapaGerado;
  private deslocamentoX = 0;
  private deslocamentoZ = 0;

  /** `pronta`: a janela desta mesma origem e semente, feita no Worker do boot. */
  constructor(origemX: number, origemZ: number, semente: number = SEMENTE_MUNDO, pronta?: MapaGerado) {
    exigirChunk(origemX, 'origemX');
    exigirChunk(origemZ, 'origemZ');
    this.semente = semente;
    [this.origemX, this.origemZ] = origemDaJanela(origemX, origemZ);
    const serve = pronta?.semente === semente && pronta.origem[0] === this.origemX && pronta.origem[1] === this.origemZ;
    this.janela = serve ? pronta : gerarJanela(this.origemX, this.origemZ, this.semente);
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
    const deslize = deslizarJanela(this.origemX, this.origemZ, localX, localZ, margem);

    if (deslize.mudou) {
      this.origemX = deslize.origemX;
      this.origemZ = deslize.origemZ;
      this.janela = gerarJanela(this.origemX, this.origemZ, this.semente);
      this.deslocamentoX = deslize.dx;
      this.deslocamentoZ = deslize.dz;
    } else {
      this.deslocamentoX = 0;
      this.deslocamentoZ = 0;
    }

    return deslize.mudou;
  }

  /**
   * A janela que `atualizar` escolheria AGORA, sem gerar nem mudar nada. É a
   * mesma regra (`deslizarJanela`), então a pré-construção pode apostar nela.
   */
  prever(localX: number, localZ: number, margem = 16): DeslizeJanela {
    return deslizarJanela(this.origemX, this.origemZ, localX, localZ, margem);
  }

  /** A janela que VAI valer quando o jogador se aproximar da borda. */
  aproximacao(
    localX: number,
    localZ: number,
    distancia = 24,
    margem = 16,
    dir: { x: number; z: number } = { x: 0, z: 0 }
  ): AproximacaoJanela {
    return preverAproximacao(this.origemX, this.origemZ, localX, localZ, distancia, margem, dir);
  }

  /**
   * Troca a janela por uma já preparada (pré-construção). Só aceita o mapa se
   * a origem for EXATAMENTE a que a regra do streaming pede agora; senão
   * devolve `false` e o chamador cai no `atualizar` síncrono. O `mapa` vira o
   * `mapa` do gerenciador (o mesmo objeto que a cena já desenhou).
   */
  aplicarPrevisto(mapa: MapaGerado, localX: number, localZ: number, margem = 16): boolean {
    const deslize = deslizarJanela(this.origemX, this.origemZ, localX, localZ, margem);
    if (!deslize.mudou) return false;
    if (mapa.semente !== this.semente) return false;
    if (mapa.origem[0] !== deslize.origemX || mapa.origem[1] !== deslize.origemZ) return false;
    if (mapa.largura !== LARGURA_JANELA || mapa.altura !== ALTURA_JANELA) return false;

    this.origemX = deslize.origemX;
    this.origemZ = deslize.origemZ;
    this.janela = mapa;
    this.deslocamentoX = deslize.dx;
    this.deslocamentoZ = deslize.dz;
    return true;
  }

  /** Move a janela em chunks (debug). A origem só para no limite de sanidade. */
  mover(dxChunks: number, dzChunks: number): void {
    if (!Number.isInteger(dxChunks) || !Number.isInteger(dzChunks)) {
      throw new Error(`mover(${dxChunks}, ${dzChunks}) precisa de chunks inteiros`);
    }
    const novoX = clamp(
      this.origemX + dxChunks * TAMANHO_CHUNK,
      ORIGEM_MINIMA,
      ORIGEM_MAXIMA_X,
    );
    const novoZ = clamp(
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
}
