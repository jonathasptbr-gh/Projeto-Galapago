import * as THREE from 'three';
import { clamp01 } from './sim/rng';

/*
 * A MISTURA DE DOIS MAPAS DE SOMBRA (`OTIM.sombraMisturada`).
 *
 * O mapa do sol não se refaz todo quadro: a cada `INTERVALO_MISTURA_MS` nasce
 * um, com o sol de agora, e até o seguinte o peso passa do mapa de antes ao
 * novo. A sombra anda sem salto, ~0,13 s atrás do sol, e a conta
 * de refazê-la cai para cerca de um quadro em oito. O relógio é o tempo, não o
 * quadro: a 30 por segundo a sombra anda igual.
 *
 * Aqui moram o relógio, o peso e os uniforms dos dois mapas; quem desenha é o
 * `sombra_tela`, e quem lê, o `sombra_amostras`, os feixes (`render`) e a luz da
 * noite (`luz_dos_elementos`).
 */

/** De um mapa ao seguinte. Um pouco menos que 8 quadros de 60 Hz, para o oitavo não cair do outro lado do relógio. */
export const INTERVALO_MISTURA_MS = 125;
/** Folga (u) do contorno em volta do que a vista lê: o mapa ainda é lido por mais um intervalo depois de nascer o seguinte. */
export const FOLGA_MISTURA_U = 2.5;
/** Quanto (u) o mapa de antes pode faltar na borda da tela sem cair: ali, por poucos quadros e já apagando, vê-se menos que o salto. */
export const TOLERANCIA_ANTES_U = 2;
/** Onde a vista é maior que o mapa (montanha), quanto (u) ele pode ficar para trás do foco até o mapa seguinte: a borda dele já corta a sombra ali. */
export const TOLERANCIA_BORDA_U = 2.5;
/** Salto (px) da sombra que passa despercebido quando o mapa de antes cai no meio da mistura. */
export const SALTO_MAX_PX = 2;
/** Mais que isto entre o sol do mapa e o de agora não é o dia andando (~0,1° por intervalo): a hora saltou ou o luminar trocou. */
const COS_DO_SALTO = Math.cos(THREE.MathUtils.degToRad(1.5));

export function luzSaltou(antes: THREE.Vector3, agora: THREE.Vector3): boolean {
  return antes.dot(agora) < COS_DO_SALTO;
}

/** O peso do mapa novo, `idade` ms depois de nascer. */
export function pesoDoNovo(idade: number): number {
  return clamp01(idade / INTERVALO_MISTURA_MS);
}

/**
 * Os uniforms que toda leitura da sombra divide. O mapa novo é o do three
 * (`shadow.map` e `shadow.matrix`); estes são o de antes. `value` não é uma
 * lista de verdade de propósito: o three copia listas e vetores ao clonar os
 * uniforms de cada material, e um objeto qualquer ele passa por referência.
 */
export const MISTURA_DA_SOMBRA = {
  tSombraAntes: { value: { length: 1, 0: null as THREE.Texture | null } },
  /** Do ponto no mapa novo ao mesmo ponto no de antes (as duas câmeras são ortográficas: vale por pixel). */
  uSombraAntes: { value: { length: 1, 0: new THREE.Matrix4() } },
  /** Quanto o mapa de antes ainda pesa (0: só o novo). */
  uPesoAntes: { value: new Float32Array(1) },
};

/** As declarações deles, para o vértice e para o fragmento. */
export const GLSL_UNIFORMS_MISTURA = `uniform highp sampler2DShadow tSombraAntes[ 1 ];
uniform highp mat4 uSombraAntes[ 1 ];
uniform highp float uPesoAntes[ 1 ];
`;

/** Os dois mapas do quadro. `antes` nulo: só o novo pesa. */
export function porMistura(antes: { mapa: THREE.Texture; matriz: THREE.Matrix4 } | null, novo: THREE.Matrix4, peso: number): void {
  const m = MISTURA_DA_SOMBRA;
  m.uPesoAntes.value[0] = antes === null ? 0 : peso;
  if (antes === null) return;
  m.tSombraAntes.value[0] = antes.mapa;
  m.uSombraAntes.value[0].copy(novo).invert().premultiply(antes.matriz);
}

/** O mapa morreu: nenhum material o segura. O three alocaria de novo a textura morta, e ninguém mais a soltaria. */
export function esquecerMapa(mapa: THREE.Texture | null): void {
  const m = MISTURA_DA_SOMBRA;
  if (mapa === null || m.tSombraAntes.value[0] !== mapa) return;
  m.tSombraAntes.value[0] = null;
  m.uPesoAntes.value[0] = 0;
}

// Entram nos uniforms de todo material do three que lê a sombra do sol, antes de o primeiro nascer: um lugar só, e nenhum
// material fica com o segundo mapa sem textura (o WebGL recusaria o desenho).
for (const { uniforms } of Object.values(THREE.ShaderLib) as { uniforms: Record<string, THREE.IUniform> }[]) {
  if ('directionalShadowMatrix' in uniforms) Object.assign(uniforms, MISTURA_DA_SOMBRA);
}
