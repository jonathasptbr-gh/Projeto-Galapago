import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MedidaCpu } from '../src/medida_cpu';
import type { Pipeline } from '../src/render';

/** Um desenho de mentira na ordem do three, em que cada parte leva um tempo diferente. */
let t = 0;
beforeEach(() => { t = 0; vi.spyOn(performance, 'now').mockImplementation(() => t); });
afterEach(() => { vi.restoreAllMocks(); });
const leva = (ms: number) => (): void => { t += ms; };

function jogo() {
  const cena = new THREE.Scene(), outra = new THREE.Scene(), agua = new THREE.Mesh(), pedra = new THREE.Mesh();
  agua.name = 'lago_rio';
  cena.add(agua, pedra);
  cena.onBeforeRender = leva(2);
  cena.onAfterRender = leva(0.5);
  const mapa = { render: (_l: unknown, _c: unknown): void => { t += 8; } };
  /** O desenho que a água faz por dentro passa pelos mesmos ganchos. */
  const porDentro = (): void => { t += 16; mapa.render([], outra); cena.onBeforeRender(...([] as unknown as Parameters<typeof cena.onBeforeRender>)); };
  agua.onBeforeRender = porDentro;
  const pipeline = {
    medida: null as Pipeline['medida'], antesDaCena: leva(256), renderer: { shadowMap: mapa },
    render() {
      this.medida?.abrir();
      const x = [] as unknown as Parameters<typeof cena.onBeforeRender>;
      t += 0.5;
      this.antesDaCena();
      t += 0.5;
      cena.onBeforeRender(...x);
      t += 4;
      mapa.render([], cena);
      t += 33;
      agua.onBeforeRender(...x);
      t += 64;
      agua.onAfterRender(...x);
      cena.onAfterRender(...x);
      mapa.render([], outra);
      t += 128;
      this.medida?.fechar();
    },
  };
  const medida = new MedidaCpu({ pipeline: pipeline as unknown as Pipeline, cena });
  const agora = () => [cena.onBeforeRender, cena.onAfterRender, agua.onBeforeRender, agua.onAfterRender, mapa.render, pipeline.antesDaCena], ganchos = agora();
  const intacto = (): void => {
    expect(agora()).toEqual(ganchos);
    expect(pipeline.medida).toBeNull();
  };
  return { medida, pipeline, intacto };
}
const ETAPAS = { espelho: 256, matrizes: 1, cortes: 2.5, percurso: 4, sombra: 8, cena: 33, agua: 90, pos: 136 };

it('cada parte do desenho cai na etapa dela, e o que a água desenha por dentro é da água', () => {
  const { medida, pipeline, intacto } = jogo();
  medida.ligarEtapas();
  medida.ligarEtapas();
  for (const ms of [525, 535]) {
    pipeline.render();
    medida.guardarQuadro(ms);
  }
  expect(medida.etapasDoDesenho()).toEqual(ETAPAS);
  medida.parar();
  intacto();
  expect(medida.resultado()).toEqual({ desenhos: 2, ms: 530.5, media_ms: 530.5, etapas: ETAPAS, render_ms: 530 });
  medida.zerar();
  expect(medida.resultado()).toBeNull();
  // A estação seguinte começa sem as marcas que a corrida deixou ligadas.
  medida.ligarEtapas();
  medida.zerar();
  intacto();
});
