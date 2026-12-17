import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FOLGA_CORPO, PathView, inicioDoPontilhado } from '../src/path_view';
import {
  CHAVE_CAMINHO_SO_DESTINO, COR_CAMINHO, ESTILO_CAMINHO, rotuloModoCaminho, soDestinoInicial,
} from '../src/cor_caminho';

const traco = [{ x: 0, y: 0 }, { x: 300, y: 0 }];
const local = (q: { x: number; y: number }) => ({ x: q.x, z: q.y });

/** Os x (px da sim, aqui = mundo) dos pontos desenhados. */
function xs(v: PathView): number[] {
  const m = new THREE.Matrix4();
  const out: number[] = [];
  for (let i = 0; i < v.dots.count; i++) {
    v.dots.getMatrixAt(i, m);
    out.push(m.elements[12]);
  }
  return out;
}

describe('caminho: o pontilhado começa à frente do corpo (0.1.77)', () => {
  it('um corpo inteiro a partir do centro: meio até o focinho + meio de folga', () => {
    expect(FOLGA_CORPO).toBe(1);
    expect(inicioDoPontilhado(40, 30)).toBe(70);
    // Sem medida do corpo (ou inválida): o começo de antes.
    expect(inicioDoPontilhado(40, 0)).toBe(40);
    expect(inicioDoPontilhado(40, Number.NaN)).toBe(40);
    expect(inicioDoPontilhado(40, -5)).toBe(40);
  });

  it('nenhum ponto cai entre o centro do lobo e meio corpo além do focinho', () => {
    const v = new PathView(new THREE.Scene(), new THREE.Scene());
    const tracoT = 50, corpo = 32;
    v.update(traco, tracoT, local, undefined, corpo);
    const p = xs(v);
    expect(p.length).toBeGreaterThan(5);
    expect(Math.min(...p)).toBeGreaterThanOrEqual(tracoT + corpo - 0.01);
    // e o primeiro ponto vem logo depois da folga (menos de um passo de 9 px)
    expect(Math.min(...p)).toBeLessThan(tracoT + corpo + 9);
  });

  it('segue o tamanho do corpo (fases do E5): lobo maior, folga maior', () => {
    const v = new PathView(new THREE.Scene(), new THREE.Scene());
    v.update(traco, 50, local, undefined, 20);
    const pequeno = Math.min(...xs(v));
    v.update(traco, 50, local, undefined, 60);
    const grande = Math.min(...xs(v));
    expect(grande - pequeno).toBeGreaterThan(30);
  });

  it('perto do destino o último ponto não cai no corpo; o marcador fica', () => {
    const v = new PathView(new THREE.Scene(), new THREE.Scene());
    v.update(traco, 290, local, undefined, 32);
    expect(v.dots.count).toBe(0);
    expect(v.marker.visible).toBe(true);
  });
});

describe('caminho: cor menos saturada (0.1.77); creme A fixo, sem contorno (T1b)', () => {
  /** O ouro saturado de antes do 0.1.77. */
  const ANTIGA = 0xffe066;
  /** Croma (máx − mín dos canais, 0..1). */
  const croma = (hex: number): number => {
    const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    return (Math.max(...c) - Math.min(...c)) / 255;
  };
  /** Luminância relativa (sRGB). */
  const lum = (hex: number): number => {
    const l = (v: number): number => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * l((hex >> 16) & 255) + 0.7152 * l((hex >> 8) & 255) + 0.0722 * l(hex & 255);
  };

  it('o creme A é menos saturado que o ouro antigo', () => {
    expect(COR_CAMINHO).toBe(0xf0e4c2);
    expect(croma(COR_CAMINHO)).toBeLessThan(croma(ANTIGA) * 0.7);
  });

  it('pontos, anel e diamante no creme', () => {
    const v = new PathView(new THREE.Scene(), new THREE.Scene());
    v.update(traco, 0, local);
    const cores = [v.dots, ...v.marker.children].map((o) => ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex());
    expect(cores).toEqual([COR_CAMINHO, COR_CAMINHO, COR_CAMINHO]);
  });

  it('T1b: saíram os botões COR DO CAMINHO e CONTORNO DO CAMINHO', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(html).not.toContain('id="testeCorCaminho"');
    expect(html).not.toContain('id="testeCaminhoContorno"');
  });

  it('sem contorno, o creme contrasta com a grama (≥ 3:1)', () => {
    // Verde médio da grama ao sol nas capturas.
    const grama = 0x4f7a2a;
    expect((lum(COR_CAMINHO) + 0.05) / (lum(grama) + 0.05)).toBeGreaterThan(3);
  });
});

describe('CAMINHO: PONTILHADO / SÓ DESTINO (opção do jogador, 2026-12-17)', () => {
  const antes = { so: ESTILO_CAMINHO.soDestino };
  afterEach(() => {
    ESTILO_CAMINHO.soDestino = antes.so;
  });

  it('padrão PONTILHADO; só o guardado "1" liga SÓ DESTINO; rótulos exatos', () => {
    expect(ESTILO_CAMINHO.soDestino).toBe(false);
    expect(soDestinoInicial(null)).toBe(false);
    expect(soDestinoInicial('0')).toBe(false);
    expect(soDestinoInicial('1')).toBe(true);
    expect(rotuloModoCaminho(false)).toBe('CAMINHO: PONTILHADO');
    expect(rotuloModoCaminho(true)).toBe('CAMINHO: SÓ DESTINO');
    expect(CHAVE_CAMINHO_SO_DESTINO).toMatch(/^galapago-/);
  });

  it('o botão está em CONTROLE E CÂMERA com o rótulo do padrão', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const grupo = html.slice(html.indexOf('<summary>CONTROLE E CÂMERA</summary>'), html.indexOf('</details>', html.indexOf('<summary>CONTROLE E CÂMERA</summary>')));
    expect(grupo).toContain('<button id="caminhoModo">CAMINHO: PONTILHADO</button>');
  });

  it('SÓ DESTINO oculta o pontilhado e mantém o marcador; volta na hora', () => {
    const v = new PathView(new THREE.Scene(), new THREE.Scene());
    ESTILO_CAMINHO.soDestino = true;
    v.update(traco, 0, local);
    expect(v.dots.count).toBe(0);
    expect(v.marker.visible).toBe(true);
    ESTILO_CAMINHO.soDestino = false;
    v.update(traco, 0, local);
    expect(v.dots.count).toBeGreaterThan(5);
  });
});
