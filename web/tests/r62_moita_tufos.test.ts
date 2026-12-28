import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { ABRE_PASSAGEM, criarSistemaGrama } from '../src/grama_view';
import { Passagem } from '../src/sim/passagem';
import { SOPRO_PONTA_TETO, alturaDoSopro } from '../src/sim/sopro';
import { fasesNoTempo } from '../src/sim/vento_forte';
import { PORTES } from '../src/sim/vento_porte';
import { BEIRA_LADO, texturaBeira } from '../src/grama_textura';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { TOQUES_BOIA } from '../src/sim/boia_rastro';
import { esbeltezDaBeira, pontosBeira, pontosDaBeira } from '../src/sim/grama_caixas';
import {
  ARBUSTO_COM_FLOR, CARTAO_ARBUSTO_FLOR, MOITA_ANEIS, TOM_MOITA_MATA, TUFO_LADO,
  cartoesDaBeira, ladoDoTufo, planoDoPar, tufosDoCartao, type CartaoBeira, type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import { instanciarGrama, prepararCamposGrama } from './apoio/de_uma_vez';
import { Glsl, trecho } from './apoio/glsl';
import { materiaisDaGrama } from './apoio/grama';
import { compilar } from './apoio/shader';

/**
 * R62: a moita de esconder é um domo de tufos de folhas que olham para a
 * câmera. A regra do domo em muitas posições, e o shader contra a conta da
 * simulação (a sombra, a caixa do recorte e o abrigo saem dela).
 */
const moita = (i: number, mais: Partial<PlantaBeira> = {}): PlantaBeira => ({
  tipo: 'arbusto', x: 3 + (i % 12) * 0.83, z: 2 + i * 0.071, escala: 0.7 + (i % 7) * 0.1, giro: i, naAgua: false, nivel: Number.NaN, longe: 1, ...mais,
});
const MOITAS = Array.from({ length: 160 }, (_, i) => moita(i));
const { cima, baixo } = MOITA_ANEIS, TUFOS = cima.tufos + baixo.tufos;
/** O passo do canal b em `x` (o deslocamento do segundo tufo é quantizado). */
const PASSO = 0.06;

describe('R62: a moita em tufos', () => {
  it('é um domo: os tufos de cima perto do eixo, os do pé em volta, e o vão de nenhum rumo passa de meia volta', () => {
    for (const p of MOITAS) {
      const cs = cartoesDaBeira([p]);
      expect(cs.length).toBe(TUFOS / 2);
      const tufos = cs.flatMap(tufosDoCartao).map((t) => ({ ...t, r: Math.hypot(t.x - p.x, t.z - p.z) / p.escala, h: t.altura / p.escala }));
      tufos.forEach((t, i) => {
        const anel = i < cima.tufos ? cima : baixo;
        expect(t.r).toBeGreaterThan(anel.raio[0] - PASSO);
        expect(t.r).toBeLessThan(anel.raio[1] + PASSO);
        expect(t.h).toBeGreaterThan(anel.altura[0] - PASSO);
        // O par misto (um de cima e um do pé) para em `PAR_ALTURA[0]` da altura do primeiro.
        expect(t.h).toBeLessThan(Math.max(anel.altura[1], 0.5 * cima.altura[1]) + PASSO);
        // O rumo sai do pé da moita: é o lado de onde vem a luz do tufo.
        expect(Math.cos(t.rumo - Math.atan2(t.z - p.z, t.x - p.x))).toBeGreaterThan(0.9);
      });
      // O volume: um andar acima do outro, e a moita passa do capim alto e do lombo do lobo.
      const alto = tufos.slice(0, cima.tufos).map((t) => t.h), pe = tufos.slice(cima.tufos).map((t) => t.h);
      expect(Math.min(...alto)).toBeGreaterThan(Math.max(...pe) + 0.1);
      expect(Math.max(...alto) + ladoDoTufo(cs[0].largura, Math.max(...alto) * p.escala) / p.escala / 2).toBeGreaterThan(0.85);
      const rumos = tufos.slice(cima.tufos).map((t) => Math.atan2(t.z - p.z, t.x - p.x)).sort((a, b) => a - b);
      rumos.forEach((a, i) => expect((rumos[i + 1] ?? rumos[0] + 2 * Math.PI) - a).toBeLessThan(Math.PI / 1.5));
    }
  });

  it('de qualquer rumo, os tufos se cobrem até o meio da moita: sem vão para ver quem está dentro', () => {
    for (const p of MOITAS) {
      const tufos = cartoesDaBeira([p]).flatMap((c) => tufosDoCartao(c).map((t) => ({ ...t, r: ladoDoTufo(c.largura, t.altura) / 2 })));
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * 2 * Math.PI, cs = Math.cos(a), sn = Math.sin(a);
        for (const u of [-0.25, 0, 0.25]) for (const h of [0.25, 0.45]) {
          const cobre = tufos.some((t) => Math.hypot((t.x - p.x) * cs + (t.z - p.z) * sn - u * p.escala, t.altura - h * p.escala) < t.r);
          expect(cobre, `rumo ${k}, u ${u}, h ${h}`).toBe(true);
        }
      }
    }
  });

  it('a mata só marca o tom, a mesma moita sai igual, e a fração com flor é a da regra', () => {
    const fora = cartoesDaBeira(MOITAS), mata = cartoesDaBeira(MOITAS.map((p) => ({ ...p, mata: true })));
    expect(mata.map((c) => ({ ...c, tom: 0 }))).toEqual(fora.map((c) => ({ ...c, tom: 0 })));
    mata.forEach((c, i) => expect(c.tom - fora[i].tom).toBeCloseTo(TOM_MOITA_MATA, 9));
    expect(cartoesDaBeira(MOITAS)).toEqual(fora);
    const flor = fora.filter((c) => c.tipo === CARTAO_ARBUSTO_FLOR).length / fora.length;
    expect(Math.abs(flor - ARBUSTO_COM_FLOR)).toBeLessThan(0.12);
    for (const c of fora) expect(c.largura).toBeLessThanOrEqual(TUFO_LADO[1] * 1.3 + 1e-9);
  });
});

it('R62: só o tufo com flor tem flor, amarela e branca', () => {
  const { dados, largura } = texturaBeira();
  const flores = (col: number): number => {
    let n = 0;
    // Amarela ou branca: o vermelho passa do verde, o que folha nenhuma faz.
    for (let y = 0; y < BEIRA_LADO; y++) for (let x = 0; x < BEIRA_LADO; x++) { const k = (y * largura + col * BEIRA_LADO + x) * 4; if (dados[k + 3] === 255 && dados[k] > dados[k + 1] && dados[k] > 180) n++; }
    return n;
  };
  expect(flores(CARTAO_ARBUSTO_FLOR)).toBeGreaterThan(60);
  expect(flores(CARTAO_ARBUSTO_FLOR - 1)).toBe(0);
});

describe('R62: a moita não depende da janela', () => {
  // O segundo tufo pode cair no chunk vizinho: o chão dele é o do mundo, não o da borda do campo.
  it.each([[42, -4, -13], [42, -6, -13], [7, 2, 3]])('semente %i, chunk %i,%i: na borda da janela sai a mesma do meio dela', (s, cx, cz) => {
    const moitas = (chunks: [number, number][]): Map<string, number[]> => {
      const { lote } = gramaDosChunks(chunks, s).find((g) => g.cx === cx && g.cz === cz)!, por = new Map<string, number[]>();
      for (let i = 0; i < lote.beira; i++) if (lote.tonsBeira[i * 3] >= CARTAO_ARBUSTO_FLOR - 1) {
        const m = [...lote.matrizesBeira.slice(i * 16, i * 16 + 16)];
        por.set(`${m[12]},${m[14]},${m[0]}`, m);
      }
      return por;
    };
    const so = moitas([[cx, cz]]), meio = moitas([-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b): [number, number] => [cx + a, cz + b])));
    expect(so.size).toBeGreaterThan(20);
    expect([...so.keys()].sort()).toEqual([...meio.keys()].sort());
    for (const [k, m] of so) m.forEach((v, e) => expect(v, `${k} [${e}]`).toBeCloseTo(meio.get(k)![e], 3));
  });
});

describe('R62: o shader desenha os tufos da simulação', () => {
  const vs = compilar(materiaisDaGrama(criarSistemaGrama({}, superficieJson)).beira).vertexShader;
  const g = new Glsl(`uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition; bool isPerspectiveMatrix(mat4 m) { return m[2][3] == -1.0; } attribute vec3 position, instanceColor; attribute vec2 uv; attribute mat4 instanceMatrix;
    ${vs.slice(0, vs.indexOf('#include <batching_pars_vertex>'))}
    vec4 alvo(float qual) { vec3 transformed = position; ${trecho(vs, 'float beiraCol = 0.0;', '#include')}
      vec4 mvPosition = viewMatrix * instanceMatrix * vec4(transformed, 1.0);
      ${trecho(vs, 'vec2 tufoAbre = vec2(0.0);', 'gl_Position')} }
      if (qual > 2.5) return vec4((vec4(vNormalCima, 0.0) * viewMatrix).xyz, 0.0);
      if (qual > 1.5) return mvPosition;
      if (qual > 0.5) return vec4((vec4(tufoAbre, 0.0, 0.0) * viewMatrix).xyz, vBeiraY);
      return vec4((instanceMatrix * vec4(transformed, 1.0)).xyz, beiraSobra); }`,
  ['USE_INSTANCING', 'USE_INSTANCING_COLOR']);
  g.por({
    modelMatrix: new THREE.Matrix4().elements, cameraPosition: [0, 5, 9], uVentoTime: 0, uVentoDir: [1, 0], uVentoBase: 0, uBeiraCheia: 0, uSemMoitaMata: 0, uQueimaCaixa: [0, 0, 0, 0],
    uRajadas: Array(16).fill(0), uSoproBaixo: Array(40).fill(0), uPassagemCaixa: [0, 0, -1], uBoiaCaixa: [0, 0, 0], uBoiaToques: Array(4 * (TOQUES_BOIA + 1)).fill(0),
    projectionMatrix: new THREE.Matrix4().elements, uChaoOrigem: [0, 0], uChaoTam: [16, 16], tSplat: { em: () => [0, 0, 0, 0] },
    uBrisas: Array(4 * Number(/uniform vec4 uBrisas\[(\d+)\]/.exec(vs)![1])).fill(0),
  });
  const cartao = pontosBeira();
  const VISTAS = [[0, 1, 0.01], [1, 0.8, 0], [-0.6, 0.5, 0.7], [0.2, 0.15, -1]].map(([x, y, z]) => new THREE.Matrix4().lookAt(new THREE.Vector3(x, y, z), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).invert());

  // O lote da grama numa encosta: a matriz é a do jogo.
  const chao = (x: number, z: number): number => 0.18 * x - 0.1 * z;
  const cartoes: CartaoBeira[] = cartoesDaBeira(MOITAS.slice(0, 14));
  const lote = instanciarGrama(prepararCamposGrama(Array.from({ length: 16 }, () => 'g'.repeat(16))), superficieJson, { beira: cartoes, alturaChao: chao });

  it('o centro, o tamanho e a encosta batem, e o tufo aberto cabe na caixa em qualquer câmera', () => {
    expect(lote.beira).toBe(cartoes.length);
    const esperados = cartoes.flatMap((c) => tufosDoCartao(c).map((t) => ({ ...t, lado: ladoDoTufo(c.largura, t.altura) })));
    const pts = new Float64Array(64 * 3);
    for (let i = 0; i < lote.beira; i++) {
      const m = lote.matrizesBeira.slice(i * 16, i * 16 + 16), cor = [...lote.tonsBeira.slice(i * 3, i * 3 + 3)];
      const mat = new THREE.Matrix4().fromArray(m), caixa = new THREE.Box3();
      const n = pontosDaBeira(cor[0], cor[2], esbeltezDaBeira(m, 0), pts);
      for (let k = 0; k < n; k++) caixa.expandByPoint(new THREE.Vector3(pts[k * 3], pts[k * 3 + 1], pts[k * 3 + 2]).applyMatrix4(mat));
      caixa.expandByScalar(1e-3);
      for (const q of [0, 1]) for (const [v, vista] of VISTAS.entries()) {
        let centro = new THREE.Vector3(), lado = 0;
        for (let k = 0; k < 4; k++) {
          const position = cartao.slice((q * 4 + k) * 3, (q * 4 + k) * 3 + 3), uv = [k === 1 || k === 2 ? 1 : 0, position[1]];
          g.por({ position, uv, instanceColor: cor, instanceMatrix: [...m], viewMatrix: vista.elements });
          const abre = new THREE.Vector3(...g.funcao<number[]>('alvo')(1).slice(0, 3) as [number, number, number]);
          centro = new THREE.Vector3(...g.funcao<number[]>('alvo')(0).slice(0, 3) as [number, number, number]);
          lado = abre.length() * Math.SQRT2;
          expect(caixa.containsPoint(centro.clone().add(abre)), `instância ${i}, tufo ${q}, vista ${v}`).toBe(true);
          // Aberto no plano da tela: sem profundidade na vista.
          expect(Math.abs(abre.clone().applyMatrix4(vista).z)).toBeLessThan(1e-4);
        }
        // O lote reordena por balde: acha o tufo pelo pé. O lote finca 2 cm abaixo do chão.
        const t = esperados.find((e) => Math.hypot(e.x - centro.x, e.z - centro.z) < 2e-3 && Math.abs(e.lado - lado) < 2e-3)!;
        expect(t, `instância ${i}, tufo ${q}`).toBeDefined();
        expect(centro.y).toBeCloseTo(chao(t.x, t.z) - 0.02 + t.altura, 2);
      }
    }
  });

  it('na neve, nenhum canto do tufo fica enterrado nem muda de lugar na tela, nas duas câmeras', () => {
    const NEVE = superficieJson.visual.volume.neve_altura, orto = new THREE.OrthographicCamera(-4, 4, 4, -4, 0.1, 50), pers = new THREE.PerspectiveCamera(40, 1, 0.5, 60);
    let enterrados = 0;
    for (const cam of [orto, pers]) {
      cam.position.set(9, 9, 6);
      cam.lookAt(3, 0, 2);
      cam.updateMatrixWorld();
      for (const c of cartoes) for (let k = 0; k < 8; k++) {
        const m = new THREE.Matrix4().makeRotationY(c.giro).scale(new THREE.Vector3(c.largura, c.altura, c.largura)).setPosition(c.x, 0, c.z);
        const position = cartao.slice(k * 3, k * 3 + 3), em = (r: number): THREE.Vector3 => {
          g.por({ position, uv: [k % 4 === 1 || k % 4 === 2 ? 1 : 0, position[1]], instanceColor: [c.tipo, 0.5, c.par!], instanceMatrix: m.elements,
            viewMatrix: cam.matrixWorldInverse.elements, projectionMatrix: cam.projectionMatrix.elements, tSplat: { em: () => [r, 0, 0, 0] } });
          return new THREE.Vector3(...g.funcao<number[]>('alvo')(2).slice(0, 3) as [number, number, number]);
        };
        const seco = em(0), nevado = em(1), alto = (v: THREE.Vector3): number => v.clone().applyMatrix4(cam.matrixWorld).y;
        if (alto(seco) < NEVE) enterrados++;
        else if (alto(seco) > NEVE + 0.1) expect(nevado.distanceTo(seco)).toBeLessThan(1e-6);
        expect(alto(nevado)).toBeGreaterThan(NEVE);
        const [a, b] = [seco, nevado].map((v) => v.clone().applyMatrix4(cam.projectionMatrix));
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1e-4);
        expect(b.z).toBeLessThanOrEqual(a.z + 1e-6);
      }
    }
    expect(enterrados).toBeGreaterThan(40);
    g.por({ tSplat: { em: () => [0, 0, 0, 0] } });
  });

  it('queimada com o capim do lugar, a moita desce e fecha os tufos; na rebrota, volta', () => {
    const c = cartoes[0], m = new THREE.Matrix4().makeRotationY(c.giro).scale(new THREE.Vector3(c.largura, c.altura, c.largura)).setPosition(c.x, 0, c.z);
    for (const k of [0, 4]) {
      const em = (queima: number): { alto: number; abre: number } => {
        g.por({ position: cartao.slice(k * 3, k * 3 + 3), uv: [0, 0], instanceColor: [c.tipo, 0.5, c.par!], instanceMatrix: m.elements, viewMatrix: VISTAS[0].elements,
          uQueimaCaixa: [0, 0, 1 / 16, 1 / 16], tQueima: { em: () => [queima, 0, 0, 0] } });
        return { alto: g.funcao<number[]>('alvo')(0)[1], abre: Math.hypot(...g.funcao<number[]>('alvo')(1).slice(0, 3)) };
      };
      const viva = em(0), meia = em(0.5), toco = em(1);
      for (const q of ['alto', 'abre'] as const) {
        expect(toco[q]).toBeLessThan(0.2 * viva[q]);
        expect(meia[q]).toBeGreaterThan(toco[q]);
        expect(meia[q]).toBeLessThan(viva[q]);
      }
    }
    g.por({ uQueimaCaixa: [0, 0, 0, 0] });
  });

  it('cada tufo finca no próprio chão, também quando o cartão cruza um degrau', () => {
    const degrau = (x: number): number => (x > 7 ? 0.9 : 0);
    const l = instanciarGrama(prepararCamposGrama(Array.from({ length: 16 }, () => 'g'.repeat(16))), superficieJson, { beira: cartoesDaBeira(MOITAS.map((p, i) => ({ ...p, x: 6.6 + (i % 9) * 0.1 }))), alturaChao: degrau });
    let cruzam = 0;
    for (let i = 0; i < l.beira; i++) {
      const m = l.matrizesBeira.slice(i * 16, i * 16 + 16);
      const [a, b] = [0, 4].map((k) => {
        g.por({ position: cartao.slice(k * 3, k * 3 + 3), uv: [0, 0], instanceColor: [...l.tonsBeira.slice(i * 3, i * 3 + 3)], instanceMatrix: [...m], viewMatrix: VISTAS[0].elements });
        return g.funcao<number[]>('alvo')(0);
      });
      const alt = planoDoPar(l.tonsBeira[i * 3 + 2]).alt;
      expect(a[1]).toBeCloseTo(degrau(a[0]) - 0.02 + m[5], 3);
      expect(b[1]).toBeCloseTo(degrau(b[0]) - 0.02 + m[5] * alt, 3);
      if (degrau(a[0]) !== degrau(b[0])) cruzam++;
    }
    expect(cruzam).toBeGreaterThan(20);
  });

  it('cada tufo recebe a luz do lado da moita em que está, a sombra se lê no canto aberto, e os tufos não saem carimbados', () => {
    const rumos: number[] = [];
    for (const p of MOITAS.slice(0, 40)) for (const c of cartoesDaBeira([p])) for (const k of [0, 4]) {
      const m = new THREE.Matrix4().makeRotationY(c.giro).scale(new THREE.Vector3(c.largura, c.altura, c.largura)).setPosition(c.x, 0, c.z);
      g.por({ position: cartao.slice(k * 3, k * 3 + 3), uv: [0, 0], instanceColor: [c.tipo, 0.5, c.par!], instanceMatrix: m.elements, viewMatrix: VISTAS[2].elements });
      const luz = g.funcao<number[]>('alvo')(3), t = tufosDoCartao(c)[k / 4], abre = new THREE.Vector3(...g.funcao<number[]>('alvo')(1).slice(0, 3) as [number, number, number]).applyMatrix4(VISTAS[2]);
      // No pé o tufo está fora do eixo: a luz horizontal aponta para fora; e sempre para cima.
      if (t.altura / p.escala < 0.4) expect(luz[0] * (t.x - p.x) + luz[2] * (t.z - p.z), `${c.x}, ${k}`).toBeGreaterThan(0.5 * Math.hypot(t.x - p.x, t.z - p.z) * Math.hypot(luz[0], luz[2]));
      expect(luz[1]).toBeGreaterThan(0.2);
      rumos.push(Math.atan2(abre.y, abre.x));
    }
    expect(Math.max(...rumos) - Math.min(...rumos)).toBeGreaterThan(0.8);
    expect(vs).toContain('worldPosition.xyz += (vec4(tufoAbre, 0.0, 0.0) * viewMatrix).xyz;');
  });

  it('andando pela moita os tufos abrem, sem pular de lado quando ela cruza um, e cabem na folga do recorte', () => {
    const perto = MOITAS.filter((p) => p.escala > 0.95 && p.escala < 1.05).slice(0, 5);
    let maior = 0, salto = 0, sobe = 0;
    for (const p of perto) for (const c of cartoesDaBeira([p])) {
      const m = new THREE.Matrix4().makeRotationY(c.giro).scale(new THREE.Vector3(c.largura, c.altura, c.largura)).setPosition(c.x, 0, c.z);
      // Numa encosta de 0,6: o tufo abre de lado, sem subir nem descer.
      m.elements[1] = 0.6 * m.elements[0];
      m.elements[9] = 0.6 * m.elements[8];
      for (const k of [0, 4]) {
        g.por({ position: cartao.slice(k * 3, k * 3 + 3), uv: [0, 0], instanceColor: [c.tipo, 0.5, c.par!], instanceMatrix: m.elements, uPassagemCaixa: [0, 0, -1] });
        const parado = g.funcao<number[]>('alvo')(0), tufo = tufosDoCartao(c)[k / 4];
        const passada = new Passagem();
        let antes = [0, 0];
        // Reto pelo centro do tufo, a 2 u/s.
        for (let q = 0; q <= 90; q++) {
          passada.atualizar(q / 60, tufo.x - 1.5 + q / 30, tufo.z + 0.02, true);
          g.por({ uPassagem: passada.dados, uPassagemCaixa: passada.caixa, uPassagemGrupos: passada.grupos });
          const v = g.funcao<number[]>('alvo')(0), d = [v[0] - parado[0], v[2] - parado[2]];
          salto = Math.max(salto, Math.hypot(d[0] - antes[0], d[1] - antes[1]));
          maior = Math.max(maior, Math.hypot(d[0], d[1]));
          sobe = Math.max(sobe, Math.abs(v[1] - parado[1]));
          antes = d;
        }
      }
    }
    g.por({ uPassagemCaixa: [0, 0, -1] });
    expect(maior).toBeGreaterThan(0.03);
    // Menos que a folga do recorte e que o que descobriria quem está dentro.
    expect(maior).toBeLessThan(0.7 * ABRE_PASSAGEM.arbusto);
    expect(sobe).toBeLessThan(1e-3);
    expect(salto).toBeLessThan(0.03);
  });

  it('o vento e o sopro balançam o tufo inteiro, mais o do alto, dentro da folga do recorte', () => {
    const anda = (c: CartaoBeira, k: number, forca: number, sopro: number[], t: number): number => {
      const m = new THREE.Matrix4().makeRotationY(c.giro).scale(new THREE.Vector3(c.largura, c.altura, c.largura)).setPosition(c.x, 0, c.z);
      const em = (u: Record<string, number | number[]>): number[] => { g.por({ position: cartao.slice(k * 3, k * 3 + 3), uv: [0, 0], instanceColor: [c.tipo, 0.5, c.par!], instanceMatrix: m.elements, ...u }); return g.funcao<number[]>('alvo')(0); };
      const parado = em({ uVentoBase: 0, uSoproBaixo: Array(40).fill(0) }), v = em({ uVentoBase: forca, uVentoTime: t, uSoproBaixo: sopro, uForteRef: [0, 0], uForteFases: fasesNoTempo(t) });
      em({ uVentoBase: 0, uSoproBaixo: Array(40).fill(0) });
      return Math.hypot(v[0] - parado[0], v[2] - parado[2]);
    };
    const nada = Array(40).fill(0), uma = cartoesDaBeira([moita(3)]);
    const pior = (c: CartaoBeira, k: number): number => Math.max(...[0, 0.4, 0.9, 1.7, 2.6].map((t) => anda(c, k, 2.2, nada, t)));
    const alto = pior(uma[0], 0), pe = pior(uma[3], 0);
    expect(alto).toBeGreaterThan(0.02);
    expect(alto).toBeGreaterThan(1.5 * pe);
    for (const c of uma) for (const k of [0, 4]) {
      expect(pior(c, k)).toBeLessThanOrEqual(PORTES.arbusto.teto);
      // Um sopro bem mais forte que o do pulo: o tufo não passa do teto da própria altura (a `folgaDoSopro`).
      const s = anda(c, k, 0, [c.x - 1, c.z, c.x + 1, c.z + 0.3, 0.5, 40, 5.5, 0, ...Array(32).fill(0)], 0);
      expect(s).toBeLessThanOrEqual(SOPRO_PONTA_TETO * alturaDoSopro(tufosDoCartao(c)[k / 4].altura) + 1e-6);
      if (k === 0 && c === uma[0]) expect(s).toBeGreaterThan(0.1);
    }
  });

  it('a etapa da medição tira só a moita da mata, com os dois tufos fechados', () => {
    const { x, z, giro, largura, altura, tipo, par } = cartoes[0];
    const m = new THREE.Matrix4().makeRotationY(giro).scale(new THREE.Vector3(largura, altura, largura)).setPosition(x, 0, z);
    for (const mata of [0, TOM_MOITA_MATA]) for (const q of [0, 4]) {
      g.por({ uSemMoitaMata: 1, position: cartao.slice(q * 3, q * 3 + 3), uv: [0, 0], instanceColor: [tipo, 0.5 + mata, par!], instanceMatrix: m.elements, viewMatrix: VISTAS[0].elements });
      expect(Math.hypot(...g.funcao<number[]>('alvo')(1).slice(0, 3)) > 0).toBe(mata === 0);
    }
    g.por({ uSemMoitaMata: 0 });
  });
});
