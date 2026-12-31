import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { criarSilhueta } from '../src/silhueta_lobo';
import { SEM_OCLUSAO_MONTANHA, chaoTapa, pedraTapa } from '../src/sim/camera3d';
import { pitchSemOclusao } from './apoio/pitch';
import { alturaJogoEm, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { formacoesDaMontanha, formasDaJanela, pedrasAltasDa } from '../src/sim/mapa/formacoes_montanha';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { gigantesDoRelevo } from '../src/sim/mapa/relevo';

/** MA4: o lobo nunca some atrás do relevo: a silhueta acende quando o chão o tapa. */
const GRAU = Math.PI / 180;
afterEach(() => { MONTANHA.ligada = false; });

describe('MA4: o relevo tapa o lobo?', () => {
  it('a câmera olha de yaw 0 (do lado +z): o muro desse lado tapa, o do outro lado e o baixo, não', () => {
    const muro = (de: number, alto: number) => (_x: number, z: number): number => (z > de && z < de + 4 ? alto : 0);
    const p = { x: 0, y: 0.5, z: 0 };
    expect(chaoTapa(muro(2, 12), p, 0, -60 * GRAU)).toBe(true);
    expect(chaoTapa(muro(2, 3), p, 0, -60 * GRAU)).toBe(false);
    expect(chaoTapa(muro(-8, 12), p, 0, -60 * GRAU)).toBe(false);
    expect(chaoTapa(() => 0, p, 1, -60 * GRAU)).toBe(false);
  });

  it('na CÂMERA PRÓXIMA só tapa o que está entre o lobo e a câmera, não o que fica atrás dela', () => {
    const p = { x: 0, y: 0.5, z: 0 }, muro = (de: number) => (_x: number, z: number): number => (z > de && z < de + 4 ? 40 : 0);
    const pedra = (z: number) => [{ x: 0, z, raio: 1, de: 0, ate: 40 }];
    expect([chaoTapa(muro(5), p, 0, -30 * GRAU, 12), chaoTapa(muro(14), p, 0, -30 * GRAU, 12), chaoTapa(muro(14), p, 0, -30 * GRAU)]).toEqual([true, false, true]);
    expect([pedraTapa(pedra(5), p, 0, -30 * GRAU, 12), pedraTapa(pedra(14), p, 0, -30 * GRAU, 12), pedraTapa(pedra(14), p, 0, -30 * GRAU)]).toEqual([true, false, true]);
  });

  // Por faixa de distância: o que custa é a montanha de cada lugar, feita na primeira leitura.
  const PARTES = 4, encosta = new Map<number, { partes: number; tapada: number; olhados: number }>();
  const casos = [42, 7, 1234].flatMap((s) => Array.from({ length: PARTES }, (_, parte) => [s, parte] as const));
  it.each(casos)('semente %i, parte %i: com a encosta de blocos do lado da câmera, em qualquer zoom, ou ela se vê ou a silhueta acende', (s, parte) => {
    MONTANHA.ligada = true;
    const chao = (x: number, z: number): number => alturaJogoEm(x, z, s), m = primeiraMontanha(s);
    let tapada = 0, olhados = 0;
    const some: string[] = [];
    for (let k = (parte * 160) / PARTES; k < ((parte + 1) * 160) / PARTES; k++) {
      // Da coroa do cume à beira da montanha, com a câmera do lado de cima.
      const d = 30 + 1.2 * k, a = k * 2.4, g = { c: Math.cos(a), s: Math.sin(a) }, x = m.x + d * g.c, z = m.z + d * g.s;
      if (inclinacaoJogoEm(x, z, s) > 35) continue;
      const y = chao(x, z), yaw = Math.atan2(-g.c, -g.s);
      for (const zoom of [-23, -35, -51]) {
        const pitch = pitchSemOclusao(chao, { x, y: y + 0.55, z }, yaw, zoom * GRAU, SEM_OCLUSAO_MONTANHA);
        expect(pitch).toBeGreaterThanOrEqual(-74 * GRAU - 1e-9);
        olhados++;
        // No zoom pedido a parede a taparia: a câmera sobe por cima dela, ou a silhueta acende.
        if (chaoTapa(chao, { x, y: y + 0.4, z }, yaw, zoom * GRAU)) tapada++;
        if (chaoTapa(chao, { x, y: y + 0.4, z }, yaw, pitch)) continue;
        // Conta à parte, até a câmera (60 u): nada passa mais de meio u acima do raio.
        for (let d = 0.25; d < 60 * Math.cos(pitch); d += 0.25) {
          if (chao(x - g.c * d, z - g.s * d) > y + 0.4 + Math.tan(-pitch) * d + 0.5) { some.push(`${x.toFixed(0)},${z.toFixed(0)} a ${zoom}°, parede a ${d} u`); break; }
        }
      }
    }
    expect(some).toEqual([]);
    const soma = encosta.get(s) ?? { partes: 0, tapada: 0, olhados: 0 };
    encosta.set(s, { partes: soma.partes + 1, tapada: soma.tapada + tapada, olhados: soma.olhados + olhados });
  });
  it.each([42, 7, 1234])('semente %i: a encosta teve onde olhar, e em algum lugar a parede a taparia', (s) => {
    const { partes, tapada, olhados } = encosta.get(s)!;
    expect(partes).toBe(PARTES);
    expect(olhados).toBeGreaterThan(150);
    expect(tapada).toBeGreaterThan(0);
  });

  it.each([42, 7, 1234])('semente %i: atrás de cada pináculo e de cada arco a silhueta acende; na frente e ao lado, não', (s) => {
    MONTANHA.ligada = true;
    const chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
    for (const f of formacoesDaMontanha(s)) {
      const pedras = pedrasAltasDa(f, chao), y = chao(f.x, f.z) + 0.4;
      // O arco se olha de frente: a viga cruza a vista.
      const yaw = f.tipo === 'arco' ? f.giro : 0.7, d = f.tipo === 'arco' ? 3 : 2, em = (k: number, l = 0): { x: number; y: number; z: number } =>
        ({ x: f.x - k * Math.sin(yaw) + l * Math.cos(yaw), y, z: f.z - k * Math.cos(yaw) - l * Math.sin(yaw) });
      expect(pedraTapa(pedras, em(d), yaw, -51 * GRAU), `${f.tipo} por trás`).toBe(true);
      expect(pedraTapa(pedras, em(-3), yaw, -51 * GRAU), `${f.tipo} pela frente`).toBe(false);
      expect(pedraTapa(pedras, em(d, 6), yaw, -51 * GRAU), `${f.tipo} ao lado`).toBe(false);
    }
  });

  it('a janela só leva as formas da montanha quando a alcança, e nunca com a opção desligada', () => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(42), canto = (v: number): number => Math.floor(v / 16) * 16;
    expect(formasDaJanela(0, 0, 42)).toBeUndefined();
    expect(formasDaJanela(canto(m.x), canto(m.z), 42)?.formacoes).toEqual(formacoesDaMontanha(42));
    // Toda janela as leva, venha do Worker ou da thread principal (o boot).
    expect(gerarJanela(canto(m.x), canto(m.z), 42).montanha?.plano.gigantes).toEqual(gigantesDoRelevo(42));
    MONTANHA.ligada = false;
    expect(formasDaJanela(canto(m.x), canto(m.z), 42)).toBeUndefined();
  });
});

describe('MA4: o desenho da silhueta', () => {
  it('segue o esqueleto do lobo, não grava profundidade nem faz sombra, e só aparece tapada', () => {
    const root = new THREE.Group(), osso = new THREE.Bone(), geo = new THREE.BoxGeometry();
    const n = geo.attributes.position.count;
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
    const pele = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
    pele.add(osso);
    pele.bind(new THREE.Skeleton([osso]));
    root.add(pele);
    const s = criarSilhueta(root), copias = root.children.filter((c) => c.name === 'silhueta_lobo') as THREE.SkinnedMesh[];
    expect(copias).toHaveLength(1);
    const [c] = copias, m = c.material as THREE.MeshBasicMaterial;
    expect(c.skeleton).toBe(pele.skeleton);
    expect(c.geometry).toBe(pele.geometry);
    expect([c.castShadow, m.depthWrite, m.depthFunc, c.visible]).toEqual([false, false, THREE.GreaterDepth, false]);
    const passo = (chao: (x: number, z: number) => number): void => s.atualizar(chao, [], 0, 0, 0, { x: 0, y: 1 }, 0, -60 * GRAU, 1, 0.1);
    passo(() => 0);
    expect(c.visible).toBe(false);
    for (let k = 0; k < 3; k++) passo((_x, z) => (z > 2 ? 20 : 0));
    expect(s.acesa).toBe(1);
    expect(c.visible).toBe(true);
    for (let k = 0; k < 3; k++) passo(() => 0);
    expect(c.visible).toBe(false);
  });
});
