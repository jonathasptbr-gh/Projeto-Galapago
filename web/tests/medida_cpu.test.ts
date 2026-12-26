import * as THREE from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MedidaCpu } from '../src/medida_cpu';
import type { Pipeline } from '../src/render';

/** Um desenho de mentira na ordem do three, em que cada parte leva um tempo diferente. */
let t = 0;
beforeEach(() => { t = 0; vi.stubGlobal('window', new EventTarget()); vi.spyOn(performance, 'now').mockImplementation(() => t); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const leva = (ms: number) => (): void => { t += ms; };

function jogo() {
  const cena = new THREE.Scene(), outra = new THREE.Scene(), agua = new THREE.Mesh(), pedra = new THREE.Mesh();
  agua.name = 'lago_rio';
  cena.add(agua, pedra);
  cena.onBeforeRender = leva(2);
  cena.onAfterRender = leva(0.5);
  const cache = [1, 2], fundo = [3], ouvintes = new Map<string, () => void>();
  const conta = { reset: 0, sombra: 0, espera: 0, desenhos: 0, vazios: 0 };
  const proto = { uniform1f: () => { t += 1; conta.desenhos++; }, readPixels: () => {} };
  const gl = Object.assign(Object.create(proto) as Record<string, () => void>, {
    drawingBufferWidth: 2, drawingBufferHeight: 2,
    canvas: { addEventListener: (n: string, f: () => void) => ouvintes.set(n, f), removeEventListener: (n: string) => ouvintes.delete(n) },
  });
  const mapa = { render: (_l: unknown, _c: unknown): void => { t += 8; } };
  /** O desenho que a água faz por dentro passa pelos mesmos ganchos. */
  const porDentro = (): void => { t += 16; mapa.render([], outra); cena.onBeforeRender(...([] as unknown as Parameters<typeof cena.onBeforeRender>)); };
  agua.onBeforeRender = porDentro;
  const pipeline = {
    cronometro: { nome: 'relógio da GPU' }, medida: null as Pipeline['medida'], antesDaCena: leva(256),
    renderer: {
      shadowMap: mapa, getContext: () => gl, resetState: () => { conta.reset++; },
      info: { programs: [{ getUniforms: () => ({ seq: [{ cache }, { seq: [{ cache: fundo }] }] }) }] },
    },
    render() {
      this.medida?.abrir();
      const antes = conta.desenhos, x = [] as unknown as Parameters<typeof cena.onBeforeRender>;
      t += 0.5;
      this.antesDaCena();
      t += 0.5;
      cena.onBeforeRender(...x);
      t += 4;
      mapa.render([], cena);
      t += 32;
      gl.uniform1f();
      agua.onBeforeRender(...x);
      t += 64;
      agua.onAfterRender(...x);
      cena.onAfterRender(...x);
      mapa.render([], outra);
      t += 128;
      this.medida?.fechar();
      if (conta.desenhos === antes) conta.vazios++;
    },
  };
  const medida = new MedidaCpu({ pipeline: pipeline as unknown as Pipeline, cena, camera: () => new THREE.Camera(), invalidarSombra: () => conta.sombra++, esperarGpu: () => conta.espera++ });
  const ganchos = [cena.onBeforeRender, cena.onAfterRender, agua.onBeforeRender, agua.onAfterRender, mapa.render, pipeline.cronometro, pipeline.antesDaCena];
  const intacto = (): void => {
    expect([cena.onBeforeRender, cena.onAfterRender, agua.onBeforeRender, agua.onAfterRender, mapa.render, pipeline.cronometro, pipeline.antesDaCena]).toEqual(ganchos);
    expect([pipeline.medida, Object.hasOwn(gl, 'uniform1f'), ouvintes.size]).toEqual([null, false, 0]);
  };
  return { medida, pipeline, conta, cache, fundo, ouvintes, intacto };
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
  expect(medida.resultado().jogo).toEqual({ desenhos: 2, ms: 530.5, media_ms: 530.5, etapas: ETAPAS, render_ms: 530 });
  medida.zerar();
  expect(medida.resultado()).toMatchObject({ jogo: null, no_ritmo: null, chamadas_gl: null, passou_no_vazio: null, voltou_igual: null, erro: null });
  // A estação seguinte começa sem as marcas que a corrida deixou ligadas.
  medida.ligarEtapas();
  medida.zerar();
  intacto();
});

it('o quadro parado: um passo por quadro da tela, os regimes certos e tudo de volta', () => {
  const { medida, conta, cache, fundo, intacto } = jogo();
  medida.comecar({ ritmo: 3, longas: 2, grupos: 2, seguidos: 4 });
  let passos = 0;
  while (medida.quadro()) passos++;
  // 4 + 3 no ritmo, liga, 2 longas, devolve, 2 grupos, esvazia, 4 + 3, 2 grupos e a volta.
  expect(passos).toBe(7 + 1 + 2 + 1 + 2 + 1 + 7 + 2 + 1);
  intacto();
  const r = medida.resultado();
  // O primeiro de cada grupo e os `DESCARTE` de cada trecho não contam; o `uniform` de 1 ms some com o GL vazio.
  expect([r.no_ritmo, r.seguidos, r.vazio_no_ritmo, r.vazio_seguidos].map((x) => [x!.desenhos, x!.ms, x!.etapas.cena])).toEqual([[3, 530.5, 33], [8, 530.5, 33], [3, 529.5, 32], [8, 529.5, 32]]);
  expect(r).toMatchObject({ relogio_x: 1, gl_seguidos_ms: 1, voltou_igual: true, erro: null, chamadas_gl: { quadros: 2, chamadas: 1, longas: 1, quais: { uniform1f: { vezes: 2, ms: 2 } } } });
  expect(conta).toMatchObject({ vazios: 7 + 10, espera: 4, reset: 2 });
  // O three não pode crer que o driver tem o que só o GL vazio recebeu.
  expect([cache, fundo]).toEqual([[], []]);
});

it('parada no meio, sem o contexto ou com a tela girada, volta tudo e não anda mais', () => {
  for (const parar of ['cancelar', 'contexto perdido', 'resize', 'orientationchange']) {
    const { medida, ouvintes, cache, conta, intacto } = jogo();
    medida.comecar({ ritmo: 1, longas: 1, grupos: 1, seguidos: 1 });
    while (!medida.resultado().passou_no_vazio) medida.quadro();
    medida.quadro();
    expect(conta.vazios).toBe(1);
    if (parar === 'cancelar') medida.parar();
    else if (parar === 'contexto perdido') ouvintes.get('webglcontextlost')!();
    else window.dispatchEvent(new Event(parar));
    intacto();
    expect([medida.quadro(), cache.length, medida.resultado().erro]).toEqual([false, 0, parar === 'cancelar' ? null : parar === 'contexto perdido' ? parar : 'a tela mudou']);
    // Solta, não ouve mais: a tela que gira depois não é erro da medida.
    medida.zerar();
    window.dispatchEvent(new Event('resize'));
    expect(medida.resultado().erro).toBeNull();
  }
});

it('com erro no meio de um desenho, devolve tudo e passa o erro adiante: o mapa acaba ali', () => {
  const { medida, pipeline, intacto } = jogo();
  medida.comecar({ ritmo: 1, longas: 1, grupos: 1, seguidos: 1 });
  while (!medida.resultado().passou_no_vazio) medida.quadro();
  pipeline.render = () => { throw new Error('de propósito'); };
  expect(() => medida.quadro()).toThrow('de propósito');
  intacto();
  expect([medida.quadro(), medida.resultado().erro]).toEqual([false, 'de propósito']);
});
