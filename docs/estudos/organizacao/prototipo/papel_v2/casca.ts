/** O que existe antes do mundo. A lista só importa sistemas (guardião), então cada classe da casca nasce na ligação dela, não na lista. */
import * as THREE from 'three';
import { CameraRig } from '@web/controls';
import { Hud, type HudCallbacks } from '@web/hud';
import { RegistroDesempenho } from '@web/registro_desempenho';
import { Pipeline } from '@web/render';
import type { Mudou, Sistema } from './tipos';

const nada = { janela: 'não o afeta', salto: 'não o afeta', relevo: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' } as const satisfies Mudou;

export function criarPalco(canvas: HTMLCanvasElement) {
  return { mudou: nada, pipeline: new Pipeline(canvas), cena: new THREE.Scene() } satisfies Sistema & Record<string, unknown>;
}
export function criarCamera() {
  return { mudou: { ...nada, salto: 'relê a cada uso' }, rig: new CameraRig() } satisfies Sistema & Record<string, unknown>;
}
export function criarHud(botoes: HudCallbacks) {
  return { mudou: nada, hud: new Hud(botoes) } satisfies Sistema & Record<string, unknown>;
}
export function criarMedicao() {
  return { mudou: nada, registro: new RegistroDesempenho(() => performance.now()) } satisfies Sistema & Record<string, unknown>;
}
