import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALTURA_ACIMA,
  ALTURA_ABAIXO,
  CAIXA_ANTIGA,
  FAIXAS_SOMBRA,
  aplicarCaixaSombra,
  aposAssentar,
  faltaMapaDaFaixa,
  caixaDaSombra,
  faixaDaSombra,
  mapasGuardados,
  meiaCaixaDaVista,
  passoDaCaixa,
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

describe('a caixa anda até caber o que a vista lê (DS42)', () => {
  it('parada quando cabe com folga; senão anda o que falta, e nunca corta de um lado o que cabia', () => {
    expect(passoDaCaixa(400, 3800, 4224, 300)).toBe(0);
    expect(passoDaCaixa(-84, 2917, 4224, 300)).toBe(-384);
    expect(passoDaCaixa(1300, 4300, 4224, 300)).toBe(376);
    // Sem lugar para a folga toda, ela se reparte.
    expect(passoDaCaixa(100, 4200, 4224, 300)).toBe(38);
    for (let de = -900; de <= 900; de += 37) for (const lido of [900, 3001, 4100, 4224]) {
      const k = passoDaCaixa(de, de + lido, 4224, 300), folga = Math.min(300, Math.floor((4224 - lido) / 2));
      expect(de - k).toBeGreaterThanOrEqual(folga);
      expect(k + 4224 - (de + lido)).toBeGreaterThanOrEqual(folga);
    }
  });
  it('vista maior que o mapa: fica no foco se o mapa já está todo nela; senão encosta na borda dela', () => {
    expect(passoDaCaixa(-500, 5000, 4224, 300)).toBe(0);
    expect(passoDaCaixa(200, 5000, 4224, 300)).toBe(200);
    expect(passoDaCaixa(-2000, 4000, 4224, 300)).toBe(-224);
  });
});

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

  it('a faixa troca só fora da em uso (folga entre 14 e 15 contra o vaivém)', () => {
    expect(faixaDaSombra(18.75, 'longe')).toBe('longe');
    expect(faixaDaSombra(14, 'longe')).toBe('longe');
    expect(faixaDaSombra(13.99, 'longe')).toBe('perto');
    expect(faixaDaSombra(14.8, 'perto')).toBe('perto');
    expect(faixaDaSombra(15.01, 'perto')).toBe('longe');
    // A faixa escolhida sempre contém a altura.
    let f: 'perto' | 'longe' = 'longe';
    for (const h of [18, 14.5, 13.9, 14.6, 15.2, 14.1, 6, 14.9, 18.75]) {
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

  it('trocar de faixa não cria nem solta mapa: os dois ficam vivos, cada um no tamanho da sua faixa', () => {
    const aspecto = 720 / 1470;
    const s = new THREE.DirectionalLight().shadow;
    const soltos: THREE.RenderTarget[] = [];
    const novo = (w: number, h: number): THREE.WebGLRenderTarget => {
      const m = new THREE.WebGLRenderTarget(w, h);
      m.addEventListener('dispose', () => soltos.push(m));
      return m;
    };
    const aplicar = (f: 'perto' | 'longe'): boolean =>
      aplicarCaixaSombra(s, aspecto, 4096, true, 16384, FAIXAS_SOMBRA[f], [FAIXAS_SOMBRA[f === 'perto' ? 'longe' : 'perto']]);
    const cp = caixaDaSombra(aspecto, 4096, 16384, FAIXAS_SOMBRA.perto);
    const cl = caixaDaSombra(aspecto, 4096, 16384, FAIXAS_SOMBRA.longe);
    // Boot: o passe faz o da faixa longe; o da perto nasce atrás da tela.
    aplicar('longe');
    const longe = novo(s.mapSize.x, s.mapSize.y);
    s.map = longe;
    aplicar('perto');
    expect(s.map).toBeNull();
    const perto = novo(s.mapSize.x, s.mapSize.y);
    s.map = perto;
    aplicar('longe');
    expect([perto.width, perto.height]).toEqual([cp.mapaX, cp.mapaY]);
    expect([longe.width, longe.height]).toEqual([cl.mapaX, cl.mapaY]);
    // A pinça ida e volta: sempre um dos dois, nada solto, nada a criar.
    for (let k = 0; k < 5; k++) {
      expect(aplicar('perto')).toBe(true);
      expect(s.map).toBe(perto);
      expect(mapasGuardados(s)).toEqual([longe]);
      expect(aplicar('longe')).toBe(true);
      expect(s.map).toBe(longe);
      expect(mapasGuardados(s)).toEqual([perto]);
    }
    expect(soltos).toEqual([]);
    // Girar o aparelho: o longe muda de tamanho e sai da memória (o passe refaz
    // o do aspecto novo); o perto, igual deitado (o giro livre manda), fica.
    aplicarCaixaSombra(s, 1 / aspecto, 4096, true, 16384, FAIXAS_SOMBRA.longe, [FAIXAS_SOMBRA.perto]);
    expect(s.map).toBeNull();
    expect(mapasGuardados(s)).toEqual([perto]);
    expect(soltos).toEqual([longe]);
    // Outro perfil (lado 2048): nenhum dos guardados serve mais.
    aplicarCaixaSombra(s, 1 / aspecto, 2048, true, 16384, FAIXAS_SOMBRA.longe, [FAIXAS_SOMBRA.perto]);
    expect(mapasGuardados(s)).toEqual([]);
    expect(soltos).toEqual([longe, perto]);
  });
});

describe('RECO-01 — o mapa da outra faixa volta depois do giro, da janela e da qualidade', () => {
  type Faixa = 'perto' | 'longe';
  const outra = (f: Faixa): Faixa => (f === 'perto' ? 'longe' : 'perto');
  const RETRATO = 720 / 1470;

  /** O sol com o passe de mentira: cada mapa que nasce é contado. */
  function sol(aspecto: number, lado: number) {
    const s = new THREE.DirectionalLight().shadow;
    const e = { aspecto, lado, faixa: 'longe' as Faixa, nasceram: 0 };
    const aplicar = (f: Faixa): boolean =>
      aplicarCaixaSombra(s, e.aspecto, e.lado, true, 16384, FAIXAS_SOMBRA[f], [FAIXAS_SOMBRA[outra(f)]]);
    const nascer = (): void => {
      if (s.map) return;
      s.map = new THREE.WebGLRenderTarget(s.mapSize.x, s.mapSize.y);
      e.nasceram++;
    };
    const falta = (): boolean => faltaMapaDaFaixa(s, e.aspecto, e.lado, 16384, FAIXAS_SOMBRA[outra(e.faixa)]);
    /** `alocarOutraFaixa` do `main`. */
    const alocar = (): void => {
      if (!falta()) return;
      aplicar(outra(e.faixa));
      nascer();
      aplicar(e.faixa);
    };
    const quadro = (): void => { aplicar(e.faixa); nascer(); };
    /** Mapas que a troca de faixa na pinça faz nascer (a travada). */
    const pinca = (): number => {
      const antes = e.nasceram;
      for (let k = 0; k < 2; k++) { e.faixa = outra(e.faixa); quadro(); }
      return e.nasceram - antes;
    };
    return { e, s, quadro, falta, alocar, pinca };
  }

  it('em qualquer troca de aspecto ou de perfil, com a outra faixa refeita a pinça não cria mapa', () => {
    let faltou = 0;
    for (const faixa of ['longe', 'perto'] as const) {
      for (const [aspecto, lado] of [[1 / RETRATO, 4096], [16 / 9, 4096], [1, 4096], [2.3, 4096], [RETRATO, 2048], [16 / 9, 2048]]) {
        const x = sol(RETRATO, 4096);
        x.quadro();
        x.alocar(); // o boot
        x.e.faixa = faixa;
        x.quadro();
        expect(x.pinca()).toBe(0);
        x.e.aspecto = aspecto;
        x.e.lado = lado;
        x.quadro();
        if (x.falta()) faltou++;
        x.alocar();
        expect(x.falta()).toBe(false);
        expect(x.pinca(), `${faixa} ${aspecto} ${lado}`).toBe(0);
        expect(mapasGuardados(x.s)).toHaveLength(1);
      }
    }
    // Sem refazer, a maioria dessas trocas deixava a pinça alocar.
    expect(faltou).toBeGreaterThanOrEqual(6);
  });

  it('sem refazer, a pinça depois do giro cria o mapa no meio do zoom (o que se via)', () => {
    const x = sol(RETRATO, 4096);
    x.quadro();
    x.alocar();
    x.e.faixa = 'perto';
    x.quadro();
    x.e.aspecto = 1 / RETRATO;
    x.quadro();
    expect(x.falta()).toBe(true);
    expect(x.pinca()).toBeGreaterThan(0);
  });

  afterEach(() => { vi.useRealTimers(); });
  it('arrastar a janela refaz uma vez só, depois de ela assentar', () => {
    vi.useFakeTimers();
    let n = 0;
    const pedir = aposAssentar(() => n++, 400);
    for (let k = 0; k < 60; k++) { pedir(); vi.advanceTimersByTime(16); }
    expect(n).toBe(0);
    vi.advanceTimersByTime(400);
    expect(n).toBe(1);
    vi.advanceTimersByTime(5000);
    expect(n).toBe(1);
    pedir();
    vi.advanceTimersByTime(400);
    expect(n).toBe(2);
  });

  it('o `main` pede o mapa da outra faixa no `resize` e na troca de qualidade', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/const refazerOutraFaixa = aposAssentar\(alocarOutraFaixa, \w+\);/);
    for (const f of ['aplicarQualidade', 'resize']) {
      const corpo = main.split(`function ${f}(): void {`)[1].split('\n}\n')[0];
      expect(corpo.indexOf('refazerOutraFaixa();'), f).toBeGreaterThan(corpo.indexOf('ajustarCaixaSombra()'));
    }
  });
});
