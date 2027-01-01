import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { INTEIRA, NIVEIS, nivelDaChama } from '../src/chama_view';
import { AMBIENTE_NEUTRO, Fogo } from '../src/sim/fogo';
import { FUMACA_ESCONDE, Fumaca } from '../src/sim/fumaca';
import { type ArDaFumaca, BASE_A_VISTA, CAMPOS, CampoDaChama, ChaoDaChama, LADRILHOS, MAX_NUVENS, NuvensDeFumaca, forcaDaChama, juntaDaRaiz, listarChama, nuvemEm, ordenarPorFundo } from '../src/sim/chama';
import { linguaMaisAlta } from '../src/sim/chama_altura';
import { Rng } from '../src/sim/rng';
import { type FogoFalso, fogoFalso, plantasDe } from './apoio/chama_palco';

const ARVORE = plantasDe(6);
/** O campo depois de `segundos`, com plantas de `h` m. */
const campoDe = (f: FogoFalso, segundos = 2, h = 6): CampoDaChama => {
  const c = new CampoDaChama(f.largura, f.altura, f.origem);
  for (let i = 0; i < segundos * 20; i++) c.passo(f, plantasDe(h), 1 / 20);
  return c;
};
const chaoDe = (f: FogoFalso, altura: (x: number, z: number) => number = () => 0): ChaoDaChama => new ChaoDaChama(f.largura, f.altura, f.origem, altura);
const listar = (f: FogoFalso, { altura, base = [0, 0, 0], inteira = false, cabem = 200 }: { altura?: (x: number, z: number) => number; base?: [number, number, number]; inteira?: boolean; cabem?: number } = {}): number[][] => {
  const para = new Float32Array(cabem * CAMPOS), n = listarChama(campoDe(f), chaoDe(f, altura), 0, base, () => true, para, inteira);
  return Array.from({ length: n }, (_, i) => [...para.subarray(i * CAMPOS, (i + 1) * CAMPOS)]);
};

describe('quanto de chama a célula mostra', () => {
  const forca = (resta: number): number => { const f = fogoFalso(4, 4); f.acender(1, 1, resta); return forcaDaChama(f, 5); };
  /** Só a camada, inteira, arde na célula. */
  const so = (camada: 'arbusto' | 'arvore', soChao?: boolean): number => { const f = fogoFalso(4, 4); f.acender(1, 1, 0); f.carga[camada][5] = f.resta[camada][5] = 1; return forcaDaChama(f, 5, soChao); };
  it('o arbusto e a árvore deixam pouco no chão, mas não nada: a chama deles é no corpo; no Artístico a célula arde inteira', () => {
    for (const c of ['arbusto', 'arvore'] as const) {
      expect(so(c), c).toBeGreaterThan(0.05);
      expect(so(c), c).toBeLessThan(0.4);
      expect(so(c, false), c).toBeGreaterThan(0.85);
    }
  });
  it('fria, nada; acesa, cheia; quase consumida, um resto baixo que acaba com o combustível', () => {
    expect(forcaDaChama(fogoFalso(4, 4), 5)).toBe(0);
    expect(forca(1)).toBe(1);
    expect(forca(0.5)).toBe(1);
    expect(forca(0.2)).toBeGreaterThan(0.1);
    expect(forca(0.2)).toBeLessThan(0.4);
    expect(forca(0)).toBe(0);
  });
});

describe('o calor macio', () => {
  it('o foco de uma célula arde, e a chama passa da borda dela', () => {
    const f = fogoFalso(20, 20);
    f.acender(10, 10);
    const c = campoDe(f), em = (x: number, z: number): number => c.macio[z * 20 + x];
    expect(em(10, 10)).toBeGreaterThan(0.4);
    expect(em(11, 10)).toBeGreaterThan(0.05);
    expect(em(11, 10)).toBeLessThan(em(10, 10));
    expect(em(13, 10)).toBe(0);
    expect(c.pixels[(10 * 20 + 10) * 4], 'a placa de vídeo lê o mesmo calor').toBe(Math.floor(em(10, 10) * 255));
  });
  it('a base no chão é do capim e do arbusto que ardem; debaixo da árvore acesa não há nenhuma', () => {
    const meio = 10 * 20 + 10, base = (arma: (f: FogoFalso, c: CampoDaChama) => void): number => {
      const f = fogoFalso(20, 20), c = new CampoDaChama(20, 20, [0, 0]);
      for (let x = 7; x < 14; x++) for (let z = 7; z < 14; z++) f.acender(x, z, 0);
      arma(f, c);
      for (let i = 0; i < 60; i++) c.passo(f, ARVORE, 1 / 20);
      expect(c.calor[meio], 'a célula arde').toBeGreaterThan(0.05);
      return c.pixels[meio * 4 + 1] / 255;
    };
    const inteira = (camada: 'capim' | 'arbusto' | 'arvore') => (f: FogoFalso): void => { f.carga[camada].fill(1); f.resta[camada].fill(1); };
    expect(base(inteira('capim'))).toBeGreaterThan(0.8);
    expect(base(inteira('arvore')), 'nem no bosque que arde junto').toBe(0);
    const mato = (carga: number) => (f: FogoFalso): void => { f.carga.arbusto.fill(carga); f.resta.arbusto.fill(carga); };
    expect(base(mato(0.15)), 'o mato miúdo do campo só tem brasa').toBe(0);
    expect(base((f, c) => { mato(0.15)(f); c.sob[meio] = 1; }), 'com a planta, tem').toBeGreaterThan(0.4);
  });
  it('o mato da charneca e da mata arde baixo enquanto fere: aos montes, com chama a dois passos de qualquer ponto', () => {
    const L = 40;
    for (const origem of [[0, 0], [512, -384], [-77, 1031]] as [number, number][]) for (const carga of [0.35, 0.9]) {
      const f = fogoFalso(L, L, origem), c = new CampoDaChama(L, L, origem);
      for (let x = 2; x < L - 2; x++) for (let z = 2; z < L - 2; z++) { f.acender(x, z, 0); f.carga.arbusto[z * L + x] = f.resta.arbusto[z * L + x] = carga; }
      for (let i = 0; i < 60; i++) c.passo(f, ARVORE, 1 / 20);
      const base = (x: number, z: number): number => c.pixels[(z * L + x) * 4 + 1] / 255;
      let acesas = 0, longe = 0, todas = 0;
      for (let x = 6; x < L - 6; x++) for (let z = 6; z < L - 6; z++) {
        let perto = 0;
        for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) perto = Math.max(perto, base(x + a, z + b));
        todas++;
        acesas += Number(base(x, z) > BASE_A_VISTA);
        longe += Number(perto <= BASE_A_VISTA);
        expect(base(x, z), 'baixa').toBeLessThan(0.75);
      }
      expect(longe / todas, `${origem} ${carga}`).toBeLessThan(0.03);
      expect(acesas / todas).toBeGreaterThan(0.35);
      expect(acesas / todas, 'com carvão no meio').toBeLessThan(0.95);
    }
  });
  it('e arde assim até o fogo de verdade acabar: enquanto fere, há chama por perto', () => {
    const L = 30;
    for (const [capim, arbusto] of [[0.7, 0.35], [0.5, 0.5], [0.8, 0.7]]) {
      const f = new Fogo(L, L, [64, -32], 7, fogoJson), c = new CampoDaChama(L, L, [64, -32]), seco = { ...AMBIENTE_NEUTRO, secura: 1 };
      for (let x = 2; x < L - 2; x++) for (let y = 2; y < L - 2; y++) { f.definirCelula({ x, y }, { capim, arbusto, arvore: 0, umidade: 0 }); f.acender({ x, y }, seco); }
      let semCapim = 0;
      for (let t = 0; f.queimando() > 0 && t < 300; t++) {
        for (let k = 0; k < 20; k++) { if (k % 5 === 0) f.passo(0.25, seco); c.passo(f, ARVORE, 1 / 20); }
        let fere = 0, longe = 0;
        for (let x = 6; x < L - 6; x++) for (let z = 6; z < L - 6; z++) {
          // No último segundo ela já se recolhe.
          if (f.estado({ x, y: z }) !== 'queimando' || f.resta.arbusto[z * L + x] < 0.025 * arbusto) continue;
          fere++;
          let perto = 0;
          for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) perto = Math.max(perto, c.pixels[((z + b) * L + x + a) * 4 + 1] / 255);
          longe += Number(perto <= BASE_A_VISTA);
        }
        if (fere < 200 || t < 4) continue;
        semCapim += Number(f.resta.capim[15 * L + 15] === 0);
        expect(longe / fere, `arbusto ${arbusto}, aos ${t} s`).toBeLessThan(0.1);
      }
      expect(semCapim, 'passou pelo mato sozinho').toBeGreaterThan(5);
    }
  });
  it('a marca de que há base por perto segue o fogo que anda, sem rastro', () => {
    const L = 30, f = fogoFalso(L, L), c = new CampoDaChama(L, L, [0, 0]);
    let marcadas = 0;
    for (let k = 0; k < 20; k++) {
      f.apagar();
      f.acender(5 + k, 15);
      for (let i = 0; i < 20; i++) c.passo(f, ARVORE, 1 / 20);
      for (let x = 1; x < L - 1; x++) for (let z = 1; z < L - 1; z++) {
        let tem = false;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) tem ||= c.pixels[((z + b) * L + x + a) * 4 + 1] >= 255 * BASE_A_VISTA;
        expect(c.pertoDaBase[z * L + x] === 1, `${k}: ${x},${z}`).toBe(tem);
        marcadas += Number(tem);
      }
    }
    expect(marcadas).toBeGreaterThan(100);
  });
  it('o canto que se apagou esfria até o fim, mesmo com outro ainda ardendo', () => {
    const f = fogoFalso(30, 30);
    f.acender(4, 4);
    f.acender(24, 24);
    const c = campoDe(f), i = 24 * 30 + 24;
    f.calor[i] = 0;
    c.passo(f, ARVORE, 1 / 20);
    expect(c.macio[i], 'aos poucos, sem sumir de uma vez').toBeGreaterThan(0.3);
    for (let k = 0; k < 60; k++) c.passo(f, ARVORE, 1 / 20);
    expect(c.calor[i]).toBe(0);
    expect(c.macio[4 * 30 + 4]).toBeGreaterThan(0.4);
  });
  it('a luz no chão vai metros além da chama e enfraquece com a distância', () => {
    const f = fogoFalso(40, 40);
    for (let x = 17; x < 23; x++) for (let z = 17; z < 23; z++) f.acender(x, z);
    const c = campoDe(f), luz = (x: number): number => c.pixels[(20 * 40 + x) * 4 + 2];
    expect(luz(20)).toBeGreaterThan(luz(24));
    expect(luz(24)).toBeGreaterThan(luz(28));
    expect(luz(28)).toBeGreaterThan(0);
  });
  it('acende e apaga aos poucos, e apagado não sobra nada nem na textura', () => {
    const f = fogoFalso(20, 20);
    f.acender(10, 10);
    const c = campoDe(f, 0.05), cedo = c.macio[210];
    for (let i = 0; i < 40; i++) c.passo(f, ARVORE, 1 / 20);
    expect(cedo).toBeLessThan(0.6 * c.macio[210]);
    f.apagar();
    c.passo(f, ARVORE, 1 / 20);
    expect(c.vazio).toBe(false);
    for (let i = 0; i < 60; i++) c.passo(f, ARVORE, 1 / 20);
    expect(c.vazio).toBe(true);
    expect(c.total).toBe(0);
    expect(c.pixels.every((v) => v === 0)).toBe(true);
  });
  it('a janela que anda leva o calor no mesmo lugar do mundo', () => {
    const f = fogoFalso(40, 40);
    f.acender(20, 20);
    const novo = new CampoDaChama(40, 40, [16, -16]);
    novo.herdar(campoDe(f));
    expect(novo.calor[36 * 40 + 4]).toBeGreaterThan(0.9);
    expect([...novo.calor].filter((v) => v > 0)).toHaveLength(1);
  });
  it('fogo encostado na borda da janela não lê fora dela, e apagado não deixa calor preso ali', () => {
    const f = fogoFalso(12, 12);
    for (let k = 0; k < 12; k++) for (const [x, z] of [[0, k], [11, k], [k, 0], [k, 11], [1, k]]) f.acender(x, z);
    const c = campoDe(f);
    expect(c.macio.every((v) => v >= 0 && v <= 1)).toBe(true);
    expect(c.macio[6 * 12 + 1]).toBeGreaterThan(0.4);
    const novo = new CampoDaChama(12, 12, [1, 0]);
    novo.herdar(c);
    f.apagar();
    for (const campo of [c, novo]) {
      for (let k = 0; k < 80; k++) campo.passo(f, ARVORE, 1 / 20);
      expect(campo.vazio).toBe(true);
      expect(campo.calor.every((v) => v === 0)).toBe(true);
    }
  });
});

describe('os pedaços que ardem', () => {
  it('quatro por célula ou um, dentro da célula e na altura do chão', () => {
    const f = fogoFalso(20, 20, [100, 200]), rampa = (x: number, z: number): number => 3 + (x - 100) * 0.5 - (z - 200) * 0.25;
    for (let x = 6; x < 14; x++) for (let z = 6; z < 14; z++) f.acender(x, z);
    for (const inteira of [false, true]) {
      const l = listar(f, { altura: rampa, base: [110, 5, 210], inteira, cabem: 1000 });
      expect(l.length % (inteira ? 1 : 4)).toBe(0);
      for (const [x, y, z, , , gx, gz] of l) {
        expect(y).toBeCloseTo(rampa(x + 110, z + 210) - 5, 3);
        expect(gx).toBeCloseTo(0.5, 3);
        expect(gz).toBeCloseTo(-0.25, 3);
      }
    }
    expect(listar(f, { cabem: 1000 })).toHaveLength(4 * listar(f, { inteira: true, cabem: 1000 }).length);
  });
  it('onde só há brasa não entra pedaço: nenhum pintaria nada; na beira da base entram todos', () => {
    const f = fogoFalso(20, 20);
    f.acender(10, 10);
    for (let x = 2; x < 5; x++) for (let z = 2; z < 5; z++) { const i = z * 20 + x; f.acender(x, z, 0); f.carga.arvore[i] = f.resta.arvore[i] = 1; }
    const l = listar(f);
    expect(l.length).toBeGreaterThan(4 * 4);
    for (const [x, , z] of l) expect(Math.hypot(x - 10.5, z - 10.5)).toBeLessThan(2.5);
  });
  it('o leito ladrilha a célula sem folga nem sobra, e os cantos dele ficam no chão, também na encosta torta', () => {
    const f = fogoFalso(20, 20, [-300, 200]), torta = (x: number, z: number): number => 2 + 0.6 * (x + 290) - 0.3 * (z - 210) + 0.4 * ((x * 7 + z * 3) % 5);
    for (let x = 8; x < 12; x++) for (let z = 8; z < 12; z++) f.acender(x, z);
    for (const inteira of [false, true]) {
      const base = [-290, 1, 210] as [number, number, number], lado = inteira ? 1 : 0.5, l = listar(f, { altura: torta, base, inteira, cabem: 1000 }), vistos = new Set<string>();
      const alturaEm = (x: number, z: number): number => {
        const a = Math.floor(x), b = Math.floor(z), u = x - a, v = z - b, h = (i: number, j: number): number => torta(a + i + base[0], b + j + base[2]);
        return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v - base[1];
      };
      for (const p of l) {
        // A conta do vértice (`chama_view`).
        const cz = p[10] % LADRILHOS, x0 = ((p[10] - cz) / LADRILHOS - LADRILHOS / 2) / 2, z0 = (cz - LADRILHOS / 2) / 2;
        vistos.add(`${x0},${z0}`);
        for (const a of [0.001, 0.999]) for (const b of [0.001, 0.999]) {
          const x = x0 + a * lado, z = z0 + b * lado, dx = x - p[0], dz = z - p[2];
          expect(p[1] + dx * p[5] + dz * p[6] + p[11] * dx * dz).toBeCloseTo(alturaEm(x, z), 3);
        }
      }
      expect(vistos.size, 'nenhum ladrilho repetido').toBe(l.length);
      expect(l.length * lado * lado, 'a área inteira das células').toBe(listar(f, { inteira: true, cabem: 1000 }).length);
    }
  });
  it('o foco sozinho junta as raízes no meio; na massa cheia elas se espalham', () => {
    expect(juntaDaRaiz(0, 1, 0).aperta).toBeCloseTo(0.6);
    expect(juntaDaRaiz(1, 1, 1)).toEqual({ aperta: 0, desloca: 0 });
    expect(juntaDaRaiz(0.2, 0.5, 0.8).desloca).toBeGreaterThan(0);
    const f = fogoFalso(20, 20);
    f.acender(10, 10);
    const longe = Math.max(...listar(f).map(([x, , z]) => Math.hypot(x - 10.5, z - 10.5)));
    expect(longe, 'espalhada, passaria de 1,7').toBeLessThan(1.5);
  });
  it('não passa do que cabe, e só entra o que está à vista', () => {
    const f = fogoFalso(20, 20);
    for (let x = 5; x < 15; x++) f.acender(x, 10);
    expect(listar(f, { cabem: 7 })).toHaveLength(7);
    const para = new Float32Array(400 * CAMPOS), n = listarChama(campoDe(f), chaoDe(f), 0, [0, 0, 0], (x) => x > 10, para);
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) expect(para[i * CAMPOS]).toBeGreaterThan(9.5);
    const vistas: string[] = [];
    listarChama(campoDe(f), chaoDe(f, () => 3), 0, [2, 1, 4], (x, y, z) => { vistas.push(`${x},${y},${z}`); return true; }, para);
    expect(vistas, 'pergunta pelo meio da célula, a partir da base').toContain('8.5,2,6.5');
  });
});

describe('a fumaça', () => {
  const ar = (x: number, y = 0, regra = 1): ArDaFumaca => ({ foco: { x: 40, z: 40 }, leva: () => ({ x, y }), regra: () => regra });
  const soltar = (f: FogoFalso, s: number, regra = 1): NuvensDeFumaca => {
    const n = new NuvensDeFumaca(new Rng(5)), c = campoDe(f), chao = chaoDe(f, () => 7);
    for (let i = 0; i < s * 20; i++) n.passo(c, chao, ar(1, 0, regra), i / 20, 1 / 20);
    return n;
  };
  it('incêndio grande solta mais que o foco, e nunca passa do teto', () => {
    const um = fogoFalso(), muitos = fogoFalso();
    um.acender(40, 40);
    for (let x = 10; x < 70; x++) for (let z = 10; z < 70; z++) muitos.acender(x, z);
    const pouco = soltar(um, 12, 0).vivas.length, muito = soltar(muitos, 12, 0).vivas.length;
    expect(pouco).toBeGreaterThan(0);
    expect(muito).toBeGreaterThan(3 * pouco);
    expect(muito).toBeLessThanOrEqual(MAX_NUVENS);
    expect(soltar(muitos, 12).vivas.length, 'nem com a rasteira').toBeLessThanOrEqual(MAX_NUVENS);
  });
  it('nasce no meio das línguas: entre o pé e o alto da chama dali, e a do gramado é menor, mais baixa e mais rala', () => {
    const nasce = [0.35, 1.2, 6].map((h) => {
      const f = fogoFalso(), n = new NuvensDeFumaca(new Rng(5)), c = campoDe(f, 0), em = { x: 0, y: 0, z: 0, r: 0, idade: 0 }, y: number[] = [], r: number[] = [];
      for (let x = 34; x < 46; x++) for (let z = 34; z < 46; z++) f.acender(x, z);
      for (let i = 0; i < 80; i++) c.passo(f, plantasDe(h), 1 / 20);
      for (let i = 0; i < 20 * 20; i++) {
        n.passo(c, chaoDe(f), ar(1, 0, 0), i / 20, 1 / 20);
        for (const v of n.vivas) {
          if (v.em !== i / 20) continue;
          nuvemEm(v, v.em, em);
          expect(c.macio[Math.floor(v.z) * 80 + Math.floor(v.x)], 'só na célula que arde').toBeGreaterThan(0);
          y.push(em.y); r.push(em.r);
        }
      }
      const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
      expect(Math.min(...y)).toBeGreaterThan(0);
      expect(Math.max(...y), `${h} m`).toBeLessThan(linguaMaisAlta(h, 1));
      return { n: y.length, y: media(y), r: media(r) };
    });
    for (const k of ['n', 'y', 'r'] as const) { expect(nasce[1][k], k).toBeGreaterThan(nasce[0][k]); expect(nasce[2][k], k).toBeGreaterThan(nasce[1][k]); }
  });
  it('a nuvem do foco pequeno é menor que a do incêndio, com a mesma planta', () => {
    const maior = (lado: number): number => { const f = fogoFalso(); for (let x = 30; x < 30 + lado; x++) for (let z = 30; z < 30 + lado; z++) f.acender(x, z); const r = soltar(f, 12, 0).vivas.filter((n) => !n.dura).map((n) => n.r1); return r.reduce((a, b) => a + b, 0) / r.length; };
    expect(maior(4)).toBeLessThan(0.8 * maior(16));
  });
  it('sobe do chão, cresce e anda com o vento; sem fogo as que há acabam', () => {
    const f = fogoFalso();
    for (let x = 30; x < 50; x++) f.acender(x, 40);
    const nuvens = soltar(f, 6), n = nuvens.vivas.find((v) => !v.rasteira)!, a = { x: 0, y: 0, z: 0, r: 0, idade: 0 }, b = { ...a };
    nuvemEm(n, n.em, a);
    nuvemEm(n, n.em + 3, b);
    expect(a.y).toBeGreaterThan(7);
    expect(b.y).toBeGreaterThan(a.y + 2);
    expect(b.r).toBeGreaterThan(a.r);
    expect(b.x).toBeGreaterThan(a.x + 1);
    nuvemEm({ ...n, em: 0, vida: 20, dura: true }, 8, b);
    expect(b.idade, 'a que dura para no meio do caminho').toBeCloseTo(0.28);
    nuvemEm({ ...n, em: 0, vida: 20, dura: true }, 19.8, b);
    expect(b.idade, 'e no fim se desfaz').toBeGreaterThan(0.95);
    nuvemEm({ ...n, vz: 2 }, n.visto + 3, b);
    expect(b.z, 'e o vento de z também a leva').toBeCloseTo(n.z + 6);
    f.apagar();
    nuvens.passo(campoDe(f), chaoDe(f), ar(1, 0, 0), 40, 1 / 20);
    expect(nuvens.vivas).toHaveLength(0);
  });
  it('no ar parado as que duram não se empilham no mesmo lugar, e o vento faz sair mais', () => {
    const f = fogoFalso(), correr = (vento: number): NuvensDeFumaca => {
      const n = new NuvensDeFumaca(new Rng(5)), c = campoDe(f), chao = chaoDe(f);
      for (let i = 0; i < 14 * 20; i++) n.passo(c, chao, ar(vento), i / 20, 1 / 20);
      return n;
    };
    for (let x = 36; x < 44; x++) for (let z = 36; z < 44; z++) f.acender(x, z);
    const altas = (n: NuvensDeFumaca): number => n.vivas.filter((v) => v.dura && !v.rasteira).length, parado = correr(0), vento = correr(8), firmes = parado.vivas.filter((n) => n.dura && n.densa > 0.95 && 14 - n.em < 0.7 * n.vida) /* a que cede o lugar já começou a sumir */;
    expect(firmes.length).toBeGreaterThan(3);
    for (const [i, a] of firmes.entries()) for (const b of firmes.slice(i + 1)) if (a.rasteira === b.rasteira) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2.2);
    expect(altas(vento)).toBeGreaterThan(1.4 * altas(parado));
    const comuns = parado.vivas.filter((n) => !n.dura);
    expect(comuns.length, 'a cortina no meio do fogo').toBeGreaterThan(15);
    for (const n of comuns) expect(n.vida, 'a comum some logo').toBeLessThanOrEqual(5);
  });
  it('com fumaça por toda a volta, a rasteira se espaça: não passa de uma a cada 11 m²', () => {
    const nuvens = new NuvensDeFumaca(new Rng(5)), frio = campoDe(fogoFalso()), chao = chaoDe(fogoFalso());
    for (let i = 0; i < 8 * 20; i++) nuvens.passo(frio, chao, ar(0), i / 20, 1 / 20);
    expect(nuvens.vivas.length).toBeGreaterThan(100);
    expect(nuvens.vivas.length).toBeLessThan((48 * 48) / 11);
  });
  it('entre um passo e outro ela anda sem salto, e vira com o vento', () => {
    const f = fogoFalso();
    f.acender(40, 40);
    const nuvens = soltar(f, 3), campo = campoDe(f), chao = chaoDe(f), n = nuvens.vivas[0], a = { x: 0, y: 0, z: 0, r: 0, idade: 0 }, b = { ...a };
    nuvemEm(n, 3, a);
    nuvens.passo(campo, chao, ar(0, 3), 3, 1 / 20);
    nuvemEm(n, 3, b);
    expect([b.x, b.z]).toEqual([a.x, a.z]);
    for (let i = 1; i < 30; i++) nuvens.passo(campo, chao, ar(0, 3), 3 + i / 20, 1 / 20);
    expect(n.vz).toBeGreaterThan(2);
    expect(n.vx).toBeLessThan(0.6);
  });
  it('apagado o fogo, a do alto fica por bem mais tempo e bem acima da comum', () => {
    const f = fogoFalso();
    for (let x = 30; x < 50; x++) f.acender(x, 40);
    const nuvens = soltar(f, 8), frio = campoDe(fogoFalso()), chao = chaoDe(f, () => 7), em = { x: 0, y: 0, z: 0, r: 0, idade: 0 };
    for (let i = 0; i < 9 * 20; i++) nuvens.passo(frio, chao, ar(1, 0, 0), 8 + i / 20, 1 / 20);
    expect(nuvens.vivas.length).toBeGreaterThan(2);
    for (const n of nuvens.vivas) {
      expect(n.rasteira, 'sem fumaça na regra, a rasteira sumiu').toBe(false);
      nuvemEm(n, 17, em);
      expect(em.y).toBeGreaterThan(7 + 6);
    }
  });
  it.each([[1, 0.5, 26], [7, 0.15, 26], [42, 1, 44]])('a rasteira cobre o chão onde a da regra esconde, aceso o fogo e depois dele, e não além (semente %i, vento %f, capim até %i)', (semente, vento, ate) => {
    const L = 80, fogo = new Fogo(L, L, [0, 0], semente, fogoJson), regra = new Fumaca(L, L, [0, 0], fogoJson), nuvens = new NuvensDeFumaca(new Rng(semente));
    for (let i = 0; i < L * L; i++) fogo.definirCelula({ x: i % L, y: Math.floor(i / L) }, { capim: i % L < ate ? 1 : 0, arbusto: 0.15, arvore: 0, umidade: 0.15 });
    for (let y = 26; y < 56; y += 3) for (let x = 14; x < ate - 2; x += 3) fogo.acender({ x, y });
    // As fagulhas já cresceram e se juntam.
    for (let t = 0; t < 40; t += 0.1) fogo.passo(0.1, AMBIENTE_NEUTRO);
    const campo = new CampoDaChama(L, L, [0, 0]), chao = new ChaoDaChama(L, L, [0, 0], () => 0), foco = { x: 38, z: 40 }, em = { x: 0, y: 0, z: 0, r: 0, idade: 0 };
    const doAr: ArDaFumaca = { foco, leva: () => ({ x: vento * fogoJson.fumaca.leva_ms, y: 0 }), regra: (x, z) => regra.em(x, z) };
    const conta = { aceso: [0, 0], depois: [0, 0], espanta: [0, 0] };
    for (let i = 0; i < 24 * 20; i++) {
      const s = i / 20;
      if (i === 12 * 20) for (const c of [...fogo.quentes()]) fogo.removerCombustivel({ x: c % L, y: Math.floor(c / L) });
      fogo.passo(1 / 20, AMBIENTE_NEUTRO);
      regra.passo(1 / 20, fogo, () => ({ x: vento, y: 0 }));
      campo.passo(fogo, ARVORE, 1 / 20);
      nuvens.passo(campo, chao, doAr, s, 1 / 20);
      for (const n of nuvens.vivas) if (n.rasteira && n.em === s) expect(campo.macio[Math.floor(n.z) * L + Math.floor(n.x)], 'não nasce na chama').toBeLessThan(0.1);
      if (s < 6 || i % 10) continue;
      const vistas = nuvens.vivas.filter((n) => n.rasteira && n.densa * n.forca > 0.12).map((n) => {
        nuvemEm(n, s, em);
        expect(em.y, 'rente ao chão').toBeLessThan(4);
        if (em.x < L - 4) expect(regra.em(em.x, em.z), 'só onde a da regra está').toBeGreaterThan(0.02);
        return { x: em.x, z: em.z, r: em.r };
      });
      for (let x = foco.x - 17; x < foco.x + 17; x += 2) for (let z = foco.z - 17; z < foco.z + 17; z += 2) {
        const q = regra.em(x, z);
        // Na chama e na brasa, quem se vê são elas, e a nuvem da beira nasce a um passo dali.
        if (q < 0.25 || [-1, 0, 1].some((b) => [-1, 0, 1].some((a) => campo.macio[(z + b) * L + x + a] > 0.05))) continue;
        // Apagada a brasa de uma vez, a nuvem leva dois segundos para nascer ali.
        const c = q < FUMACA_ESCONDE ? conta.espanta : s < 12 ? conta.aceso : s < 14 ? [0, 0] : conta.depois;
        c[1]++;
        if (vistas.some((v) => Math.hypot(v.x - x, v.z - z) < v.r + 0.4)) c[0]++;
      }
    }
    for (const [quando, [cobertas, todas]] of Object.entries(conta)) {
      expect(todas, quando).toBeGreaterThan(40);
      expect(cobertas / todas, quando).toBeGreaterThan({ aceso: 0.75, depois: 0.88, espanta: 0.7 }[quando]!);
    }
  });
});

it('a ordem vai do mais longe ao mais perto, sem perder nem repetir ninguém', () => {
  const rng = new Rng(3), n = 900, fundo = Float32Array.from({ length: n }, () => rng.range(-40, -3)), ordem = new Uint32Array(n);
  ordenarPorFundo(fundo, n, ordem);
  expect([...ordem].sort((a, b) => a - b)).toEqual([...Array(n).keys()]);
  for (let i = 1; i < n; i++) expect(fundo[ordem[i]]).toBeGreaterThan(fundo[ordem[i - 1]] - 0.08);
  ordenarPorFundo(new Float32Array(4).fill(2), 4, ordem);
  expect([...ordem.subarray(0, 4)]).toEqual([0, 1, 2, 3]);
});

describe('quantos véus por pedaço', () => {
  it('cada nível pinta menos que o de antes, sem degrau: véus por célula vezes a largura', () => {
    const pinta = NIVEIS.map(([veus, ficam, largo], n) => (n === INTEIRA ? 1 : 4) * veus * ficam * largo);
    for (let n = 1; n < pinta.length; n++) {
      expect(pinta[n]).toBeLessThan(pinta[n - 1]);
      expect(pinta[n]).toBeGreaterThan(0.8 * pinta[n - 1]);
    }
  });
  it('de perto e com pouco fogo, todos; de longe ou com fogo demais, menos', () => {
    expect(nivelDaChama(0, 90, 20)).toBe(0);
    expect(nivelDaChama(0, 30, 20)).toBe(1);
    expect(nivelDaChama(0, 90, 300)).toBe(2);
    expect(nivelDaChama(0, 90, 900)).toBe(3);
  });
  it('na divisa não pisca: volta só com folga', () => {
    const sobe = [...Array(400).keys()].find((n) => nivelDaChama(0, 90, n) === 1)!, desce = [...Array(400).keys()].reverse().find((n) => nivelDaChama(1, 90, n) === 0)!;
    expect(desce).toBeLessThan(0.9 * sobe);
  });
});
