/**
 * A ROCHA DA MONTANHA no shader (MA1, MA4, MA4c): a cor do paredão, por posição
 * de mundo e normal, numa função só. O chão (`terreno_relevo_view`) e as rochas
 * grandes (rochedo, formações) a usam com os mesmos números:
 * estrato, fenda e placa passam de um ao outro sem costura.
 */
import * as THREE from 'three';
import { FACE_LISA } from './arte_plana';
import { encadearRemendo, remendar } from './remendo';
import { ALFA_DO_KIT } from './sim/mapa/kit_rocha';
import { TOM_MEDIO } from './sim/pedra_peca';
import { GRANITO_GLSL, type DivisaDasRochas } from './sim/mapa/rochas_montanha';

/** O cosseno de um ângulo em graus, no formato do GLSL. */
export const cosGraus = (g: number): string => Math.cos((g * Math.PI) / 180).toFixed(4);

/** As duas cores da laje e a do granito. */
export const COR_LAJE = '#a19f98';
export const COR_LAJE_ESCURA = '#57565a';
const COR_GRANITO = '#bcb4ab';

/** MA4: a divisa das duas rochas: (x, z, nx, nz) e a fase (`rochas_montanha`), e o granito. Um só para todo material. */
export const UNIFORMS_ROCHAS = { uDivisa: { value: new THREE.Vector4(0, 0, 1, 0) }, uDivisaFase: { value: 0 }, uGranito: { value: new THREE.Color(COR_GRANITO) } };

/** Sem a montanha não há divisa: a serra é toda da rocha em camadas. */
export function pintarSoCamadas(): void {
  UNIFORMS_ROCHAS.uDivisa.value.set(1e5, 0, 1, 0);
}

/** Põe no shader a divisa das rochas da montanha. */
export function pintarRochas(d: DivisaDasRochas): void {
  UNIFORMS_ROCHAS.uDivisa.value.set(d.x, d.z, d.nx, d.nz);
  UNIFORMS_ROCHAS.uDivisaFase.value = d.fase;
}

/**
 * `rochaDaMontanha`: projetada DE LADO (triplanar), que de cima a textura
 * esticaria; na face deitada da rocha solta (`topo`), de cima. Estratos de ~1 u
 * que seguem a curva de nível, cada um com o seu tom, sulco escuro embaixo e
 * quina clara em cima, cortados por fendas a prumo. Do lado do granito, sem
 * estratos: claro, manchado, com placas compridas entre fendas a prumo.
 * `rb1` é o ruído largo do chão no ponto. `tomDoAltoDaMontanha`: com a
 * altura, tudo fica mais claro e frio.
 */
/** A do Artístico: os mesmos estratos e o mesmo granito, cada um de uma cor, sem grão, fenda nem leitura de textura. */
const ROCHA_PLANA = (solta: boolean, laje: boolean): string => `vec3 rochaDaMontanha(sampler2D tex, highp vec3 p, vec3 n, float topo, float rb1, vec3 escura, vec3 clara, out float granito) {
  float mtParede = 1.0 - smoothstep(${cosGraus(62)}, ${cosGraus(44)}, n.y);
  highp float mtY = (p.y + (rb1 - 0.5) * 1.6) / 1.15;
  float mtK = floor(mtY), mtTom = fract(sin(mtK * 12.9898) * 43758.5453);
${laje ? '  mtTom = mix(mtTom, 0.5, topo);\n' : ''}  float mtSulco = (1.0 - smoothstep(0.14, 0.18, mtY - mtK)) * (0.35 + 0.65 * fract(mtTom * 7.31)) * (1.0 - topo) * 0.7;
  vec3 mtEst = mix(escura, clara, clamp(0.32 + 0.5 * mtTom, 0.0, 1.0));
  mtEst = mix(mtEst, mtEst * vec3(1.1, 0.98, 0.84), fract(mtTom * 3.7)) * (1.0 - 0.5 * mtSulco) * mix(1.0, 1.12, mtParede);
  granito = granitoEm(p.xz + (rb1 - 0.5) * 12.0, uDivisa, uDivisaFase);${solta ? '\n  if (vRochaAgua.z > 1.5) granito = 1.0 - step(2.5, vRochaAgua.z);' : ''}
  return mix(mtEst, uGranito * 0.86 * mix(1.0, 1.08, mtParede), granito);
}`;

const glslDaRocha = (solta: boolean, laje = false): string => `uniform highp vec4 uDivisa;
uniform highp float uDivisaFase;
uniform vec3 uGranito;
${GRANITO_GLSL}
#ifdef ARTE_PLANA
${ROCHA_PLANA(solta, laje)}
#else
vec3 rochaDaMontanha(sampler2D tex, highp vec3 p, vec3 n, float topo, float rb1, vec3 escura, vec3 clara, out float granito) {
  vec2 mtP = n.xz * n.xz;
  mtP /= max(mtP.x + mtP.y, 1e-4);
  highp vec2 mtA = vec2(p.z, p.y), mtB = vec2(p.x, p.y);
  // Grão largo, grão fino e fendas (esticadas na altura), pelos dois lados.
  float mtG1 = mtP.x * texture2D(tex, mtA * 0.21).r + mtP.y * texture2D(tex, mtB * 0.21 + vec2(0.37, 0.11)).r;
  float mtG2 = mtP.x * texture2D(tex, mtA * 1.1).r + mtP.y * texture2D(tex, mtB * 1.1 + vec2(0.13, 0.59)).r;
  float mtG3 = mtP.x * texture2D(tex, mtA * vec2(0.33, 0.05)).r + mtP.y * texture2D(tex, mtB * vec2(0.33, 0.05) + vec2(0.71, 0.23)).r;
${solta ? `  mtG1 = mix(mtG1, texture2D(tex, p.xz * 0.21 + vec2(0.19, 0.43)).r, topo);
  mtG2 = mix(mtG2, texture2D(tex, p.xz * 1.1 + vec2(0.57, 0.31)).r, topo);` : ''}
  float mtParede = 1.0 - smoothstep(${cosGraus(62)}, ${cosGraus(44)}, n.y);
  highp float mtY = (p.y + (rb1 - 0.5) * 1.6 + (mtG1 - 0.5) * 0.35) / 1.15;
  float mtK = floor(mtY), mtF = mtY - mtK;
  float mtTom = fract(sin(mtK * 12.9898) * 43758.5453);
${laje ? '  // O topo da laje é uma camada só: sem faixa de tom.\n  mtTom = mix(mtTom, 0.5, topo);' : ''}
  // O sulco sob cada estrato e a quina clara em cima dele; alguns estratos quase não os têm.
  float mtForte = 0.35 + 0.65 * fract(mtTom * 7.31);
  float mtSulco = (1.0 - smoothstep(0.0, 0.26, mtF)) * mtForte * (1.0 - topo);
  float mtQuina = smoothstep(0.72, 0.95, mtF) * mtForte * (1.0 - topo);
  float mtFenda = (1.0 - smoothstep(0.0, 0.045, abs(mtG3 - 0.5 + (mtTom - 0.5) * 0.12))) * (0.35 + 0.65 * mtParede) * (1.0 - topo);
  vec3 mtEst = mix(escura, clara, clamp(0.32 + 0.5 * mtTom + 0.75 * (mtG2 - 0.5) + 0.5 * (mtG1 - 0.5), 0.0, 1.0));
  mtEst = mix(mtEst, mtEst * vec3(1.1, 0.98, 0.84), fract(mtTom * 3.7));
  mtEst *= (1.0 - 0.5 * mtSulco) * (1.0 + 0.22 * mtQuina) * (1.0 - 0.45 * mtFenda) * mix(1.0, 1.12, mtParede);
  granito = granitoEm(p.xz + (rb1 - 0.5) * 12.0, uDivisa, uDivisaFase);${solta ? '\n  if (vRochaAgua.z > 1.5) granito = 1.0 - step(2.5, vRochaAgua.z);' : ''}
  // Granito: cada placa entre duas fendas tem o seu tom; duas famílias de fendas, a comprida e a que a corta.
  float mtG4 = mtP.x * texture2D(tex, mtA * vec2(0.12, 0.025) + vec2(0.31, 0.47)).r + mtP.y * texture2D(tex, mtB * vec2(0.12, 0.025) + vec2(0.83, 0.67)).r;
${laje ? '  // Vista de cima: a leitura de lado esticaria o tom em listras de tábua.\n  mtG4 = mix(mtG4, texture2D(tex, p.xz * 0.045 + vec2(0.31, 0.47)).r, topo);' : ''}
  float mtPlaca = (mtG4 - 0.5) * 14.0 + (mtG1 - 0.5) * 1.2, mtPl = floor(mtPlaca), mtPf = mtPlaca - mtPl;
  float mtRacha = (1.0 - smoothstep(0.0, 0.16, min(mtPf, 1.0 - mtPf))) * (1.0 - topo);
  vec3 mtGra = mix(uGranito * 0.72, uGranito, clamp(0.5 + 0.8 * (fract(sin(mtPl * 12.9898) * 43758.5453) - 0.5) + 0.9 * (mtG1 - 0.5) + 0.5 * (mtG2 - 0.5), 0.0, 1.0));
  mtGra *= (1.0 - 0.55 * mtRacha) * (1.0 - 0.35 * mtFenda * (1.0 - mtSulco)) * mix(1.0, 1.08, mtParede);
  return mix(mtEst, mtGra, granito);
}
#endif
vec3 tomDoAltoDaMontanha(vec3 mtC, float quanto) {
  return mix(mtC, dot(mtC, vec3(0.3, 0.59, 0.11)) * vec3(0.95, 1.0, 1.09), 0.45 * quanto) * (1.0 + 0.16 * quanto);
}
`;
/** A do chão (sem as leituras de cima, que ele não usa) e a da rocha solta. */
export const ROCHA_MONTANHA_GLSL = glslDaRocha(false);

/**
 * A rocha dos blocos da montanha (`sim/mapa/kit_rocha`): cor quente
 * quase lisa, com veios finos e claros no sentido de cada face, que ondulam e
 * se afastam. O capim do topo entra pelo alfa do vértice, de borda recortada.
 */
const ROCHA_DO_KIT = `
#ifdef ARTE_PLANA
// Uma cor por face, e o capim do topo de borda cortada.
vec3 rochaDoKit(sampler2D tex, highp vec3 p, vec3 n, float alfa) {
  float ktFace = fract(sin(dot(floor(n * 6.0 + 0.5), vec3(12.9, 78.2, 37.7))) * 4375.5);
  vec3 ktCor = vec3(KIT_COR) * (0.9 + 0.12 * ktFace) * mix(vec3(1.55, 1.46, 1.36), vec3(1.0), step(0.75, n.y));
  return mix(ktCor, vec3(0.1, 0.165, 0.035), smoothstep(0.42, 0.46, clamp((KIT_CHEIO - alfa) / (KIT_CHEIO - KIT_VERDE), 0.0, 1.0)));
}
#else
vec3 rochaDoKit(sampler2D tex, highp vec3 p, vec3 n, float alfa) {
  float ktTopo = step(0.75, n.y);
  vec2 ktLado = normalize(vec2(-n.z, n.x) + 1e-4);
  // Ao longo da face e através dela; no topo, o rumo vira com o caimento de cada um.
  float ktGira = 0.6 + 5.0 * n.x + 7.0 * n.z;
  vec2 ktRumo = vec2(cos(ktGira), sin(ktGira));
  highp vec2 ktUv = mix(vec2(dot(p.xz, ktLado), p.y), vec2(dot(p.xz, ktRumo), dot(p.xz, vec2(-ktRumo.y, ktRumo.x))), ktTopo);
  float ktFace = fract(sin(dot(floor(n * 6.0 + 0.5), vec3(12.9, 78.2, 37.7))) * 4375.5);
  ktUv.x += ktUv.y * (ktFace - 0.5) * 0.35;
  float ktOnda = texture2D(tex, ktUv * vec2(0.11, 0.035) + ktFace).r, ktGrao = texture2D(tex, ktUv * vec2(0.6, 0.16) + ktFace * 3.0).r;
  float ktV = ktUv.x * 2.1 + (ktOnda - 0.5) * 2.6, ktF = abs(fract(ktV) - 0.5), ktK = fract(sin(floor(ktV) * 12.9898) * 43758.5453);
  float ktLarg = fwidth(ktV);
  float ktVeio = (1.0 - smoothstep(0.035, 0.06 + ktLarg, ktF)) * step(0.3, ktK) * smoothstep(0.9, 0.3, ktLarg);
  vec3 ktCor = vec3(KIT_COR) * (0.9 + 0.12 * ktK + 0.3 * (ktGrao - 0.5));
  // A face a prumo quase só recebe a luz do céu: mais clara, para o volume ler na sombra.
  // Rachas: poucas, escuras, compridas, tortas pela mesma onda.
  float ktR = ktUv.x * 0.31 + ktUv.y * 0.07 + (ktOnda - 0.5) * 0.5, ktRl = fwidth(ktR), ktRacha = (1.0 - smoothstep(0.006, 0.012 + ktRl, abs(fract(ktR) - 0.5))) * step(0.45, fract(sin(floor(ktR) * 7.13 + ktFace * 9.0) * 4375.5)) * smoothstep(0.35, 0.1, ktRl);
  ktCor *= 1.0 - 0.45 * ktRacha;
  ktCor *= (1.0 + 0.17 * ktVeio) * mix(vec3(1.55, 1.46, 1.36), vec3(1.0), ktTopo);
  float ktVerde = clamp((KIT_CHEIO - alfa) / (KIT_CHEIO - KIT_VERDE), 0.0, 1.0);
  float ktTufo = texture2D(tex, p.xz * 0.9).r;
  return mix(ktCor, vec3(0.1, 0.165, 0.035) * (0.4 + 1.15 * ktTufo), smoothstep(0.36, 0.5, ktVerde + 0.5 * (ktTufo - 0.5)));
}
#endif
`.replace(/KIT_CHEIO/g, (ALFA_DO_KIT.cheio / 255).toFixed(4)).replace(/KIT_VERDE/g, (ALFA_DO_KIT.verde / 255).toFixed(4)).replace(/KIT_COR/g, '0.41, 0.365, 0.3');

/** Faixa de altura (u) em que o tom do alto entra. */
export const ALTO_DA_MONTANHA = 'smoothstep(30.0, 110.0, ';

/** As malhas pintadas como o paredão: a cor do vértice delas é só um tom (`pedra_peca.TOM_MEDIO`). */
const PINTADAS = /^(Soltas|Cascalhos|Lajes|Pinaculos|Arcos|Passos|Quebradas|Lavadas|Calhaus)_/;
export const ehRochaPintada = (malha: string): boolean => PINTADAS.test(malha);

/** O azul da cor da instância que manda ler a tinta do vértice (`aTinta`): a malha é de várias pedras (`sim/pedras_fundidas`). */
export const TINTA_NO_VERTICE = 9;

/**
 * Pinta as rochas grandes como o paredão; aplique depois da neve, para rodar antes dela. `borda` é a escala do
 * ruído largo do chão (`terreno_relevo_view.BORDA_PADRAO`): com ela o estrato
 * da rocha é o da parede em volta. `daLaje`: de que normal.y a que outra a
 * face deixa os estratos e mostra o topo de uma camada só; dada, a peça é uma laje.
 * PT1b: na que a água toca, a cor da instância leva o tipo
 * de rocha, o nível e o limo (`pedra_malha.tintaDaPedraDaAgua`): até um palmo acima dela, a rocha é escura e verde.
 */
export function aplicarRochaDaMontanha(mat: THREE.Material, detalhe: THREE.IUniform, borda: number, daLaje?: readonly [number, number]): void {
  const deitada = daLaje ?? [0.72, 0.92], kit = !!daLaje;
  encadearRemendo(mat, `rocha-montanha-${deitada[0]}${kit ? '-kit' : ''}`, (shader) => remendar(shader, {
    uniforms: { ...UNIFORMS_ROCHAS, tRocha: detalhe, uRochaEscura: { value: new THREE.Color(COR_LAJE_ESCURA) }, uRochaClara: { value: new THREE.Color(COR_LAJE) } },
    verticeDecl: 'varying highp vec3 vRochaPos;\nvarying vec3 vRochaNormal;\nvarying highp vec3 vRochaAgua;\nattribute highp vec2 aTinta;\n',
    vertice: [['#include <color_vertex>', `#include <color_vertex>
      vRochaAgua = vec3(0.0);
      #if defined(USE_INSTANCING_COLOR) && defined(USE_COLOR)
        highp vec3 rochaTinta = instanceColor;
        if (instanceColor.z > ${(TINTA_NO_VERTICE - 1).toFixed(1)}) {
          float rochaTipo = floor(aTinta.y * 0.25);
          rochaTinta = vec3(rochaTipo, aTinta.x, aTinta.y - 4.0 * rochaTipo);
        }
        vColor.rgb = color * (rochaTinta.x > 1.5 ? 1.0 : rochaTinta.x);
        vRochaAgua = vec3(rochaTinta.y, rochaTinta.z - 1.0, rochaTinta.x);
      #endif`], ['#include <begin_vertex>', `#include <begin_vertex>
      {
        mat4 rochaM = modelMatrix;
        #ifdef USE_INSTANCING
          rochaM = modelMatrix * instanceMatrix;
        #endif
        vRochaPos = (rochaM * vec4(position, 1.0)).xyz;
        mat3 rochaG = mat3(rochaM);
        vRochaNormal = rochaG * (objectNormal / vec3(dot(rochaG[0], rochaG[0]), dot(rochaG[1], rochaG[1]), dot(rochaG[2], rochaG[2])));
      }`]],
    fragmentoDecl: `uniform sampler2D tRocha;
uniform vec3 uRochaEscura;
uniform vec3 uRochaClara;
varying highp vec3 vRochaPos;
varying vec3 vRochaNormal;
varying highp vec3 vRochaAgua;
${glslDaRocha(true, !!daLaje)}${kit ? ROCHA_DO_KIT : ''}`,
    fragmento: [['#include <color_fragment>', `#include <color_fragment>
      {
        vec3 rochaN = normalize(vRochaNormal);
        #ifdef ARTE_PLANA
        float rochaRb = 0.5, rochaGranito, rochaLuz = 0.99;
        #else
        float rochaRb = texture2D(tRocha, vRochaPos.xz * ${borda.toFixed(4)}).r, rochaGranito;
        float rochaLuz = 0.9 + 0.18 * texture2D(tRocha, vRochaPos.xz * 0.013 + vec2(0.11, 0.83)).r;
        #endif
        ${kit ? 'vec3 rochaCor; if (vColor.a < 0.95) rochaCor = rochaDoKit(tRocha, vRochaPos, rochaN, vColor.a) * rochaLuz; else' : 'vec3'} rochaCor = rochaDaMontanha(tRocha, vRochaPos, rochaN, smoothstep(${deitada[0].toFixed(2)}, ${deitada[1].toFixed(2)}, rochaN.y), rochaRb, uRochaEscura, uRochaClara, rochaGranito) * rochaLuz;
        // A cor do vértice é o tom da face, da camada e da aresta gasta.
        diffuseColor.rgb = tomDoAltoDaMontanha(rochaCor, ${ALTO_DA_MONTANHA}vRochaPos.y)) * diffuseColor.rgb / ${TOM_MEDIO.toFixed(2)};
        if (vRochaAgua.y > 0.1) {
          #ifdef ARTE_PLANA
          float rochaBorda = 0.0;
          #else
          float rochaBorda = texture2D(tRocha, vRochaPos.xz * 0.45 + vRochaPos.y * 0.2).r - 0.5;
          #endif
          float rochaAlto = vRochaPos.y - vRochaAgua.x + 0.22 * rochaBorda;
          float rochaLimo = smoothstep(-0.55, -0.1, rochaAlto) * (1.0 - smoothstep(0.03, 0.13, rochaAlto)) * smoothstep(-0.18, 0.12, rochaBorda) * (vRochaAgua.y - 0.25) / 0.75;
          diffuseColor.rgb *= mix(1.0, 0.5, 1.0 - smoothstep(0.08, 0.2, rochaAlto));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.1, 0.028), 0.75 * rochaLimo);
        }
      }`], ['#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      ${FACE_LISA}`]],
  }));
}
