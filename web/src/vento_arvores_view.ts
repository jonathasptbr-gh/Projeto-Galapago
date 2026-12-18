/**
 * O CAMPO DE VENTO DAS ÁRVORES NA GPU (B50c, AC14 nº 1) — a conta pura mora
 * em `sim/vento_arvores`. Uma textura de dados `3N × N` (B50d: o 3º texel é o sopro) (RGBA float, sem
 * filtro: o vértice lê com `texelFetch`) que a CPU enche a cada quadro; a
 * copa, o tronco, os frutos e as cortinas do salgueiro a leem pela base da
 * árvore (`ligarVentoCopa`). O passe de sombra não balança (a sombra das
 * copas é guardada parada), então nada muda nele.
 */
import * as THREE from 'three';
import { CAMPO_LADO, CampoVentoArvores, TEXELS, type EntradasCampo } from './sim/vento_arvores';

/** O campo do jogo (um só: as árvores de todos os chunks o leem). */
export const CAMPO_ARVORES = new CampoVentoArvores();

const textura = new THREE.DataTexture(CAMPO_ARVORES.dados, CAMPO_LADO * TEXELS, CAMPO_LADO, THREE.RGBAFormat, THREE.FloatType);
textura.name = 'campo-vento-arvores';
textura.minFilter = THREE.NearestFilter;
textura.magFilter = THREE.NearestFilter;
textura.generateMipmaps = false;
textura.needsUpdate = true;

/** O uniforme `uCampoArvores` (o mesmo objeto em todos os materiais). */
export const UNIFORME_CAMPO_ARVORES = { value: textura };

/**
 * B50e: os sopros que perderam a vaga do `uSopro` e ainda vivem (o mesmo
 * array do campo, cheio a cada passo): as cortinas do salgueiro os somam.
 */
export const UNIFORME_SOPRO_ANTES = { value: CAMPO_ARVORES.soproAntes };

/** Medição: o tempo (ms) do último passo do campo na CPU. */
export const estadoCampoArvores = { ms: 0, celulas: 0 };

/** Avança o campo `dt` s com o vento do quadro e marca a textura para subir. */
export function passoCampoArvores(dt: number, e: EntradasCampo): void {
  const t0 = performance.now();
  CAMPO_ARVORES.passo(dt, e);
  textura.needsUpdate = true;
  estadoCampoArvores.ms = performance.now() - t0;
  estadoCampoArvores.celulas = CAMPO_ARVORES.celulas;
}
