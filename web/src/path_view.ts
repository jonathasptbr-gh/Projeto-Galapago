import * as THREE from 'three';
import { numero } from './sim/cfg';
import { hipot, type Vec2 } from './sim/vec';
import { comprimento, pontoEm } from './sim/trajetoria';
import { mostrarSeTem } from './malhas_vazias';
import { COR_CAMINHO, ESTILO_CAMINHO } from './cor_caminho';

const STEP = 9; // px de sim entre pontinhos
const MAX_DOTS = 420;
const GOLD = COR_CAMINHO;

/**
 * O pontilhado começa à frente do corpo (operador, 0.1.77): o `tracoT` é o
 * arco sob o CENTRO do lobo; o focinho fica meio corpo à frente e o primeiro
 * ponto, mais meio corpo além dele — um corpo inteiro a partir do centro.
 */
export const FOLGA_CORPO = 1;

/**
 * O arco (px da sim) onde o pontilhado começa: `tracoT` mais
 * `FOLGA_CORPO` × o comprimento atual do corpo (px).
 * Comprimento não finito ou negativo conta 0 (o começo de antes).
 */
export function inicioDoPontilhado(tracoT: number, comprimentoCorpoPx: number): number {
  const c = Number.isFinite(comprimentoCorpoPx) && comprimentoCorpoPx > 0 ? comprimentoCorpoPx : 0;
  return tracoT + FOLGA_CORPO * c;
}

/**
 * Caminho pontilhado, apagando o trecho já andado, com marca no destino.
 *
 * O Y não é fixo: `update` recebe `alturaEm` (`sistemas/caminho.ts` passa a neve do splat) e
 * soma esse acréscimo aos pontos e ao marcador. Sem isso o caminho fica ABAIXO
 * da casca de neve do chão (que levanta até 0,22) e some no branco.
 */
export class PathView {
  readonly dots: THREE.InstancedMesh;
  readonly marker: THREE.Group;
  /** Ponto reaproveitado da amostragem (o `local` só lê x/y). */
  private readonly ponto: Vec2 = { x: 0, y: 0 };
  /** O mesmo ponto na cena, onde o `local` o escreve. */
  private readonly naCena = { x: 0, z: 0 };

  /**
   * B33: `cenaPorCima` (`Pipeline.cenaPorCima`) é a cena desenhada depois do
   * passe final; o caminho mora nela, por cima de tudo (fixo desde o R19):
   * sem teste de profundidade e com mistura normal (o aditivo sumia na neve e
   * na grama clara). Sem contorno (T1b: o contorno escuro saiu).
   */
  constructor(cenaPorCima: THREE.Scene) {
    const geo = new THREE.CircleGeometry(0.055, 10);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: GOLD,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      // DS23: sem isto o three desenha os discos duas vezes (o avesso, vazio, e o direito) e procura o programa de novo em cada uma, a cada quadro.
      forceSinglePass: true,
    });
    this.dots = new THREE.InstancedMesh(geo, mat, MAX_DOTS);
    // DS23: o `InstancedMesh` nasce com a identidade em todos; o `update` só escreve a posição, sem passar por `Object3D`.
    this.dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dots.count = 0;
    mostrarSeTem(this.dots);
    // Sem rota fica fora da lista; compila no desenho de aquecimento do boot.
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 3;
    this.dots.name = 'caminho-pontos';

    this.marker = new THREE.Group();
    this.marker.name = 'caminho-destino';
    const matAnel = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.95, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, depthTest: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.23, 24), matAnel);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 4;
    this.marker.add(ring);
    const matDiamante = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9, depthTest: false });
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), matDiamante);
    diamond.position.y = 0.22;
    diamond.renderOrder = 4;
    this.marker.add(diamond);
    this.marker.visible = false;
    this.marker.renderOrder = 4;
    cenaPorCima.add(this.dots, this.marker);
  }

  /**
   * `local` converte o ponto da sim em mundo, no objeto `em` (um só para todos os pontos); `alturaEm` (opcional) devolve o
   * acréscimo de Y naquele ponto de mundo — o chão sobe com a neve, o caminho
   * sobe junto. `comprimentoCorpoPx`: o corpo do lobo (px da sim) — o
   * pontilhado começa em `inicioDoPontilhado` e não atravessa o corpo.
   * `total`: o comprimento do traço, de quem já o tem (`Corpo.totalTraco`).
   */
  update(
    traco: Vec2[],
    tracoT: number,
    local: (q: Vec2, em: { x: number; z: number }) => { x: number; z: number },
    alturaEm?: (l: { x: number; z: number }) => number,
    comprimentoCorpoPx = 0,
    total = comprimento(traco)
  ): void {
    const emAltura = (l: { x: number; z: number }): number => {
      return numero(alturaEm?.(l), 0);
    };
    if (!traco.length || total < 1) {
      this.dots.count = 0;
      mostrarSeTem(this.dots);
      this.marker.visible = false;
      return;
    }
    let n = 0;
    const matrizes = this.dots.instanceMatrix.array;
    // Amostra SEMPRE a partir do início do traço, em passos fixos. O trecho
    // andado é escondido, mas os pontos restantes NÃO mudam de lugar: se a
    // amostragem começasse em `tracoT`, todos deslizariam como uma cobra.
    // Percorre o traço UMA vez, com o segmento avançando junto com `s` (antes
    // cada ponto refazia a soma desde o começo: pontos × segmentos por quadro).
    // Mesma conta do `pontoEm` de sim/trajetoria (mesmo acúmulo, mesma ordem): o
    // resultado é idêntico, só não recomeça do zero a cada ponto.
    let i = 0;
    let acc = 0;
    const inicio = inicioDoPontilhado(tracoT, comprimentoCorpoPx);
    for (let s = 0; s <= total && n < MAX_DOTS; s += STEP) {
      if (s < inicio - 0.001) continue;
      let q: Vec2 = traco[traco.length - 1];
      if (s <= 0) q = traco[0];
      else {
        for (; i < traco.length - 1; i++) {
          const a = traco[i];
          const b = traco[i + 1];
          const d = hipot(b.x - a.x, b.y - a.y);
          if (acc + d >= s) {
            const t = d < 1e-6 ? 0 : (s - acc) / d;
            this.ponto.x = a.x + (b.x - a.x) * t;
            this.ponto.y = a.y + (b.y - a.y) * t;
            q = this.ponto;
            break;
          }
          acc += d;
        }
      }
      const l = local(q, this.naCena), o = 16 * n++;
      matrizes[o + 12] = l.x;
      matrizes[o + 13] = 0.09 + emAltura(l);
      matrizes[o + 14] = l.z;
    }
    // último ponto sempre aparece, mesmo se o passo não cair nele
    const fim = pontoEm(traco, total);
    // A altura do fim serve ao último pontinho e ao marcador: uma conta só.
    let hFim = Number.NaN;
    // Perto do fim, o último ponto também respeita a folga (não cai no corpo);
    // o marcador do destino segue aparecendo.
    if (fim && n < MAX_DOTS && total >= inicio - 0.001) {
      const l = local(fim, this.naCena), o = 16 * n++;
      hFim = emAltura(l);
      matrizes[o + 12] = l.x;
      matrizes[o + 13] = 0.09 + hFim;
      matrizes[o + 14] = l.z;
    }
    // CAMINHO: SÓ DESTINO (opção do jogador): sem pontilhado, nem durante o
    // traço nem depois; o marcador do destino (abaixo) segue.
    if (ESTILO_CAMINHO.soDestino) n = 0;
    this.dots.count = n;
    mostrarSeTem(this.dots);
    this.dots.instanceMatrix.needsUpdate = true;

    if (fim) {
      const l = local(fim, this.naCena);
      // `emAltura` nunca dá NaN (o não finito vira 0): NaN aqui é "não calculada".
      this.porMarca(l, Number.isNaN(hFim) ? emAltura(l) : hFim);
    } else {
      this.marker.visible = false;
    }
  }

  /** Só a marca, sem caminho até ela: a mira do tiro. */
  marcar(ponto: Vec2, local: (q: Vec2, em: { x: number; z: number }) => { x: number; z: number }, alturaEm: (l: { x: number; z: number }) => number): void {
    this.dots.count = 0;
    mostrarSeTem(this.dots);
    const l = local(ponto, this.naCena);
    this.porMarca(l, numero(alturaEm(l), 0));
  }

  private porMarca(l: { x: number; z: number }, altura: number): void {
    this.marker.position.set(l.x, 0.1 + altura, l.z);
    this.marker.visible = true;
  }

  rotateMarker(t: number): void {
    this.marker.rotation.y = t * 1.4;
  }
}
