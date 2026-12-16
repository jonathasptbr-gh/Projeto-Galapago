import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ALTURA_ACIMA,
  ALTURA_ABAIXO,
  CAIXA_ANTIGA,
  FAIXAS_SOMBRA,
  aplicarCaixaSombra,
  caixaDaSombra,
  faixaDaSombra,
  meiaCaixaDaVista,
} from '../src/caixa_sombra';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, pitchDaAltura } from '../src/controls';

/** Os pontos da vista (raio na tela a cada altura) no plano da luz, varrendo giro e sol. */
function maiorNaLuz(
  aspecto: number,
  faixa: readonly [number, number] = [ALTURA_CAMERA_MIN, ALTURA_CAMERA_MAX],
): { x: number; y: number } {
  let mx = 0, my = 0;
  for (let h = faixa[0]; h <= faixa[1] + 1e-9; h += 0.25) {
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

  it('duas faixas de zoom: cada caixa cobre a sua, e só a íntima paga o mapa grande', () => {
    for (const aspecto of [0.49, 1, 2.04]) {
      for (const f of ['perto', 'longe'] as const) {
        const m = meiaCaixaDaVista(aspecto, ALTURA_ACIMA, ALTURA_ABAIXO, FAIXAS_SOMBRA[f]);
        const v = maiorNaLuz(aspecto, FAIXAS_SOMBRA[f]);
        expect(m.meiaX).toBeGreaterThanOrEqual(v.x);
        expect(m.meiaY).toBeGreaterThanOrEqual(v.y);
      }
      const perto = caixaDaSombra(aspecto, 4096, 16384, FAIXAS_SOMBRA.perto);
      const longe = caixaDaSombra(aspecto, 4096, 16384, FAIXAS_SOMBRA.longe);
      expect(longe.mapaX * longe.mapaY).toBeLessThan(perto.mapaX * perto.mapaY);
    }
    // Celular em pé (ALTA): no zoom de partida, menos texels que a caixa única de 0.1.45 (4608 × 3904).
    const longe = caixaDaSombra(411 / 839, 4096, 16384, FAIXAS_SOMBRA.longe);
    expect(longe.mapaX * longe.mapaY).toBeLessThan(4608 * 3904);
    // As faixas se sobrepõem e juntas cobrem a pinça toda.
    expect(FAIXAS_SOMBRA.perto[0]).toBe(ALTURA_CAMERA_MIN);
    expect(FAIXAS_SOMBRA.longe[1]).toBe(ALTURA_CAMERA_MAX);
    expect(FAIXAS_SOMBRA.perto[1]).toBeGreaterThan(FAIXAS_SOMBRA.longe[0]);
  });

  it('a faixa troca só fora da em uso (folga entre 12 e 13 contra o vaivém)', () => {
    expect(faixaDaSombra(18.75, 'longe')).toBe('longe');
    expect(faixaDaSombra(12, 'longe')).toBe('longe');
    expect(faixaDaSombra(11.99, 'longe')).toBe('perto');
    expect(faixaDaSombra(12.8, 'perto')).toBe('perto');
    expect(faixaDaSombra(13.01, 'perto')).toBe('longe');
    // A faixa escolhida sempre contém a altura.
    let f: 'perto' | 'longe' = 'longe';
    for (const h of [18, 12.5, 11.9, 12.6, 13.2, 12.1, 6, 12.9, 18.75]) {
      f = faixaDaSombra(h, f);
      expect(h).toBeGreaterThanOrEqual(FAIXAS_SOMBRA[f][0]);
      expect(h).toBeLessThanOrEqual(FAIXAS_SOMBRA[f][1]);
    }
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
