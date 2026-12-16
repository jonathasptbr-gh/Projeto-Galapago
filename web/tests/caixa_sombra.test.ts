import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ALTURA_ACIMA,
  ALTURA_ABAIXO,
  CAIXA_ANTIGA,
  aplicarCaixaSombra,
  caixaDaSombra,
  meiaCaixaDaVista,
} from '../src/caixa_sombra';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, pitchDaAltura } from '../src/controls';

/** Os pontos da vista (raio na tela a cada altura) no plano da luz, varrendo giro e sol. */
function maiorNaLuz(aspecto: number): { x: number; y: number } {
  let mx = 0, my = 0;
  for (let h = ALTURA_CAMERA_MIN; h <= ALTURA_CAMERA_MAX + 1e-9; h += 0.25) {
    const p = Math.abs(pitchDaAltura(h));
    const meia = h / 2;
    for (const y of [ALTURA_ACIMA, -ALTURA_ABAIXO]) {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        // Canto da tela no chão do foco, levado à altura y pelo raio da vista (para a câmera se y > 0).
        const across = sx * meia * aspecto;
        const along = (sy * meia) / Math.sin(p) - (y * Math.cos(p)) / Math.sin(p);
        for (let giro = 0; giro < Math.PI * 2; giro += Math.PI / 36) {
          const gx = across * Math.cos(giro) - along * Math.sin(giro);
          const gz = across * Math.sin(giro) + along * Math.cos(giro);
          for (let el = 2; el <= 90; el += 4) {
            const e = (el * Math.PI) / 180;
            // Base da luz com o sol no rumo +z: x horizontal, y = −sen(e)·z + cos(e)·altura.
            mx = Math.max(mx, Math.abs(gx));
            my = Math.max(my, Math.abs(-Math.sin(e) * gz + Math.cos(e) * y));
          }
        }
      }
    }
  }
  return { x: mx, y: my };
}

describe('caixa da sombra pela tela (lote 12)', () => {
  it('cobre a vista em toda a faixa de zoom, com giro e sol livres', () => {
    for (const aspecto of [0.49, 1, 1.78, 2.4]) {
      const m = meiaCaixaDaVista(aspecto);
      const v = maiorNaLuz(aspecto);
      expect(m.meiaX).toBeGreaterThanOrEqual(v.x);
      expect(m.meiaY).toBeGreaterThanOrEqual(v.y);
    }
  });

  it('a vista íntima (6, mais deitada) é que dimensiona, não a altura máxima', () => {
    const toda = meiaCaixaDaVista(0.49);
    const so18 = meiaCaixaDaVista(0.49, ALTURA_ACIMA, ALTURA_ABAIXO, [ALTURA_CAMERA_MAX, ALTURA_CAMERA_MAX]);
    const so6 = meiaCaixaDaVista(0.49, ALTURA_ACIMA, ALTURA_ABAIXO, [ALTURA_CAMERA_MIN, ALTURA_CAMERA_MIN]);
    expect(so18.meiaX).toBeLessThan(toda.meiaX);
    expect(so6.meiaX).toBeCloseTo(toda.meiaX, 6);
  });

  it('mantém a densidade de texel de antes em x e em y (o mesmo desfoque em u)', () => {
    for (const aspecto of [0.49, 1.78]) {
      for (const lado of [4096, 2048]) {
        const c = caixaDaSombra(aspecto, lado);
        expect((2 * c.meiaX) / c.mapaX).toBeCloseTo((2 * CAIXA_ANTIGA.meiaX) / lado, 9);
        expect((2 * c.meiaY) / c.mapaY).toBeCloseTo((2 * CAIXA_ANTIGA.meiaY) / lado, 9);
        expect(c.mapaX % 64).toBe(0);
        expect(c.mapaY % 64).toBe(0);
        const m = meiaCaixaDaVista(aspecto);
        expect(c.meiaX).toBeGreaterThanOrEqual(m.meiaX);
        expect(c.meiaY).toBeGreaterThanOrEqual(m.meiaY);
      }
    }
  });

  it('no teto da GPU o mapa para e a caixa fica a pedida', () => {
    const c = caixaDaSombra(1.78, 4096, 4096);
    expect(c.mapaX).toBeLessThanOrEqual(4096);
    expect(c.mapaY).toBeLessThanOrEqual(4096);
    const m = meiaCaixaDaVista(1.78);
    expect(c.meiaX).toBeGreaterThanOrEqual(m.meiaX);
  });

  it('aplica no sol, solta o mapa só quando o tamanho muda, e volta à caixa de antes desligada', () => {
    const sol = new THREE.DirectionalLight();
    const s = sol.shadow;
    s.mapSize.set(4096, 4096);
    s.map = new THREE.WebGLRenderTarget(4096, 4096);
    expect(aplicarCaixaSombra(s, 0.49, 4096, true)).toBe(true);
    expect(s.map).toBeNull();
    const cam = s.camera as THREE.OrthographicCamera;
    const c = caixaDaSombra(0.49, 4096);
    expect([cam.left, cam.right, cam.top, cam.bottom]).toEqual([-c.meiaX, c.meiaX, c.meiaY, -c.meiaY]);
    expect([s.mapSize.x, s.mapSize.y]).toEqual([c.mapaX, c.mapaY]);
    const m = new THREE.WebGLRenderTarget(c.mapaX, c.mapaY);
    s.map = m;
    expect(aplicarCaixaSombra(s, 0.49, 4096, true)).toBe(false);
    expect(s.map).toBe(m);
    expect(aplicarCaixaSombra(s, 0.49, 4096, false)).toBe(true);
    expect([cam.left, cam.right, cam.top, cam.bottom]).toEqual([-34, 34, 46, -46]);
    expect([s.mapSize.x, s.mapSize.y]).toEqual([4096, 4096]);
  });
});
