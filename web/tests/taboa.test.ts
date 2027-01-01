import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { FloraTipada } from '../src/sim/flora_plano';
import { atributoFronde, FORMAS_FLORA } from '../src/flora_vento';
import { comFrondes } from '../src/flora_detalhada';
import { aplicarFolhaRecortada } from '../src/folha_recortada';
import { raioDeRecorte } from '../src/recorte_flora';
import { malhasDaBeira } from '../src/sim/beira_malha';
import { FORMAS_DA_FOLHA, abrirLugar } from '../src/sim/lugar_folha';
import { JUNCO_HASTE } from '../src/grama_textura';
import { CARTAO_JUNCO, JUNCO_LARGURA, cartoesDaBeira } from '../src/sim/mapa/beira_plantas';
import { Passagem } from '../src/sim/passagem';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { Glsl, trecho } from './apoio/glsl';
import { plantasPerto } from './apoio/margem';
import { compilar } from './apoio/shader';
import { dist, noMundo, planta, type Empurra, type Instancia, type V3 } from './apoio/planta';

/** R59 e R60 — a taboa na proporção do junco, e cada folha e haste que se afasta inteira pelo pé. */

const MALHAS = Object.entries(malhasDaBeira());
const TOPO = (v: readonly number[]): number => v.reduce((m, y, i) => (i % 3 === 1 ? Math.max(m, y) : m), 0);
/** A haste mais alta do cartão do junco chega a ~0,95 dele (`grama_textura`: 122 de 128 px). */
const HASTE_NO_CARTAO = 0.95;
const mediana = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1];

describe('a taboa do tamanho do junco', () => {
  it('em quatro sementes, a ponta passa pouco do junco mais alto em volta', () => {
    const razoes: number[] = [];
    for (const [s, x, z] of [[42, 182, 218], [7, -300, 200], [2026, 0, 0], [99, 131, 190]] as const) {
      const perto = plantasPerto(s, [x, z], 40);
      const juncos = cartoesDaBeira(perto).filter((c) => c.tipo === CARTAO_JUNCO);
      const daqui: number[] = [];
      for (const t of perto.filter((p) => p.tipo === 'taboa')) {
        const volta = juncos.filter((c) => Math.hypot(c.x - t.x, c.z - t.z) < 2).map((c) => c.altura).sort((a, b) => a - b);
        // O junco alto de perto: o de 90% (o mais alto de todos é um sorteio só).
        if (volta.length >= 10) for (const [, m] of MALHAS) daqui.push((TOPO(m.v) * t.escala) / (volta[Math.floor(volta.length * 0.9)] * HASTE_NO_CARTAO));
      }
      expect(daqui.length, `semente ${s}`).toBeGreaterThan(3);
      razoes.push(mediana(daqui));
    }
    process.stdout.write(`R59 taboa ÷ junco alto: ${razoes.map((r) => r.toFixed(2)).join(' ')}\n`);
    for (const r of razoes) {
      expect(r).toBeGreaterThan(0.98);
      expect(r).toBeLessThan(1.25);
    }
  });
});

const taboa = planta('taboa', FORMAS_FLORA.taboa);
const PE: V3 = [3.2, 1.7, -2.4];
const INSTANCIAS: Instancia[] = [{ pe: PE, giro: 0.7, lado: 1, alto: 1 }, { pe: PE, giro: 2.9, lado: 1.2, alto: 1.3 }, { pe: PE, giro: 5.1, lado: 0.8, alto: 0.8 }];
/** O animal parado a (dx, dz) do pé. */
function animal(dx: number, dz: number): Passagem {
  const p = new Passagem();
  p.atualizar(1, PE[0] + dx, PE[2] + dz, true);
  return p;
}
/** Um sopro de força `f` ao lado da planta, no pico da dobra. */
const sopro = (f: number): number[] => [PE[0] - 0.6, PE[2] - 1, PE[0] - 0.6, PE[2] + 1, 0.3, f, 6, 0];

/** Cada vértice de uma malha: o ponto, o grupo e o `aFronde`. */
function pontos(m: (typeof MALHAS)[number][1]): { p: V3; g: number; fronde: number[] }[] {
  const a = atributoFronde(m);
  return Array.from({ length: m.c.length }, (_, i) => ({
    p: [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]], g: m.fr[Math.floor(i / 3)], fronde: [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)],
  }));
}

describe('a folha', () => {
  it('não passa de ~2 hastes do junco de largura', () => {
    // A haste do junco: ~7 px de 128 no cartão de ~0,53 u (`JUNCO_HASTE`, `JUNCO_LARGURA`).
    const junco = ((JUNCO_HASTE[0] + JUNCO_HASTE[1]) / 2 / 128) * ((JUNCO_LARGURA[0] + JUNCO_LARGURA[1]) / 2);
    for (const [nome, m] of MALHAS) for (let t = 0; t < m.tri; t++) {
      // O pé da folha: os dois primeiros vértices do primeiro triângulo dela.
      if (m.c[t * 3] !== '#46602f' || m.c[t * 3 + 1] !== '#46602f' || m.v[t * 9 + 1] > 0.01) continue;
      expect(Math.hypot(m.v[t * 9] - m.v[t * 9 + 3], m.v[t * 9 + 2] - m.v[t * 9 + 5]) / junco, nome).toBeLessThan(2.2);
    }
  });
});

/** O maior ângulo (graus) entre um trecho e o seguinte de uma linha de pontos. */
function maiorQuina(linha: readonly V3[]): number {
  let pior = 0;
  for (let i = 1; i + 1 < linha.length; i++) {
    const a = linha[i].map((x, e) => x - linha[i - 1][e]), b = linha[i + 1].map((x, e) => x - linha[i][e]);
    pior = Math.max(pior, (Math.acos(Math.min(1, a.reduce((t, x, e) => t + x * b[e], 0) / (Math.hypot(...a) * Math.hypot(...b)))) * 180) / Math.PI);
  }
  return pior;
}

describe('o desenho macio', () => {
  it('a folha verga em arco, sem cotovelo, e o pixel corta o contorno dela', () => {
    for (const [nome, m] of MALHAS) for (let g = 0; g < m.frondes.length; g++) {
      const tris = m.fr.flatMap((x, k) => (x === g ? [k] : []));
      if (tris.some((k) => m.c[k * 3] === '#4a3020')) continue;
      // Um ponto por altura: o meio das duas beiras.
      const juntas = new Map<number, V3[]>();
      for (const k of tris) for (let v = k * 3; v < k * 3 + 3; v++) {
        const { forma, t } = abrirLugar(m.fo[v]);
        expect(FORMAS_DA_FOLHA[forma - 1], nome).toBe('fita');
        juntas.set(t, [...(juntas.get(t) ?? []), [m.v[v * 3], m.v[v * 3 + 1], m.v[v * 3 + 2]]]);
      }
      expect([Math.min(...juntas.keys()), Math.max(...juntas.keys())]).toEqual([0, 1]);
      const linha = [...juntas].sort((a, b) => a[0] - b[0]).map(([, ps]): V3 => {
        const soma = (e: number): number => (Math.min(...ps.map((p) => p[e])) + Math.max(...ps.map((p) => p[e]))) / 2;
        return [soma(0), soma(1), soma(2)];
      });
      expect(maiorQuina(linha), `${nome} folha ${g}`).toBeLessThan(13);
    }
  });

  it('a haste verga num arco só', () => {
    for (const [nome, m] of MALHAS) for (const g of new Set(m.fr.filter((_, t) => m.c[t * 3] === '#4a3020'))) {
      // O eixo da haste em cada altura: o meio do anel.
      const eixo = (cor: string): V3 => {
        const ps = m.c.flatMap((c, k) => (c === cor && m.fr[Math.floor(k / 3)] === g ? [[m.v[k * 3], m.v[k * 3 + 1], m.v[k * 3 + 2]] as V3] : []));
        const unicos = [...new Map(ps.map((p) => [p.map((x) => x.toFixed(5)).join(), p])).values()];
        return [0, 1, 2].map((e) => unicos.reduce((t, p) => t + p[e], 0) / unicos.length) as V3;
      };
      const pe = eixo('#4d6533'), alto = eixo('#6d7f45'), ponta = eixo('#9a8a60');
      const pende = (a: V3, b: V3): number => Math.hypot(b[0] - a[0], b[2] - a[2]) / (b[1] - a[1]);
      // Mais deitada no alto do que na haste inteira: reta, as duas seriam iguais.
      expect(pende(alto, ponta) / pende(pe, alto), nome).toBeGreaterThan(1.5);
    }
  });

  it('na tela: a folha leva o recorte, a haste leva a cor da folha sem ser cortada, e nada redondo mostra faceta', () => {
    const sistema = criarFloraDeTeste(floraDoJogo());
    const cena = sistema.montarPreparada({
      grupos: MALHAS.map(([malha], inicio) => ({ malha, tipo: 'beira' as const, sombra: false, inicio, quantidade: 1 })),
      matrizes: new Float32Array(MALHAS.length * 16), cores: new Float32Array(MALHAS.length * 3), curvas: new Float32Array(MALHAS.length * 4), frutos: new Float32Array(0),
      arvores: 0, subBosque: 0, contagens: {} as FloraTipada['contagens'], malhas: MALHAS.map(([nome]) => nome), triangulos: 0,
    });
    const mat = new THREE.MeshLambertMaterial();
    aplicarFolhaRecortada(mat);
    const contorno = new Glsl(trecho(compilar(mat).fragmentShader, 'float folhaContorno(', '#define LAMBERT')).funcao('folhaContorno');
    const fita = FORMAS_DA_FOLHA.indexOf('fita') + 1, redondas = ['#4a3020', '#5a3a26', '#4d6533', '#6d7f45', '#7a6a48', '#9a8a60'];
    for (const [nome, m] of MALHAS) {
      const geo = (cena.grupo.children as THREE.Mesh[]).find((x) => x.name.endsWith(nome))!.geometry, n = geo.getAttribute('normal'), p = geo.getAttribute('position'), a = geo.getAttribute('aFolha');
      const lugar = new Map<string, number>();
      let naHaste = 0, naBeira = 0;
      for (let v = 0; v < p.count; v++) {
        // A tela troca dois vértices de cada triângulo: o da malha é o do mesmo lugar.
        const t = v - (v % 3), longe = [t, t + 1, t + 2].map((k) => Math.hypot(m.v[k * 3] - p.getX(v), m.v[k * 3 + 1] - p.getY(v), m.v[k * 3 + 2] - p.getZ(v)));
        const k = t + longe.indexOf(Math.min(...longe)), cor = m.c[k], lado = Math.abs((a.getY(v) / 255) * 2 - 1);
        const verde = m.c.slice(t, t + 3).includes('#4d6533') || m.c.slice(t, t + 3).includes('#6d7f45');
        if (verde) {
          naHaste++;
          expect(a.getZ(v), nome).toBe(fita);
          expect(lado, nome).toBeLessThan(contorno(a.getX(v) / 255, fita, 1) / 2);
        } else if (!redondas.includes(cor)) {
          expect(a.getZ(v), nome).toBe(fita);
          if (lado > 0.99) naBeira++;
        } else expect(a.getZ(v), nome).toBe(0);
        if (!verde && !redondas.includes(cor)) continue;
        const chave = `${verde}${[p.getX(v), p.getY(v), p.getZ(v)].map((x) => x.toFixed(4)).join()}`, outro = lugar.get(chave) ?? v;
        lugar.set(chave, outro);
        expect(n.getX(v) * n.getX(outro) + n.getY(v) * n.getY(outro) + n.getZ(v) * n.getZ(outro), `${nome} ${cor}`).toBeGreaterThan(0.98);
      }
      expect(naHaste).toBeGreaterThan(30);
      expect(naBeira).toBeGreaterThan(200);
    }
    // A fita afina até o alto, mas pouco: a 3/4 segue com mais da metade da largura do pé.
    const afina = contorno(0.75, fita, 1) / contorno(0.15, fita, 1);
    expect(afina).toBeGreaterThan(0.5);
    expect(afina).toBeLessThan(0.75);
    sistema.descartar();
  });
});

describe('a taboa se afasta por haste, sem deformar', () => {
  it('cada folha e cada haste com a espiga é um grupo, e a flora manda o grupo ao shader', () => {
    for (const [nome, m] of MALHAS) {
      expect(comFrondes(nome)).toBe(true);
      const grupos = new Set(m.fr);
      expect(grupos.size).toBe(m.frondes.length);
      expect(m.fr).toHaveLength(m.tri);
      const espigas = new Set(m.fr.filter((_, t) => m.c[t * 3] === '#4a3020'));
      expect(espigas.size).toBeGreaterThan(0);
      for (const g of grupos) {
        // Uma folha (10 triângulos) ou uma haste com a espiga e a ponta (63), nunca duas juntas.
        expect(m.fr.filter((x) => x === g).length, `${nome} grupo ${g}`).toBe(espigas.has(g) ? 63 : 10);
        const deste = pontos(m).filter((q) => q.g === g), ys = deste.map((q) => q.p[1]);
        // O centro que vai ao shader é a média dos vértices do grupo.
        for (let e = 0; e < 3; e++) expect(deste.reduce((s, q) => s + q.p[e], 0) / deste.length).toBeCloseTo(m.frondes[g][e], 5);
        // A ponta fina nasce por dentro do alto da espiga, e a haste acaba por dentro do pé dela: sem vão.
        const cor = (c: string): number[] => m.c.flatMap((x, k) => (x === c && m.fr[Math.floor(k / 3)] === g ? [m.v[k * 3 + 1]] : []));
        if (espigas.has(g)) {
          expect(Math.min(...cor('#7a6a48'))).toBeLessThan(Math.max(...cor('#5a3a26')) - 0.005);
          expect(Math.max(...cor('#6d7f45'))).toBeGreaterThan(Math.min(...cor('#4a3020')) + 0.005);
        }
        // Todo grupo nasce no chão e sobe: nem folha partida, nem espiga solta.
        expect(Math.min(...ys)).toBeLessThan(0.01);
        expect(Math.max(...ys)).toBeGreaterThan(0.6);
      }
    }
  });

  it.each([['ao lado', 0.35, 0.1], ['do outro lado', -0.2, -0.3], ['em cima', 0.02, 0.01]] as const)('animal %s: nenhuma distância muda dentro da haste, e a ponta se afasta dele', (_n, dx, dz) => {
    const v = taboa({ passada: animal(dx, dz) });
    for (const i of INSTANCIAS) for (const [nome, m] of MALHAS) {
      const todos = pontos(m);
      let foge = 0;
      for (let g = 0; g < m.frondes.length; g++) {
        const deste = todos.filter((q) => q.g === g);
        const antes = deste.map((q) => noMundo(q.p, i)), depois = deste.map((q) => v(q.p, q.fronde, i));
        for (let k = 0; k < deste.length; k++) {
          expect(Math.abs(dist(depois[k], PE) - dist(antes[k], PE)), nome).toBeLessThan(1e-3);
          for (let j = 0; j < k; j += 5) expect(Math.abs(dist(depois[k], depois[j]) - dist(antes[k], antes[j])), nome).toBeLessThan(1e-3);
        }
        const topo = antes.reduce((t, p, k) => (p[1] > antes[t][1] ? k : t), 0);
        foge += ((depois[topo][0] - antes[topo][0]) * -dx + (depois[topo][2] - antes[topo][2]) * -dz) / Math.hypot(dx, dz) / m.frondes.length;
      }
      if (Math.hypot(dx, dz) > 0.1) expect(foge, nome).toBeGreaterThan(0.2);
    }
  });

  it('o animal que cruza o pé não joga a haste de um lado para o outro num quadro', () => {
    let maior = 0, anda = 0;
    for (const [, m] of MALHAS) for (const lado of [0.02, 0.1, 0.3]) for (const veloz of [1.5, 4]) {
      const p = new Passagem(), i = INSTANCIAS[0], todos = pontos(m);
      const topos = m.frondes.map((_, g) => todos.filter((q) => q.g === g).reduce((t, q) => (q.p[1] > t.p[1] ? q : t)));
      const antes = topos.map((q) => noMundo(q.p, i));
      let ontem: V3[] = antes;
      for (let k = 0; -1.2 + (k * veloz) / 60 < 1.2; k++) {
        p.atualizar(1 + k / 60, PE[0] - 1.2 + (k * veloz) / 60, PE[2] + lado, true);
        const v = taboa({ passada: p }), hoje = topos.map((q) => v(q.p, q.fronde, i));
        hoje.forEach((h, t) => { maior = Math.max(maior, dist(h, ontem[t])); anda = Math.max(anda, dist(h, antes[t])); });
        ontem = hoje;
      }
    }
    process.stdout.write(`R60 ponta: ${maior.toFixed(2)} u no pior quadro, ${anda.toFixed(2)} u no total\n`);
    expect(anda).toBeGreaterThan(0.35);
    expect(anda).toBeLessThan(0.65);
    expect(maior).toBeLessThan(0.2);
  }, 60_000);

  it('no vento e no sopro do pulo a espiga mantém a forma', () => {
    for (const e of [{ forca: 2.4 }, { sopro: sopro(1.5) }] as Empurra[]) {
      const v = taboa(e);
      let anda = 0;
      for (const i of INSTANCIAS) for (const [nome, m] of MALHAS) {
        const espiga = pontos(m).filter((_, k) => m.c[k] === '#4a3020');
        const antes = espiga.map((q) => noMundo(q.p, i)), depois = espiga.map((q) => v(q.p, q.fronde, i));
        for (let k = 1; k < espiga.length; k++) {
          if (espiga[k].g !== espiga[0].g) continue;
          expect(Math.abs(dist(depois[k], depois[0]) - dist(antes[k], antes[0])), nome).toBeLessThan(0.015);
          anda = Math.max(anda, dist(depois[k], antes[k]));
        }
      }
      expect(anda).toBeGreaterThan(0.1);
    }
  });

  it('com o animal, a tempestade e o sopro juntos, nada sai da esfera do recorte de tela', () => {
    for (const [dx, dz] of [[0.3, 0.2], [-0.35, 0], [0, 0.4]]) {
      const v = taboa({ passada: animal(dx, dz), sopro: sopro(3), forca: 2.4 });
      for (const i of INSTANCIAS) for (const [nome, m] of MALHAS) {
        const alto = TOPO(m.v), centro = noMundo([0, alto / 2, 0], i), todos = pontos(m);
        const raio = raioDeRecorte('beira', Math.max(...todos.map((q) => dist(noMundo(q.p, i), centro))), i.alto);
        for (const q of todos) expect(dist(v(q.p, q.fronde, i), centro), nome).toBeLessThan(raio);
      }
    }
  });
});
