import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CARTAO_CONTORNO, COBERTURA_DO_CARTAO, alfaNoNivel, mipsDoCartao, texturaCartaoPintada } from '../src/grama_textura';
import {
  CONTORNO_CORTE,
  CONTORNO_NIVEIS,
  areaPoligono,
  contornoDoCartao,
} from './ferramentas/contorno_cartao';
import { INDICES_CARTAO, comCartaoAjustado, geometriaCartao } from '../src/grama_view';
import { OTIM } from '../src/otim';

/** O ponto (u, v) está dentro (ou na borda) do polígono convexo anti-horário? */
function dentro(p: readonly (readonly [number, number])[], u: number, v: number): boolean {
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    if ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0]) < -1e-12) return false;
  }
  return true;
}

/** Pontos de alfa ≥ corte (grade fina, todos os mips de uso) fora do polígono. */
function cortados(t: { dados: Uint8Array; lado: number }, p: readonly (readonly [number, number])[], grade = 1024): number {
  let fora = 0;
  for (const n of mipsDoCartao(t).slice(0, CONTORNO_NIVEIS + 1)) {
    for (let j = 0; j <= grade; j++) {
      for (let i = 0; i <= grade; i++) {
        const u = i / grade;
        const v = j / grade;
        if (alfaNoNivel(n, u, v) >= CONTORNO_CORTE - 0.5 / 255 && !dentro(p, u, v)) fora++;
      }
    }
  }
  return fora;
}

describe('cartão ajustado ao contorno', () => {
  const chave = OTIM.cartaoAjustado;
  afterEach(() => {
    OTIM.cartaoAjustado = chave;
  });

  it('mede o vazio: mais da metade do quadrado fica abaixo do corte', () => {
    const t = texturaCartaoPintada();
    let cheio = 0;
    for (let i = 3; i < t.dados.length; i += 4) if (t.dados[i] >= CONTORNO_CORTE * 255) cheio++;
    expect(1 - cheio / (t.lado * t.lado)).toBeGreaterThan(0.5);
  });

  it('de longe o cartão cobre o mesmo que as pinceladas largas: o carpete não raleia', () => {
    mipsDoCartao(texturaCartaoPintada()).slice(0, COBERTURA_DO_CARTAO.length).forEach((n, k) => {
      let passa = 0;
      for (let i = 0; i < 128 * 128; i++) if (alfaNoNivel(n, ((i % 128) + 0.5) / 128, (Math.floor(i / 128) + 0.5) / 128) >= CONTORNO_CORTE) passa++;
      expect(Math.abs(passa / 128 / 128 - COBERTURA_DO_CARTAO[k]), `nível ${k}`).toBeLessThan(0.012);
    });
  });

  it('o contorno gravado contém todo alfa acima do corte do cartão do jogo (mips 0..4, grade 4× mais fina)', () => {
    expect(cortados(texturaCartaoPintada(), CARTAO_CONTORNO)).toBe(0);
    // Convexo, anti-horário, dentro do quadrado, base em v = 0, e 25 % menor.
    expect(areaPoligono(CARTAO_CONTORNO)).toBeGreaterThan(0);
    for (const [u, v] of CARTAO_CONTORNO) {
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(areaPoligono(CARTAO_CONTORNO)).toBeLessThan(0.755);
  });

  it('o gravado é o gerado (arredondado para fora): mesma forma, contém o de agora', () => {
    const gerado = contornoDoCartao(texturaCartaoPintada());
    expect(gerado).toHaveLength(4);
    for (const [u, v] of gerado) expect(dentro(CARTAO_CONTORNO, u, v)).toBe(true);
    expect(areaPoligono(CARTAO_CONTORNO) - areaPoligono(gerado)).toBeLessThan(0.002);
  });

  it('o gerador cobre a textura também com mais vértices', () => {
    const t = texturaCartaoPintada();
    for (const n of [4, 8]) {
      const p = contornoDoCartao(t, { vertices: n });
      expect(p.length).toBeLessThanOrEqual(n);
      expect(cortados(t, p, 512)).toBe(0);
    }
  });

  it('a geometria tem as duas formas; a chave escolhe a faixa do índice a cada desenho', () => {
    const g = geometriaCartao();
    const idx = g.getIndex()!;
    expect(idx.count).toBe(2 * INDICES_CARTAO);
    // A faixa do quadrado é a de antes, índice por índice.
    expect(Array.from(idx.array).slice(0, INDICES_CARTAO)).toEqual([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    // O contorno mora dentro do quadrado de cada plano (mesmo uv → mesma posição afim).
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 8; i < pos.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
      const plano = i < 12 ? 0 : 4;
      // Afim: posição = canto 0 + u·(canto 1 − canto 0) + v·(canto 3 − canto 0).
      for (const eixo of ['getX', 'getY', 'getZ'] as const) {
        const c0 = pos[eixo](plano);
        const esperado = c0 + uv.getX(i) * (pos[eixo](plano + 1) - c0) + uv.getY(i) * (pos[eixo](plano + 3) - c0);
        expect(pos[eixo](i)).toBeCloseTo(esperado, 6);
      }
    }
    const mat = new THREE.MeshBasicMaterial();
    comCartaoAjustado(mat);
    const desenhar = (): void => mat.onBeforeRender(null as never, null as never, null as never, g, null as never, null as never);
    OTIM.cartaoAjustado = false;
    desenhar();
    expect([g.drawRange.start, g.drawRange.count]).toEqual([0, INDICES_CARTAO]);
    OTIM.cartaoAjustado = true;
    desenhar();
    expect([g.drawRange.start, g.drawRange.count]).toEqual([INDICES_CARTAO, INDICES_CARTAO]);
  });
});
