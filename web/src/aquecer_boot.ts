/**
 * L7 (item 3): o primeiro desenho do boot, atrás da tela de carregamento, com
 * a janela INTEIRA. Antes ele subia à GPU só o que a vista daquele instante
 * via (o recorte por chunk, o recorte de cada malha e o corte da sombra pela
 * tela), e as malhas escondidas por estarem vazias também; no primeiro quadro do jogo a câmera já estava noutro ponto (a mola
 * assentando) e ~200 buffers da flora, um programa e alvos de render subiam
 * num quadro só (no aparelho, ~1 s de tela travada). Aqui os três recortes
 * ficam desligados só nesse desenho e voltam como estavam; a sombra guardada
 * é invalidada (o primeiro quadro redesenha o mapa como sempre). Nada fica
 * diferente depois: as mesmas malhas, só já na GPU.
 */

import type * as THREE from 'three';
import { OTIM } from './otim';
import { definirSombraSoDaTela } from './sombra_tela';
import { invalidarSombra } from './sombra_cache';

/**
 * Liga o aquecimento da janela inteira; devolve o desfazer (chamar logo depois
 * do desenho). `outras`: as cenas desenhadas à parte no mesmo quadro (a de
 * cima, B33), com o mesmo tratamento.
 */
export function aquecerJanelaInteira(cena: THREE.Object3D, ...outras: THREE.Object3D[]): () => void {
  const recortadas: THREE.Object3D[] = [];
  const escondidas: THREE.Object3D[] = [];
  const mostrar = (o: THREE.Object3D): void => {
    o.visible = true;
    escondidas.push(o);
  };
  for (const raiz of [cena, ...outras]) {
    raiz.traverse((o) => {
      if (o.frustumCulled) {
        o.frustumCulled = false;
        recortadas.push(o);
      }
      // Malha escondida porque ainda está vazia (os frutos antes do primeiro
      // quadro): aparece para o programa dela compilar aqui, não no jogo.
      // AC18: também pontos, linhas e sprites (os vagalumes de dia: o programa
      // deles compilava no primeiro anoitecer) e o que está debaixo de um grupo
      // escondido (o marcador do destino da rota, na cena de cima).
      const r = o as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
      if (!(r.isMesh || r.isPoints || r.isLine || r.isSprite)) return;
      if (!o.visible) mostrar(o);
      for (let p = o.parent; p !== null && p !== raiz.parent; p = p.parent) if (!p.visible) mostrar(p);
    });
  }
  const recorte = OTIM.recorteHierarquico;
  OTIM.recorteHierarquico = false;
  definirSombraSoDaTela(false);
  return () => {
    for (const o of recortadas) o.frustumCulled = true;
    for (const o of escondidas) o.visible = false;
    OTIM.recorteHierarquico = recorte;
    definirSombraSoDaTela(true);
    invalidarSombra('aquecer');
  };
}
