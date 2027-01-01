import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { materialAguaRasa } from '../src/agua_relevo_view';
import { FORMA_PEDRA, PERFIL_TRONCO, cortar, pedacosDoTronco } from '../src/sim/agua_corte';
import type { Capsula } from '../src/sim/agua_esteira';
import { obstaculosNaAgua, obstaculosNoCorte, type ObstaculoAgua } from '../src/sim/agua_fluidez';
import { ANTIGAS, antigaInteira } from '../src/sim/arvore_antiga';
import { formaDaCaida, recenteInteira, troncoDaCaida, vetorNoMundo } from '../src/sim/arvore_deitada';
import { medidaDaCaida } from '../src/sim/flora_plano';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { FOLGA_LAMA_AGUA, aguaSobeNaLama, lerVolume } from '../src/sim/relevo';
import type { V3 } from '../src/sim/v3';
import { floraDoJogo } from './apoio/flora';
import { espumaMedia, obstaculoNaAgua } from './apoio/obstaculo_agua';
import { FONTE_MINIMO_AGUA, compilar } from './apoio/shader';

/** B92: a espuma, o contorno e o V só onde a água corta a madeira e a pedra; no trecho afundado, nada. */

MONTANHA.ligada = true;
const MALHAS = floraDoJogo().meshes as unknown as Record<string, { v: ArrayLike<number> }>;
MONTANHA.ligada = false;
const { fragmentShader: FRAG, vertexShader: VERT } = compilar(materialAguaRasa(undefined, { fixa: true }), FONTE_MINIMO_AGUA);

/** Onde os triângulos da malha (no mundo de `em`) cruzam o plano `n · p = d`. */
function corte(v: ArrayLike<number>, em: (p: V3) => V3, eixo: 0 | 1, valor: number): [V3, V3][] {
  const out: [V3, V3][] = [];
  for (let t = 0; t + 8 < v.length; t += 9) {
    const p = [0, 3, 6].map((k) => em([v[t + k], v[t + k + 1], v[t + k + 2]])), c: V3[] = [];
    for (let e = 0; e < 3; e++) {
      const a = p[e], b = p[(e + 1) % 3], da = a[eixo] - valor, db = b[eixo] - valor;
      if (da * db < 0) c.push([0, 1, 2].map((i) => a[i] + ((b[i] - a[i]) * da) / (da - db)) as V3);
    }
    if (c.length === 2) out.push([c[0], c[1]]);
  }
  return out;
}
const igual = (p: V3): V3 => p;
const meio = (l: number[]): number => (Math.min(...l) + Math.max(...l)) / 2;
const meia = (l: number[]): number => (Math.max(...l) - Math.min(...l)) / 2;

/** A distância de (x, z) ao corte. */
function longe(segs: readonly [V3, V3][], x: number, z: number): number {
  return Math.min(...segs.map(([a, b]) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], l = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / l));
    return Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t);
  }));
}
/** Pontos dos dois lados da cápsula, com a marca de cada um. */
function lados(c: Capsula): [number, number, number][] {
  const L = Math.hypot(c.bx - c.ax, c.bz - c.az) || 1, ux = (c.bx - c.ax) / L, uz = (c.bz - c.az) / L;
  return Array.from({ length: 42 }, (_, i) => {
    const t = (i >> 1) / 20, r = (c.r + ((c.rb ?? c.r) - c.r) * t) * (i % 2 ? 1 : -1);
    return [c.ax + (c.bx - c.ax) * t - uz * r, c.az + (c.bz - c.az) * t + ux * r, (c.ma ?? 1) + ((c.mb ?? 1) - (c.ma ?? 1)) * t];
  });
}
const VOLUME = lerVolume({});
const ESPECIES = Object.keys(MALHAS).filter((n) => /^Troncos_(?!caidos)[A-Za-z]+_0$/.test(n));
/** As antigas feitas da árvore de cada espécie (RT5b). */
const DA_ESPECIE = ESPECIES.flatMap((t) => Object.keys(ANTIGAS).map((f) => `${f}@${t}`));
for (const n of DA_ESPECIE) MALHAS[n] = antigaInteira(formaDaCaida(n), MALHAS[troncoDaCaida(n)!] as Parameters<typeof antigaInteira>[1]);
const CAIDOS = [...Object.keys(PERFIL_TRONCO), ...DA_ESPECIE];
const lago = (): unknown => ({ nivel: 0 });
const tronco = (malha: string, y: number, desce: number, s = 1) => ({ tipo: 'tronco_caido', malha, x: 0, z: 0, y, giro: 0.4, escala: [s, s, s], inclina: [desce, Math.cos(0.4), -Math.sin(0.4)] });

describe('o corte é o da malha desenhada', () => {
  it('o fuste de PERFIL_TRONCO segue o eixo e o raio de cada tronco caído', () => {
    expect(Object.keys(MALHAS).filter((n) => n.startsWith('Troncos_caidos') && !n.includes('@')).sort()).toEqual(Object.keys(PERFIL_TRONCO).sort());
    expect(DA_ESPECIE.length).toBeGreaterThan(5);
    for (const nome of CAIDOS) for (const p of pedacosDoTronco(nome)) {
      const erros: number[] = [];
      for (let i = 1; i < 20; i++) {
        const x = p[0][0] + ((p[p.length - 1][0] - p[0][0]) * i) / 20, k = p.findIndex((q) => q[0] >= x), f = (x - p[k - 1][0]) / (p[k][0] - p[k - 1][0]);
        const [, y, z, r] = p[k].map((b, c) => p[k - 1][c] + (b - p[k - 1][c]) * f);
        const pts = corte(MALHAS[nome].v, igual, 0, x).flat();
        // Só o fuste: os galhos e as raízes saem para longe do eixo.
        const fuste = pts.filter((q) => Math.hypot(q[1] - y, q[2] - z) < r + 0.07);
        const ys = fuste.map((q) => q[1]), zs = fuste.map((q) => q[2]);
        erros.push(Math.max(Math.abs(meio(ys) - y), Math.abs(meio(zs) - z), Math.abs(meia(ys) - r)));
      }
      // A mediana e quase todos os pontos: onde um galho nasce, o corte engorda.
      erros.sort((a, b) => a - b);
      expect(erros[9], nome).toBeLessThan(0.035);
      expect(erros[15], nome).toBeLessThan(0.08);
    }
  });

  it('a recente feita da árvore da espécie também: o eixo do corte passa dentro do tronco dela', () => {
    const asset = floraDoJogo();
    for (const t of ESPECIES) {
      const { v } = recenteInteira(asset.meshes[t], medidaDaCaida(asset, t)!), [p] = pedacosDoTronco(`Troncos_caidos_recente_0@${t}`);
      for (const x of [0.8, 1.4, 2, 2.6]) {
        const f = x / p[1][0], y = p[0][1] + (p[1][1] - p[0][1]) * f;
        const zs = corte(v, igual, 0, x).flat().filter((q) => Math.hypot(q[1] - y, q[2]) < 0.35).map((q) => q[2]);
        expect(Math.abs(meio(zs) - p[0][2] - (p[1][2] - p[0][2]) * f), `${t} ${x}`).toBeLessThan(0.16);
      }
    }
  });

  it('FORMA_PEDRA tem a altura e a pegada de cada pedra que a água corta', () => {
    for (const [prefixo, f] of Object.entries(FORMA_PEDRA)) for (let i = 0; i < ({ Passos: 8, Quebradas: 8, Lavadas: 8, Calhaus: 8 }[prefixo] ?? 3); i++) {
      // A rocha partida varia mais de uma variante a outra.
      const { v } = MALHAS[`${prefixo}_${i}`], mais = prefixo === 'Calhaus' ? 0.09 : /^(Passos|Quebradas|Lavadas)$/.test(prefixo) ? 0.05 : 0;
      let topo = 0;
      for (let k = 1; k < v.length; k += 3) topo = Math.max(topo, v[k]);
      expect(Math.abs(topo - f.alto), prefixo).toBeLessThan(0.08 + mais);
      let fundo = 0;
      for (let k = 1; k < v.length; k += 3) fundo = Math.min(fundo, v[k]);
      expect(-fundo, prefixo).toBeLessThanOrEqual(f.fundo + 0.005 + mais);
      expect(-fundo, prefixo).toBeGreaterThan(f.fundo - 0.13 - mais);
      for (const h of [0.3, 0.5, 0.75]) {
        const p = corte(v, igual, 1, h * f.alto).flat(), q = (1 - h ** f.quina) ** (1 / f.quina);
        expect(Math.abs(meia(p.map((a) => a[0])) - (f.meia + f.r) * q), `${prefixo} ${h}`).toBeLessThan(0.21 + mais);
        expect(Math.abs(meia(p.map((a) => a[2])) - f.r * q), `${prefixo} ${h}`).toBeLessThan(0.17 + mais);
      }
    }
  });

  it('o contorno do tronco anda na linha d\'água dele, e some onde ele afunda', () => {
    const partes: number[] = [];
    for (const malha of CAIDOS) for (const [y, desce] of [[-0.05, 0.03], [0.05, 0.08], [-0.12, 0.04], [0.2, 0.2]]) {
      const it = tronco(malha, y - (malha.includes('recente') ? 0.35 : 0), desce);
      const linha = corte(MALHAS[malha].v, (p) => { const m = vetorNoMundo(p, it.giro, 1, it.inclina); return [m[0], m[1] + it.y, m[2]]; }, 1, 0);
      const lista = obstaculosNoCorte(obstaculosNaAgua([it], lago));
      let fora = 0, todo = 0;
      for (const o of lista) for (const [x, z, marca] of lados(o.cap)) { todo += marca; if (longe(linha, x, z) > 0.12) fora += marca; }
      expect(todo, malha).toBeGreaterThan(0);
      // Na casca irregular da espécie, a água que só raspa a barriga do tronco erra mais.
      expect(fora / todo, `${malha} ${y} ${desce}`).toBeLessThan(malha.includes('@') ? 0.35 : 0.12);
      partes.push(fora / todo);
    }
    expect(partes.reduce((s, p) => s + p, 0) / partes.length).toBeLessThan(0.03);
  });

  it('o rio desce: vale o nível de cada ponto do tronco, não o da raiz', () => {
    const it = tronco('Troncos_caidos_1', -0.05, 0.03), dir = [Math.cos(0.4), -Math.sin(0.4)];
    const ao = (x: number, z: number): number => x * dir[0] + z * dir[1];
    const em = (sobe: number): ObstaculoAgua => obstaculosNaAgua([it], (x, z) => ({ nivel: ao(x, z) * sobe }))[0];
    expect(ao(em(0).cap!.bx, em(0).cap!.bz)).toBeGreaterThan(ao(em(0.05).cap!.bx, em(0.05).cap!.bz) + 0.5);
  });

  it('a caída recente assentada na encosta é cortada onde se desenha', () => {
    const { inclina, ...plana } = tronco('Troncos_caidos_recente_0', -0.2, 0.2);
    const reta = obstaculosNaAgua([plana], lago)[0], assentada = obstaculosNaAgua([{ ...plana, assenta: inclina }], lago)[0];
    expect(assentada.cap).toEqual(obstaculosNaAgua([{ ...plana, inclina }], lago)[0].cap);
    expect(assentada.cap).not.toEqual(reta.cap);
  });
});

describe('a água só marca o trecho de fora', () => {
  it('espuma e ondulação no rio, e traço na água parada, na metade de fora; nada na afundada', () => {
    // Atravessado no rio que corre para +x: a raiz de fora, em z = 0; a ponta afunda perto do meio.
    const it = { ...tronco('Troncos_caidos', -0.27, 0.13), giro: -Math.PI / 2, inclina: [0.13, 0, 1] };
    const [o] = obstaculosNoCorte(obstaculosNaAgua([it], lago));
    const c = o.cap, fim = c.bz + c.rb!;
    expect(fim).toBeGreaterThan(1.2);
    expect(fim).toBeLessThan(2.2);
    for (const v of [0, 0.7]) {
      const f = obstaculoNaAgua(FRAG, [c.ax, c.az, c.bx, c.bz, c.r], o.forca, v, [c.rb!, c.ma!, c.mb!]);
      const traco = (x: number, z: number): number => { f(x, z); return f.traco(); };
      if (v) expect(espumaMedia(f, c.ax + c.r, c.ax + c.r + 0.15, 0.2, 0.8)).toBeGreaterThan(0.12);
      else for (const z of [0.2, 0.5, 0.8]) expect(Math.min(...[0, 0.03, 0.06, 0.1].map((d) => traco(c.ax + c.r + d, z)))).toBeLessThan(0.08);
      // Em cima e dos dois lados do trecho afundado.
      const de = fim + 0.35;
      for (const x of [-0.4, 0, 0.3]) for (const z of [de, 2.8, 3.5]) expect(traco(x, z)).toBeGreaterThan(0.16);
      expect(espumaMedia(f, -0.5, 0.5, de, 3.7)).toBeLessThan(0.02);
      for (const x of [-0.4, 0, 0.3]) for (const z of [de, 2.8, 3.5]) expect(Math.hypot(f(x, z)[1], f(x, z)[2])).toBeLessThan(0.02);
    }
  });

  it('do lado do tronco a linha de contato se afasta aos poucos até onde ele afunda', () => {
    const f = obstaculoNaAgua(FRAG, [0, 0, 0, 3, 0.2], 1, 0, [0.05, 1, 0.1]);
    const lado = [0.3, 1, 1.5, 1.8, 2.1].map((z) => { f(0.2 - 0.05 * z, z, 0); return f.traco(); });
    for (let i = 1; i < lado.length; i++) expect(lado[i]).toBeGreaterThanOrEqual(lado[i - 1]);
    expect(lado[0]).toBeLessThan(0.06);
    expect(lado[4]).toBeGreaterThan(0.16);
  });
});

describe('o nível de agora', () => {
  it('a pedra do barranco, com a malha toda acima da água, não marca; a que a molha pelo fundo, sim', () => {
    const marca = (y: number, inclina?: number[]): number => obstaculosNoCorte(obstaculosNaAgua([{ tipo: 'rocha', malha: 'Quebradas_0', x: 0, z: 0, y, giro: 0, escala: [1, 1, 1], ...(inclina ? { inclina } : {}) }], lago)).length;
    expect(marca(0.5)).toBe(0);
    expect(marca(0.3)).toBe(1);
    // Inclinada, o lado de baixo chega à água; a cheia traz a do barranco.
    expect(marca(0.5, [0.3, 1, 0])).toBe(1);
    const alta = obstaculosNaAgua([{ tipo: 'rocha', malha: 'Quebradas_0', x: 0, z: 0, y: 0.5, giro: 0, escala: [1, 1, 1] }], lago);
    expect(obstaculosNoCorte(alta, () => 0.2)).toHaveLength(1);
  });

  it('o jogo corta no nível da água desenhada e refaz a conta', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toContain('return (agua?.sobeCheia ?? 0) + FOLGA_LAMINA + (s ? aguaSobeNaLama(');
    expect(main).toMatch(/passo = Math\.floor\(time \* 2\);[\s\S]{0,120}m\.passo !== passo\) \{\s*m\.r = obstaculosNoCorte\(lista, aguaDesenhadaSobe\);/);
  });

  it('na cheia o corte do tronco encurta e some, e a pedra coberta deixa de marcar', () => {
    const lista = obstaculosNaAgua([tronco('Troncos_caidos', -0.2, 0.08), { tipo: 'rocha', malha: 'Rochas_0', x: 9, z: 0, y: -0.1, giro: 0, escala: [0.5, 0.5, 0.5] }], lago);
    const comprido = (sobe: number): number => { const o = obstaculosNoCorte(lista, () => sobe).find((q) => !q.pedra); return o ? Math.hypot(o.cap.bx - o.cap.ax, o.cap.bz - o.cap.az) : 0; };
    expect(comprido(0.1)).toBeLessThan(comprido(0) - 0.5);
    expect(comprido(0.1)).toBeGreaterThan(0);
    expect(obstaculosNoCorte(lista, () => 0).some((o) => o.pedra)).toBe(true);
    expect(obstaculosNoCorte(lista, () => 0.6)).toEqual([]);
  });

  it('a casca de lama da beira sobe a água desenhada, e o corte encurta só ali', () => {
    expect(aguaSobeNaLama(0, 0, VOLUME)).toBe(0);
    expect(aguaSobeNaLama(1, 0, VOLUME)).toBeCloseTo(0.05 + FOLGA_LAMA_AGUA, 10);
    expect(aguaSobeNaLama(1, 1, VOLUME)).toBe(0);
    // O espelho do vértice da lâmina.
    expect(VERT).toContain('aguaSplat.g * uAguaLama;');
    expect(VERT).toContain(`float aguaSobe = aguaLama + ${FOLGA_LAMA_AGUA.toFixed(3)} * smoothstep(0.0, 0.01, aguaLama);`);
    const c = obstaculosNaAgua([tronco('Troncos_caidos', -0.2, 0.08)], lago)[0].corte!;
    const seco = cortar(c)!.cap, naPonta = cortar(c, (x) => (x > 1 ? aguaSobeNaLama(1, 0, VOLUME) : 0))!.cap;
    expect(Math.hypot(naPonta.ax - seco.ax, naPonta.az - seco.az)).toBeLessThan(0.03);
    expect(naPonta.bx).toBeLessThan(seco.bx - 0.3);
  });

  it('a marca da pedra encolhe com o corte, e a submersa e o tronco-ponte não marcam', () => {
    const raio = (y: number): number => obstaculosNoCorte(obstaculosNaAgua([{ tipo: 'rocha', malha: 'Quebradas_1', x: 0, z: 0, y, giro: 0, escala: [0.5, 0.5, 0.5] }], lago))[0]?.cap.r ?? 0;
    expect(raio(-0.3)).toBeLessThan(raio(-0.05));
    // Na escala 0,5 ela tem 0,5 u de altura: a 0,38 da base ainda aparece.
    expect(raio(-0.38)).toBeGreaterThan(0);
    expect(raio(-0.65)).toBe(0);
    for (const y of [0.4, -0.9]) expect(obstaculosNoCorte(obstaculosNaAgua([tronco('Troncos_caidos', y, 0)], lago))).toEqual([]);
  });
});
