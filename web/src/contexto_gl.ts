import type * as THREE from 'three';

/**
 * A VOLTA DO CONTEXTO WEBGL: o sistema tira a GPU do jogo (app no fundo, pouca
 * memória) e a devolve vazia. O three refaz o que é dele no próximo desenho;
 * o que o jogo criou uma vez só (o invólucro do passe de sombra, alvos
 * inicializados à mão, textura pintada só quando muda) se registra aqui e é
 * refeito na ordem do registro.
 */
const registro = new WeakMap<THREE.WebGLRenderer, (() => void)[]>();

/** Registra o que refazer quando o contexto de `renderer` voltar. */
export function aoVoltarContexto(renderer: THREE.WebGLRenderer, refazer: () => void): void {
  const lista = registro.get(renderer);
  if (lista) lista.push(refazer);
  else registro.set(renderer, [refazer]);
}

/** Liga a volta. Chamar com o renderer já criado: o ouvinte do three, registrado antes, roda antes. */
export function ligarVoltaDoContexto(renderer: THREE.WebGLRenderer): void {
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    for (const refazer of registro.get(renderer) ?? []) refazer();
  });
}

type PasseDeSombra = THREE.WebGLShadowMap['render'];

/**
 * Envolve o `shadowMap.render`. Na volta do contexto o three troca o objeto
 * `shadowMap` inteiro: o invólucro é posto de novo, sobre o passe novo.
 */
export function envolverPasseDeSombra(renderer: THREE.WebGLRenderer, envolver: (passe: PasseDeSombra) => PasseDeSombra): void {
  const aplicar = (): void => {
    const mapa = renderer.shadowMap;
    mapa.render = envolver(mapa.render.bind(mapa));
  };
  aplicar();
  aoVoltarContexto(renderer, aplicar);
}
