import * as THREE from 'three';
import {
  BOCA_LADO, COMPRIMENTO_BICHO, GLSL_BICHO_ANIMA, GLSL_ESQUILO, TOM_BICHO, desenharEsquilo, disco, facesDoIcosaedro, geometriaDaMalha, moverEsquilo,
  novaMalhaBicho, triBicho, type CorpoEsquilo,
} from './bichos_forma';
import { comAtributoBrilho, instancias } from './malhas_cena';
import { virarPara } from './sim/angulos';
import { CASCA_M, meiaLarguraNaCasca, pontoNaCasca, type Ser } from './sim/cenario_vivo';
import type { ChaoLembrado, LeituraDoChao } from './sim/chao_lembrado';
import { smoothstep } from './sim/rng';
import { subirAte } from './subir_atributo';
import { debate, sobeNoTombo, virarNoTombo } from './tombo_view';

/**
 * AS FORMAS do cenário vivo: uma malha de instâncias com três desenhos (R18e): o icosaedro (de perto, o corpo da libélula e da
 * borboleta), o **esquilo** (`bichos_forma.desenharEsquilo`: corpo, cabeça com orelhas e focinho, cauda grande em S e quatro patas,
 * animadas no vértice) e o **buraco** na casca (um disco escuro). Cada instância mostra só o desenho dela: nenhuma chamada a mais.
 * O esquilo fica em forma a qualquer distância, no tamanho de leitura (`PISO_ESQUILO`, R18d: o mesmo de perto e de longe).
 *
 * Tudo do esquilo desenhado mora aqui: em que trecho do percurso ele está (`orientacaoDoEsquilo`), sobre que superfície, o corpo que
 * ele guarda entre quadros e o shader que lê a pose. A regra (para onde vai, quando se esconde) é de `sim/cenario_vivo`.
 */

const COR = { esquilo: 0x8a4e2a, buraco: 0x120c08 };

/** R18e: o desenho de cada instância das formas (`aPoseCena.x`). */
export const DESENHO_CENA = { ico: 0, esquilo: 1, buraco: 2 } as const;
/** R18e: as partes da malha (`aParte`): o icosaedro, o corpo do esquilo, o que se mexe nele (patas e cauda) e o buraco. */
const PARTE_CENA = { ico: 0, esquilo: 1, esquiloMove: 2, buraco: 3 } as const;
/**
 * R18e/R18d: o comprimento desenhado do esquilo (m, focinho à ponta da
 * cauda), o mesmo de perto e de longe. O real é ~0,4 m; o piso de leitura é o
 * de longe (antes, de longe, um ponto de 0,13 m que se perdia), no padrão do
 * pássaro (0,5 m).
 */
export const PISO_ESQUILO = 0.5;
/** O queixo do esquilo, visto dos pés (unidades da malha e rad), e a altura (m) no tronco abaixo da qual ele pode tocar o chão. */
const CABECA = { raio: 0.415, angulo: 0.268 } as const, PE_DO_TRONCO_M = 0.5;
/** A queda (m/s) do esquilo desenhado, no máximo. */
const QUEDA_MS = 6;
/** R18e: o raio do buraco na casca (m) e a fração da largura do tronco em que ele cabe. */
const BURACO = { raio: 0.075, cabe: 0.8 } as const;
/** R25: da beira do buraco (onde o corpo começa a dobrar) ao meio dele, e até onde o esquilo anda para caber inteiro (unidades da malha). */
const PASSA_BOCA = { meio: 0.17, entra: 0.92, sai: 0.36 } as const;

/**
 * R18e: a malha única das formas do cenário — o icosaedro (raio 1), o
 * esquilo (unidades da malha, `COMPRIMENTO_BICHO.esquilo`) e o buraco (disco
 * de raio 1 virado para +x, o miolo um pouco à frente para abraçar a casca).
 */
export function geometriaDoCenario(): THREE.BufferGeometry {
  const m = novaMalhaBicho();
  for (const [a, b, c] of facesDoIcosaedro()) triBicho(m, a, b, c, [0, 0, 0], PARTE_CENA.ico, TOM_BICHO.dorso);
  desenharEsquilo(m, PARTE_CENA.esquilo, PARTE_CENA.esquiloMove);
  disco(m, [0, 0, 0], [0, 1, 0], [0, 0, 1], 1, 8, PARTE_CENA.buraco, TOM_BICHO.escuro, -0.12);
  return geometriaDaMalha(m);
}

/**
 * R18e: o esquilo e o buraco no material das formas (por cima do brilho, no
 * mesmo programa). Por instância, `aPoseCena` (desenho, patas da frente,
 * patas de trás, cauda) e `aCorpo` (arqueia, estica, curva, boca):
 * `GLSL_ESQUILO`. O que passou da boca do buraco escurece.
 */
function comFormaDoEsquilo(mat: THREE.MeshLambertMaterial): void {
  const antes = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    antes.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aParte;
attribute float aTom;
attribute vec4 aOsso;
attribute vec3 aEstica;
attribute vec4 aPoseCena;
attribute vec4 aCorpo;
${GLSL_BICHO_ANIMA}
${GLSL_ESQUILO}
bool cenaMostra() {
  float d = aPoseCena.x;
  if (d < 0.5) return aParte < 0.5;
  if (d < 1.5) return aParte > 0.5 && aParte < 2.5;
  return aParte > 2.5;
}`)
      .replace('#include <color_vertex>', `#include <color_vertex>
bool cenaEsquilo = aPoseCena.x > 0.5 && aPoseCena.x < 1.5;
vec3 cenaP = cenaEsquilo ? esquiloPonto(position, aEstica, aOsso, aPoseCena, aCorpo) : position;
float cenaToca = cenaEsquilo ? esquiloNaToca(cenaP, aCorpo.w) : 0.0;
#ifdef USE_INSTANCING_COLOR
  vec3 cenaCor = instanceColor.rgb;
  if (aTom > 0.5 && aTom < 1.5) cenaCor = mix(cenaCor, vec3(0.86, 0.74, 0.55), 0.7);
  else if (aTom > 1.5 && aTom < 2.5) cenaCor = mix(cenaCor, vec3(0.7, 0.42, 0.38), 0.55);
  else if (aTom > 3.5) cenaCor = vec3(0.025, 0.02, 0.018);
  vColor.rgb = cenaCor * (1.0 - 0.85 * min(1.0, cenaToca / 0.15));
#endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
if (cenaEsquilo) {
  objectNormal = esquiloNormal(objectNormal, aOsso, aPoseCena, aCorpo, cenaToca);
  cenaP = esquiloEntra(cenaP, aCorpo.w);
}
if (!cenaMostra()) cenaP = vec3(0.0);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
transformed = cenaP;`);
  };
  mat.customProgramCacheKey = () => 'cenario-formas-r34';
}

/**
 * R18e: para onde o esquilo aponta. `rumo` (rad, no chão) e `incl` (rad, o
 * focinho para cima +, para baixo −). No tronco subindo, de frente para a
 * casca e de cabeça para cima (R25: e entra no buraco de cabeça); **saindo do buraco e
 * descendo, de costas para o tronco e de cabeça para baixo**; no chão, de nível.
 * Sem a árvore, cai de nível, de costas para onde ela estava.
 */
export function orientacaoDoEsquilo(s: Ser, t: number): { rumo: number; incl: number; noTronco: boolean; desce: boolean } {
  const noTronco = s.estado === 'no_tronco' || (s.sobe > 0 && s.estado !== 'sem_arvore');
  if (noTronco) {
    const desce = s.saindo || s.recua || (s.estado === 'livre' && s.sobe > 0);
    return desce ? { rumo: s.ang, incl: -Math.PI / 2, noTronco, desce } : { rumo: s.ang + Math.PI, incl: Math.PI / 2, noTronco, desce };
  }
  let rumo: number;
  if (s.estado === 'fugindo') rumo = Math.atan2(s.trZ - s.z, s.trX - s.x);
  else if (s.alvo) rumo = Math.atan2(s.alvo.z - s.z, s.alvo.x - s.x);
  else if (s.estado === 'sem_arvore') rumo = s.ang;
  else rumo = s.fase * 6.28 + 0.4 * Math.sin(t * 0.3);
  return { rumo, incl: 0, noTronco, desce: false };
}

export interface FormasDaCena {
  readonly malha: THREE.InstancedMesh;
  /** O começo do quadro: nenhuma forma posta, e esquece o corpo de quem saiu da cena. */
  abrir(vivos: ReadonlyMap<string, Ser>): void;
  /** O corpo de um voador: o icosaedro com eixos `ex`, `ey` e `ez`. Com o lote cheio, nada. */
  corpo(x: number, y: number, z: number, rumo: number, ex: number, ey: number, ez: number, cor: THREE.Color, brilho?: number): void;
  /** R18e: o esquilo em forma (a qualquer distância) e o buraco na casca dele, quando está à vista. */
  esquilo(s: Ser, t: number, dt: number, m: LeituraDoChao): void;
  /** O fim do quadro: manda para a GPU o que foi posto e devolve quantas formas. */
  fechar(): number;
}

/** `maxFormas`: o teto de instâncias; as vagas saem por ordem de chegada. */
export function criarFormasDaCena(maxFormas: number, chao: Pick<ChaoLembrado, 'doSer'>): FormasDaCena {
  // R18e: uma malha só com o icosaedro, o esquilo e o buraco (`geometriaDoCenario`).
  const malha = instancias(geometriaDoCenario(), maxFormas, 'cenario-formas', THREE.DoubleSide);
  const brilho = comAtributoBrilho(malha, maxFormas);
  const poseCena = new THREE.InstancedBufferAttribute(new Float32Array(maxFormas * 4), 4);
  poseCena.setUsage(THREE.DynamicDrawUsage);
  malha.geometry.setAttribute('aPoseCena', poseCena);
  // R34: a espinha, a cauda e a boca do buraco (só o esquilo usa).
  const corpoCena = new THREE.InstancedBufferAttribute(new Float32Array(maxFormas * 4), 4);
  corpoCena.setUsage(THREE.DynamicDrawUsage);
  malha.geometry.setAttribute('aCorpo', corpoCena);
  comFormaDoEsquilo(malha.material as THREE.MeshLambertMaterial);
  const o = new THREE.Object3D();
  o.rotation.order = 'YXZ';
  const c = new THREE.Color();
  /** Quantas formas o quadro já pôs. */
  let nf = 0;
  /** R34: o corpo de cada esquilo à vista (some quando ele entra no buraco). */
  const esquilos = new Map<string, CorpoEsquilo & { x: number; y: number; z: number; h: number; v: number }>();
  const esquilo = (s: Ser, t: number, dt: number, m: LeituraDoChao): void => {
    const or = orientacaoDoEsquilo(s, t);
    // A altura do chão no pé do tronco (não ao lado, onde o chão pode ser outro).
    const yChao = or.noTronco ? chao.doSer(s.id, s.trX, s.trZ, m, 0.3) : chao.doSer(s.id, s.x, s.z, m, 0.3);
    if (s.buraco > 0.01 && nf < maxFormas) {
      // O círculo escuro na casca, do lado em que ele sobe, logo abaixo do 1º galho; aparece e some crescendo/encolhendo.
      const b = pontoNaCasca(s, s.trG, 0.012);
      const k = smoothstep(0, 1, s.buraco);
      o.position.set(b.x, yChao + s.trG, b.z);
      o.rotation.set(0, -s.ang, 0);
      o.scale.setScalar(Math.min(BURACO.raio, BURACO.cabe * meiaLarguraNaCasca(s, s.trG)) * k);
      o.updateMatrix();
      malha.setMatrixAt(nf, o.matrix);
      malha.setColorAt(nf, c.setHex(COR.buraco));
      brilho.setX(nf, 0);
      poseCena.setXYZW(nf, DESENHO_CENA.buraco, 0, 0, 0);
      nf++;
    }
    if (s.toca >= 0.999) {
      esquilos.delete(s.id);
      return;
    }
    if (nf >= maxFormas) return;
    const k = PISO_ESQUILO / COMPRIMENTO_BICHO.esquilo;
    let e = esquilos.get(s.id);
    if (!e) {
      e = { fase: s.fase * 6.28, corre: 0, estica: 0, senta: 0, rumo: or.rumo, incl: or.incl, x: s.x, y: yChao + s.sobe, z: s.z, h: s.sobe, v: 0 };
      esquilos.set(s.id, e);
    }
    e.rumo = virarPara(e.rumo, or.rumo, dt, 0.09);
    e.incl += (or.incl - e.incl) * (1 - Math.exp(-dt / 0.08));
    // No pé do tronco ele se endireita: a cabeça chega ao chão e segue rente a ele, sem entrar.
    let minimo = -Math.PI;
    if (or.desce && s.sobe < PE_DO_TRONCO_M) {
      const R = CABECA.raio * k, ao = s.trR + R, sob = m.altura(s.trX + Math.cos(s.ang) * ao, s.trZ + Math.sin(s.ang) * ao);
      minimo = -Math.asin(Math.max(-1, Math.min(1, (s.sobe + yChao - Math.max(sob, yChao)) / R))) - CABECA.angulo;
      e.incl = Math.max(e.incl, minimo);
    }
    // R25: entrando, segue a subida pela casca e o buraco engole a cabeça, o corpo e a cauda; saindo, o contrário.
    const h = s.toca > 0 ? s.sobe + s.toca * (s.trG - s.sobe + k * (or.desce ? PASSA_BOCA.sai : PASSA_BOCA.entra)) : s.sobe;
    const naBoca = or.noTronco && s.buraco > 0.01 ? (s.trG - h) / k - PASSA_BOCA.meio : NaN;
    const boca = Number.isNaN(naBoca) ? 0 : or.desce ? -naBoca - BOCA_LADO : naBoca + BOCA_LADO;
    const v = dt > 0 ? Math.min(4, Math.hypot(s.x - e.x, s.z - e.z, h - e.h) / dt) : 0;
    e.v += (v - e.v) * (1 - Math.exp(-dt / 0.05));
    e.x = s.x;
    e.z = s.z;
    e.h = h;
    // Quieto no lugar dele, de tempos em tempos se senta e olha em volta.
    const sentado = s.estado === 'livre' && !or.noTronco && !s.alvo && Math.sin(t * 0.55 + s.fase * 20) > -0.1;
    const p = moverEsquilo(e, dt, t, s.fase, e.v, sentado);
    // Os pés na casca (o corpo da sim fica a `CASCA_M` dela); no chão, onde a sim o pôs.
    const naArvore = Math.min(1, Math.abs(e.incl) / (Math.PI / 2));
    let { x, z } = s;
    if (or.noTronco) ({ x, z } = pontoNaCasca(s, Math.min(h, s.trG), CASCA_M + (0.012 - CASCA_M) * naArvore));
    // (fora do tronco, o chão que a cratera baixou de uma vez: ele cai até o de agora)
    e.y = or.noTronco ? yChao + h : Math.max(yChao + h, e.y - QUEDA_MS * dt);
    o.position.set(x, s.golpe ? yChao + sobeNoTombo(s.golpe) : e.y, z);
    o.rotation.set(0, -e.rumo, Math.max(minimo, e.incl + p.incl * (1 - 0.6 * naArvore)));
    o.scale.setScalar(k);
    // (no tronco o salto é curto: ele não larga a casca)
    o.translateY(p.pula * k * (1 - 0.7 * naArvore));
    virarNoTombo(o, s.golpe, t, e.rumo, PISO_ESQUILO);
    if (debate(s.golpe)) p.frente = -(p.tras = 0.8 * Math.sin(t * 24));
    o.updateMatrix();
    malha.setMatrixAt(nf, o.matrix);
    malha.setColorAt(nf, c.setHex(COR.esquilo));
    brilho.setX(nf, 0);
    poseCena.setXYZW(nf, DESENHO_CENA.esquilo, p.frente, p.tras, p.cauda);
    corpoCena.setXYZW(nf, p.arqueia, p.estica, p.curva, boca);
    nf++;
  };

  return {
    malha,
    abrir(vivos) {
      if (esquilos.size > 32) for (const id of esquilos.keys()) if (!vivos.has(id)) esquilos.delete(id);
      nf = 0;
    },
    corpo(x, y, z, rumo, ex, ey, ez, cor, luz = 0) {
      if (nf >= maxFormas) return;
      o.position.set(x, y, z);
      o.rotation.set(0, -rumo, 0);
      o.scale.set(ex, ey, ez);
      o.updateMatrix();
      malha.setMatrixAt(nf, o.matrix);
      malha.setColorAt(nf, cor);
      brilho.setX(nf, luz);
      poseCena.setXYZW(nf, DESENHO_CENA.ico, 0, 0, 0);
      nf++;
    },
    esquilo,
    fechar() {
      malha.count = nf;
      malha.visible = nf > 0;
      subirAte(malha.instanceMatrix, nf);
      subirAte(malha.instanceColor, nf);
      subirAte(brilho, nf);
      subirAte(poseCena, nf);
      subirAte(corpoCena, nf);
      return nf;
    },
  };
}
