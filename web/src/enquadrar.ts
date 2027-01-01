/**
 * O ENQUADRE DO MENU: o corpo inteiro no meio da tela, cada animal num tamanho parecido, sem passar para trás dos botões. Aqui, só as
 * contas; quem move a câmera é `sistemas/camera.ts`.
 */
import * as THREE from 'three';

/** O corpo como a câmera o vê: o meio, contado da raiz dele (cena), quanto ocupa de lado e de alto (u no plano dele) e quanto da caixa (0 a 1) é corpo. */
export interface CaixaNaTela { readonly meio: THREE.Vector3; readonly largura: number; readonly altura: number; readonly cheia: number }
/** A parte livre da tela: as beiras (0 a 1, da esquerda e de cima). */
export interface Vaga { readonly esquerda: number; readonly direita: number; readonly cima: number; readonly baixo: number }
/** O que o menu pede da câmera: a vaga de agora e quanto (rad) ela olha mais de cima. */
export interface QuadroDoMenu { vaga(): Vaga; readonly inclina: number }
/** A parte da tela que se vê e, a partir do corpo, para onde a câmera olha (u de lado e de alto): ele fica no centro, ou o mais perto dele que a vaga deixa. */
export interface Enquadre { readonly parte: number; readonly lado: number; readonly alto: number }

/** O tamanho do corpo (a raiz da área que ele cobre), em partes do lado curto da tela. */
const TAMANHO = 0.25;
/** Em quantas casas, de lado e de alto, a caixa se divide para contar a área dele. */
const CASAS = 14;
/** Quanto da vaga ele pode tomar. */
const DA_VAGA = 0.9;
/** Vértices que se leem de cada peça: o corpo tem milhares, e o contorno sai igual. */
const LIDOS = 1500;

const _v = new THREE.Vector3(), _eixos = [0, 1, 2].map(() => new THREE.Vector3());

/** Mede o corpo na pose de agora, com a pele dobrada pelos ossos. */
export function caixaNaTela(raiz: THREE.Object3D, camera: THREE.Camera & { readonly olho: number }): CaixaNaTela {
  raiz.updateWorldMatrix(true, false);
  // Só esta refaz também a matriz com que a pele é dobrada (`bindMatrixInverse`).
  raiz.updateMatrixWorld(true);
  camera.updateMatrixWorld();
  camera.matrixWorld.extractBasis(_eixos[0], _eixos[1], _eixos[2]);
  const pontos: number[][] = [];
  raiz.traverseVisible((o) => {
    const malha = o as THREE.Mesh;
    if (!malha.isMesh) return;
    const n = malha.geometry.getAttribute('position')?.count ?? 0, passo = Math.max(1, Math.floor(n / LIDOS));
    for (let i = 0; i < n; i += passo) {
      malha.getVertexPosition(i, _v).applyMatrix4(malha.matrixWorld).sub(raiz.position);
      pontos.push(_eixos.map((e) => _v.dot(e)));
    }
  });
  const meio = new THREE.Vector3(), lados = [1, 1], em = [0, 0, 0];
  if (!pontos.length) return { meio, largura: 1, altura: 1, cheia: 1 };
  const faixa = (k: number, de: (p: number[]) => number): number => {
    let min = Infinity, max = -Infinity;
    for (const p of pontos) min = Math.min(min, de(p)), max = Math.max(max, de(p));
    em[k] += (min + max) / 2;
    return max - min;
  };
  faixa(2, (p) => p[2]);
  // O que está mais perto da câmera aparece maior: o meio da tela não é o meio do corpo comprido.
  for (const k of [0, 1]) {
    faixa(k, (p) => p[k]);
    const meioDele = em[k];
    lados[k] = faixa(k, (p) => (p[k] - meioDele) / (1 - (p[2] - em[2]) / camera.olho));
  }
  const casa = (v: number, lado: number): number => Math.min(CASAS - 1, Math.max(0, Math.floor((v / (lado || 1) + 0.5) * CASAS)));
  const casas = new Set(pontos.map((p) => casa(p[0] - em[0], lados[0]) * CASAS + casa(p[1] - em[1], lados[1])));
  _eixos.forEach((e, k) => meio.addScaledVector(e, em[k]));
  return { meio, largura: lados[0], altura: lados[1], cheia: casas.size / CASAS ** 2 };
}

/** O corpo do tamanho certo, inteiro na vaga. `alto`: as unidades que a tela toda mostra de cima a baixo; passando de 1, a `parte` abre mais que isso. */
export function enquadre(c: CaixaNaTela, alto: number, aspect: number, v: Vaga): Enquadre {
  const largo = alto * aspect;
  const parte = Math.max(
    Math.sqrt(c.largura * c.altura * c.cheia) / (TAMANHO * Math.min(largo, alto)),
    c.largura / (Math.max(0.1, v.direita - v.esquerda) * DA_VAGA * largo), c.altura / (Math.max(0.1, v.baixo - v.cima) * DA_VAGA * alto),
  );
  /** O centro dele na tela (0 a 1), entre as beiras. */
  const fica = (tamanho: number, de: number, ate: number): number => {
    const meio = tamanho / DA_VAGA / 2;
    return ate - de < 2 * meio ? (de + ate) / 2 : Math.min(ate - meio, Math.max(de + meio, 0.5));
  };
  return {
    parte, lado: (0.5 - fica(c.largura / (largo * parte), v.esquerda, v.direita)) * largo * parte,
    alto: (fica(c.altura / (alto * parte), v.cima, v.baixo) - 0.5) * alto * parte,
  };
}
