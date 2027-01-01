/**
 * O ENQUADRE DO MENU: o corpo inteiro no meio da tela, em qualquer giro, cada animal num tamanho parecido e sem passar para trás dos
 * botões. Aqui, só as contas; quem move a câmera é `sistemas/camera.ts`.
 */
import * as THREE from 'three';

/** O corpo como a câmera o vê: o meio, contado da raiz dele, nos eixos dela (direita, cima, para ela), quanto ocupa de lado e de alto (u no plano dele) e quanto da caixa (0 a 1) é corpo. */
export interface CaixaNaTela { readonly meio: readonly [number, number, number]; readonly largura: number; readonly altura: number; readonly cheia: number }
/** A parte livre da tela: as beiras (0 a 1, da esquerda e de cima). */
export interface Vaga { readonly esquerda: number; readonly direita: number; readonly cima: number; readonly baixo: number }
/** O que o menu pede da câmera: a vaga de agora e quanto (rad) ela olha mais de cima em cada giro. */
export interface QuadroDoMenu { vaga(): Vaga; inclina(giro: number): number }
/** De onde se olha: o giro, a inclinação (rad) e a distância (infinita na ortográfica). */
export interface Olhar { readonly yaw: number; readonly pitch: number; readonly olho: number }
/** A tela: quantas unidades mostra de cima a baixo, o aspecto e a parte livre. */
export interface TelaDoMenu { readonly alto: number; readonly aspect: number; readonly vaga: Vaga }

/** O tamanho do corpo (a raiz da área que ele cobre), em partes do lado curto da tela. */
const TAMANHO = 0.25;
/** Em quantas casas, de lado e de alto, a caixa se divide para contar a área dele. */
const CASAS = 14;
/** Quanto da vaga ele pode tomar. */
const DA_VAGA = 0.9;
/** Vértices que se leem de cada peça: o corpo tem milhares, e o contorno sai igual. */
const LIDOS = 1500;
/** Em quantos giros se mede a volta inteira. */
const GIROS = 12;

/** Os pontos do corpo na pose de agora, com a pele dobrada pelos ossos, contados da raiz dele (x, y e z em fila, na cena). */
export function pontosDoCorpo(raiz: THREE.Object3D): Float32Array {
  const pontos: number[] = [], v = new THREE.Vector3();
  raiz.updateWorldMatrix(true, false);
  // Só esta refaz também a matriz com que a pele é dobrada (`bindMatrixInverse`).
  raiz.updateMatrixWorld(true);
  raiz.traverseVisible((o) => {
    const malha = o as THREE.Mesh;
    if (!malha.isMesh) return;
    const n = malha.geometry.getAttribute('position')?.count ?? 0, passo = Math.max(1, Math.floor(n / LIDOS));
    for (let i = 0; i < n; i += passo) {
      malha.getVertexPosition(i, v).applyMatrix4(malha.matrixWorld).sub(raiz.position);
      pontos.push(v.x, v.y, v.z);
    }
  });
  return Float32Array.from(pontos);
}

/** Os eixos da câmera (direita, cima, para ela) na cena. */
export function eixosDoOlhar({ yaw, pitch }: Olhar): readonly (readonly [number, number, number])[] {
  const s = Math.sin(yaw), c = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  return [[c, 0, -s], [s * sp, cp, c * sp], [s * cp, -sp, c * cp]];
}

/** Como o corpo aparece de quem o olha assim. `conta`: também quanto da caixa é corpo (sem ela, 1). */
export function caixaNaTela(p: Float32Array, olhar: Olhar, conta = false): CaixaNaTela {
  if (!p.length) return { meio: [0, 0, 0], largura: 1, altura: 1, cheia: 1 };
  const [d, c, t] = eixosDoOlhar(olhar), { olho } = olhar;
  const no = (i: number, e: readonly [number, number, number]): number => p[i] * e[0] + p[i + 1] * e[1] + p[i + 2] * e[2];
  const faixa = (de: (i: number) => number): [meio: number, lado: number] => {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < p.length; i += 3) {
      const v = de(i);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return [(min + max) / 2, max - min];
  };
  const [tm] = faixa((i) => no(i, t)), [dm] = faixa((i) => no(i, d)), [cm] = faixa((i) => no(i, c));
  // O que está mais perto da câmera aparece maior: o meio da tela não é o meio do corpo comprido.
  const visto = (i: number, e: readonly [number, number, number], m: number): number => (no(i, e) - m) / (1 - (no(i, t) - tm) / olho);
  const [dv, largura] = faixa((i) => visto(i, d, dm)), [cv, altura] = faixa((i) => visto(i, c, cm));
  let cheia = 1;
  if (conta) {
    const casa = (v: number, lado: number): number => Math.min(CASAS - 1, Math.max(0, Math.floor((v / (lado || 1) + 0.5) * CASAS))), casas = new Set<number>();
    for (let i = 0; i < p.length; i += 3) casas.add(casa(visto(i, d, dm) - dv, largura) * CASAS + casa(visto(i, c, cm) - cv, altura));
    cheia = casas.size / CASAS ** 2;
  }
  return { meio: [dm + dv, cm + cv, tm], largura, altura, cheia };
}

/** A parte da tela (1: toda; acima disso, a vista abre mais) em que o corpo fica do tamanho certo e cabe na vaga em qualquer giro: girar não muda o tamanho dele. */
export function parteDaVolta(p: Float32Array, olharDo: (yaw: number) => Olhar, { alto, aspect, vaga: v }: TelaDoMenu): number {
  const largo = alto * aspect;
  let area = 0, largura = 0, altura = 0;
  for (let k = 0; k < GIROS; k++) {
    const c = caixaNaTela(p, olharDo((k * 2 * Math.PI) / GIROS), true);
    area += Math.sqrt(c.largura * c.altura * c.cheia) / GIROS;
    largura = Math.max(largura, c.largura);
    altura = Math.max(altura, c.altura);
  }
  return Math.max(
    area / (TAMANHO * Math.min(largo, alto)),
    largura / (Math.max(0.1, v.direita - v.esquerda) * DA_VAGA * largo), altura / (Math.max(0.1, v.baixo - v.cima) * DA_VAGA * alto),
  );
}

/** Para onde a câmera olha, a partir do meio do corpo (u de lado e de alto): ele fica no centro da tela, ou o mais perto dele que a vaga deixa. */
export function desvioNaTela(c: CaixaNaTela, parte: number, { alto, aspect, vaga: v }: TelaDoMenu): readonly [lado: number, alto: number] {
  const h = alto * parte, w = h * aspect;
  /** O centro dele na tela (0 a 1), entre as beiras. */
  const fica = (tamanho: number, de: number, ate: number): number => {
    const meio = tamanho / DA_VAGA / 2;
    return ate - de < 2 * meio ? (de + ate) / 2 : Math.min(ate - meio, Math.max(de + meio, 0.5));
  };
  return [(0.5 - fica(c.largura / w, v.esquerda, v.direita)) * w, (fica(c.altura / h, v.cima, v.baixo) - 0.5) * h];
}
