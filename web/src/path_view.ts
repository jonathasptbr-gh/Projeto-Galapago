import * as THREE from 'three';
import type { Vec2 } from './sim/vec';
import { mostrarSeTem } from './malhas_vazias';
import { OTIM } from './otim';
import { CORES_CAMINHO, ESTILO_CAMINHO, type CorCaminho } from './cor_caminho';

const STEP = 9; // px de sim entre pontinhos
const MAX_DOTS = 420;
const GOLD = CORES_CAMINHO[ESTILO_CAMINHO.cor];

/**
 * O pontilhado começa à frente do corpo (operador, 0.1.77): o `tracoT` é o
 * arco sob o CENTRO do lobo; o focinho fica meio corpo à frente e o primeiro
 * ponto, mais meio corpo além dele — um corpo inteiro a partir do centro.
 */
export const FOLGA_CORPO = 1;

/**
 * O arco (px da sim) onde o pontilhado começa: `tracoT` mais
 * `FOLGA_CORPO` × o comprimento atual do corpo (px; muda com as fases do E5).
 * Comprimento não finito ou negativo conta 0 (o começo de antes).
 */
export function inicioDoPontilhado(tracoT: number, comprimentoCorpoPx: number): number {
  const c = Number.isFinite(comprimentoCorpoPx) && comprimentoCorpoPx > 0 ? comprimentoCorpoPx : 0;
  return tracoT + FOLGA_CORPO * c;
}
/** B33: o contorno do pontilhado e do marcador (quase preto, um pouco quente). */
const CONTORNO = 0x1a1206;

function escuro(lado: THREE.Side = THREE.DoubleSide): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color: CONTORNO, transparent: true, opacity: 0.8, depthWrite: false, side: lado });
}

export function pontoEm(traco: Vec2[], s: number): Vec2 | null {
  if (!traco.length) return null;
  if (s <= 0) return { ...traco[0] };
  let acc = 0;
  for (let i = 0; i < traco.length - 1; i++) {
    const a = traco[i];
    const b = traco[i + 1];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + d >= s) {
      const t = d < 1e-6 ? 0 : (s - acc) / d;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    acc += d;
  }
  return { ...traco[traco.length - 1] };
}

export function comprimentoTraco(traco: Vec2[]): number {
  let total = 0;
  for (let i = 0; i < traco.length - 1; i++) total += Math.hypot(traco[i + 1].x - traco[i].x, traco[i + 1].y - traco[i].y);
  return total;
}

/**
 * Caminho pontilhado, apagando o trecho já andado, com marca no destino.
 *
 * O Y não é fixo: `update` recebe `alturaEm` (o `main` passa a neve do splat) e
 * soma esse acréscimo aos pontos e ao marcador. Sem isso o caminho fica ABAIXO
 * da casca de neve do chão (que levanta até 0,22) e some no branco.
 */
export class PathView {
  readonly dots: THREE.InstancedMesh;
  /** B33: o contorno escuro do pontilhado (as mesmas matrizes, disco maior). */
  readonly contorno: THREE.InstancedMesh;
  readonly marker: THREE.Group;
  private readonly dummy = new THREE.Object3D();
  /** Ponto reaproveitado da amostragem (o `local` só lê x/y). */
  private readonly ponto: Vec2 = { x: 0, y: 0 };
  private readonly last: THREE.Vector3 = new THREE.Vector3();
  /** Materiais dourados (pontos, anel, diamante) e os do contorno. */
  private readonly ouro: THREE.MeshBasicMaterial[] = [];
  private readonly escuros: THREE.Object3D[] = [];
  private readonly todos: THREE.Object3D[];
  /** Estado aplicado (por cima, contorno); `null` força a primeira aplicação. */
  private aplicado: string | null = null;
  /** A cor pintada nos materiais (`ESTILO_CAMINHO.cor`). */
  private corAplicada: CorCaminho | null = null;

  /**
   * `scene` é a cena do jogo; `cenaPorCima` (B33, `Pipeline.cenaPorCima`) é a
   * desenhada depois do passe final. Com `OTIM.caminhoPorCima` o caminho mora
   * nela, sem profundidade; desligada (ou sem ela), na cena do jogo, como antes.
   */
  constructor(
    private readonly scene: THREE.Scene,
    private readonly cenaPorCima: THREE.Scene | null = null
  ) {
    const geo = new THREE.CircleGeometry(0.055, 10);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: GOLD,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mat.userData.aditivo = true;
    this.ouro.push(mat);
    this.dots = new THREE.InstancedMesh(geo, mat, MAX_DOTS);
    this.dots.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dots.count = 0;
    mostrarSeTem(this.dots);
    // Sem rota fica fora da lista; compila no desenho de aquecimento do boot.
    this.dots.userData.aquecer = true;
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 3;
    this.dots.name = 'caminho-pontos';

    // Contorno: disco escuro um pouco maior, desenhado ANTES (renderOrder
    // menor) com as MESMAS matrizes — o atributo de instância é compartilhado.
    const geoC = new THREE.CircleGeometry(0.078, 12);
    geoC.rotateX(-Math.PI / 2);
    const matC = escuro();
    this.contorno = new THREE.InstancedMesh(geoC, matC, MAX_DOTS);
    this.contorno.instanceMatrix = this.dots.instanceMatrix;
    this.contorno.count = 0;
    this.contorno.visible = false;
    this.contorno.userData.aquecer = true;
    this.contorno.frustumCulled = false;
    this.contorno.renderOrder = 2.9;
    this.contorno.name = 'caminho-contorno';
    this.escuros.push(this.contorno);

    this.marker = new THREE.Group();
    this.marker.name = 'caminho-destino';
    const matAnel = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    matAnel.userData.aditivo = true;
    this.ouro.push(matAnel);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.23, 24), matAnel);
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 4;
    this.marker.add(ring);
    const anelEscuro = new THREE.Mesh(new THREE.RingGeometry(0.135, 0.255, 24), escuro());
    anelEscuro.rotation.x = -Math.PI / 2;
    anelEscuro.renderOrder = 3.9;
    this.marker.add(anelEscuro);
    this.escuros.push(anelEscuro);
    const matDiamante = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.9 });
    this.ouro.push(matDiamante);
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), matDiamante);
    diamond.position.y = 0.22;
    diamond.renderOrder = 4;
    this.marker.add(diamond);
    // O diamante por cima: o contorno é a casca escura de trás (lado de dentro).
    const cascaDiamante = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), escuro(THREE.BackSide));
    cascaDiamante.position.y = 0.22;
    cascaDiamante.renderOrder = 3.9;
    this.marker.add(cascaDiamante);
    this.escuros.push(cascaDiamante);
    this.marker.visible = false;
    this.marker.renderOrder = 4;
    this.todos = [this.contorno, this.dots, this.marker];
    this.aplicarModo();
  }

  /**
   * B33: aplica `OTIM.caminhoPorCima` e `OTIM.caminhoContorno` (botões em
   * TESTES DA VERSÃO). Por cima: sem teste de profundidade, mistura normal (o
   * aditivo some na neve e na grama clara) e na cena do passe final.
   */
  aplicarModo(): void {
    // A cor (botão COR DO CAMINHO): só o uniform da cor, sem recompilar.
    if (ESTILO_CAMINHO.cor !== this.corAplicada) {
      this.corAplicada = ESTILO_CAMINHO.cor;
      for (const m of this.ouro) m.color.setHex(CORES_CAMINHO[ESTILO_CAMINHO.cor]);
    }
    const porCima = OTIM.caminhoPorCima && this.cenaPorCima !== null;
    const comContorno = OTIM.caminhoContorno;
    const chave = `${porCima}:${comContorno}`;
    if (chave === this.aplicado) return;
    this.aplicado = chave;
    const destino = porCima ? this.cenaPorCima! : this.scene;
    for (const o of this.todos) if (o.parent !== destino) destino.add(o);
    for (const m of this.ouro) {
      m.depthTest = !porCima;
      // pontos e anel eram aditivos (o diamante, normal): por cima, normais
      if (m.userData.aditivo === true) m.blending = porCima ? THREE.NormalBlending : THREE.AdditiveBlending;
      m.needsUpdate = true;
    }
    for (const o of this.escuros) {
      o.visible = comContorno;
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.depthTest = !porCima;
    }
    if (comContorno) mostrarSeTem(this.contorno);
  }

  /**
   * `local` converte o ponto da sim em mundo; `alturaEm` (opcional) devolve o
   * acréscimo de Y naquele ponto de mundo — o chão sobe com a neve, o caminho
   * sobe junto. `comprimentoCorpoPx`: o corpo do lobo (px da sim) — o
   * pontilhado começa em `inicioDoPontilhado` e não atravessa o corpo.
   */
  update(
    traco: Vec2[],
    tracoT: number,
    local: (q: Vec2) => { x: number; z: number },
    alturaEm?: (l: { x: number; z: number }) => number,
    comprimentoCorpoPx = 0
  ): void {
    const emAltura = (l: { x: number; z: number }): number => {
      const h = alturaEm?.(l);
      return typeof h === 'number' && Number.isFinite(h) ? h : 0;
    };
    this.aplicarModo();
    const total = comprimentoTraco(traco);
    if (!traco.length || total < 1) {
      this.dots.count = 0;
      mostrarSeTem(this.dots);
      this.contorno.count = 0;
      this.contorno.visible = false;
      this.marker.visible = false;
      return;
    }
    let n = 0;
    // Amostra SEMPRE a partir do início do traço, em passos fixos. O trecho
    // andado é escondido, mas os pontos restantes NÃO mudam de lugar: se a
    // amostragem começasse em `tracoT`, todos deslizariam como uma cobra.
    // Percorre o traço UMA vez, com o segmento avançando junto com `s` (antes
    // cada ponto refazia a soma desde o começo: pontos × segmentos por quadro).
    // Mesma conta do `pontoEm` acima (mesmo acúmulo, mesma ordem): o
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
          const d = Math.hypot(b.x - a.x, b.y - a.y);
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
      const l = local(q);
      this.dummy.position.set(l.x, 0.09 + emAltura(l), l.z);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(n++, this.dummy.matrix);
    }
    // último ponto sempre aparece, mesmo se o passo não cair nele
    const fim = pontoEm(traco, total);
    // A altura do fim serve ao último pontinho e ao marcador: uma conta só.
    let hFim = Number.NaN;
    // Perto do fim, o último ponto também respeita a folga (não cai no corpo);
    // o marcador do destino segue aparecendo.
    if (fim && n < MAX_DOTS && total >= inicio - 0.001) {
      const l = local(fim);
      hFim = emAltura(l);
      this.dummy.position.set(l.x, 0.09 + hFim, l.z);
      this.dummy.updateMatrix();
      this.dots.setMatrixAt(n++, this.dummy.matrix);
    }
    // CAMINHO: SÓ DESTINO (opção do jogador): sem pontilhado, nem durante o
    // traço nem depois; o marcador do destino (abaixo) segue.
    if (ESTILO_CAMINHO.soDestino) n = 0;
    this.dots.count = n;
    mostrarSeTem(this.dots);
    this.contorno.count = n;
    if (OTIM.caminhoContorno && n > 0) mostrarSeTem(this.contorno);
    else this.contorno.visible = false;
    this.dots.instanceMatrix.needsUpdate = true;

    if (fim) {
      const l = local(fim);
      this.last.set(l.x, 0, l.z);
      this.marker.position.copy(this.last);
      // `emAltura` nunca dá NaN (o não finito vira 0): NaN aqui é "não calculada".
      this.marker.position.y = 0.1 + (Number.isNaN(hFim) ? emAltura(l) : hFim);
      this.marker.visible = true;
    } else {
      this.marker.visible = false;
    }
  }

  rotateMarker(t: number): void {
    this.marker.rotation.y = t * 1.4;
  }
}
