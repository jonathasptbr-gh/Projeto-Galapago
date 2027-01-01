import { describe, expect, it } from 'vitest';
import { MOLDES_DO_FUNDO, pixelsDoFundo, DESENHO_DO_FUNDO } from '../src/sim/fundo_malha';
import { FUNDOS, fundoDoLago, fundosEm } from '../src/sim/mapa/fundo_lago';
import { MOLE, bordaComBarreiras, corposDasPedras, fundoVivoDoChunk } from '../src/sim/mapa/fundo_vivo';
import { CANAIS_VIVA, CANAL_DO_FUNDO, margemETetoDoCampo, vivaDoCampo } from '../src/sim/mapa/margem_chunk';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { aguaComBordaEm, baciasDoRelevo, bocasDoRelevo, lagoDoRelevo } from '../src/sim/mapa/relevo';
const L = 16;

describe('os outros fundos', () => {
  it.each([42, 7, 2024])('semente %i: os pesos somam no máximo 1, e no meio do lago fundo o fundo é o dele', (s) => {
    for (const b of baciasDoRelevo(-350, -350, 700, 700, s)) for (let k = 0; k < 24; k++) {
      const x = b.lagoX + Math.cos(k * 2.4) * k * 0.7, z = b.lagoZ + Math.sin(k * 2.4) * k * 0.7, { agua, borda } = aguaComBordaEm(x, z, s);
      if (!agua || borda <= 0) continue;
      const f = fundosEm(x, z, agua, s), soma = FUNDOS.reduce((n, q) => n + f[q], 0);
      expect(FUNDOS.every((q) => f[q] >= 0)).toBe(true);
      expect(soma).toBeLessThanOrEqual(1 + 1e-9);
      if (k === 0 && agua.tipo === 'lago' && f.areia === 0) expect(f[fundoDoLago(b, s)]).toBe(1);
    }
  });

  it('o lago do alto da montanha, que não é bacia, é de pedra, com pedras maiores que as do lago raso', () => {
    // Semente 7, o lago do alto de (405, 653), e o de pedra ao pé dele, raso.
    const { agua, borda } = aguaComBordaEm(405, 653, 7);
    expect([agua!.tipo, borda > 0]).toEqual(['lago', true]);
    expect(fundosEm(405, 653, agua!, 7)).toEqual({ lodo: 0, folhas: 0, plantas: 0, pedra: 1, areia: 0 });
    const maior = (x: number, z: number): number => Math.max(...[-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((k) => { const b = fundoVivoDoChunk(Math.floor(x / L) + i, Math.floor(z / L) + k, 7)?.barreiras ?? []; return Array.from({ length: b.length / 5 }, (_, q) => Math.hypot(b[5 * q + 2] - b[5 * q], b[5 * q + 3] - b[5 * q + 1]) / 2 + b[5 * q + 4]); })));
    // No raso nenhuma passa de 1,15 u de meia medida; no fundo elas crescem.
    expect(maior(405, 653)).toBeGreaterThan(1.25);
    expect(maior(372, 612)).toBeLessThan(1.15);
  });

  it('a pedra fica debaixo d’água, e quem nada dá a volta nela', () => {
    let pedras = 0;
    // Os lagos de pedra de (372, 612) e (-648, -130).
    for (const [s, cx, cz] of [[7, 23, 38], [2024, -41, -9]]) for (let k = 0; k < 9; k++) {
      const f = fundoVivoDoChunk(cx - 1 + (k % 3), cz - 1 + Math.floor(k / 3), s);
      if (!f) continue;
      for (let i = 0; i < f.barreiras.length; i += 5) {
        pedras++;
        const [ax, az, bx, bz, raio] = f.barreiras.subarray(i, i + 5), x = (ax + bx) / 2, z = (az + bz) / 2;
        // O alto dela, que nenhum galho de fora confunde: os vértices de sombra a menos de um raio do meio.
        const q = f.posicoes, [ox, oz] = [cx - 1 + (k % 3), cz - 1 + Math.floor(k / 3)], perto = [...new Set(f.indices.subarray(0, f.solidos))].filter((v) => Math.hypot(q[3 * v] + ox * L - x, q[3 * v + 2] + oz * L - z) < 0.4 * raio);
        expect(perto.filter((v) => f.fundo[3 * v + 1] <= 0.02 && f.cores[4 * v] > 60)).toHaveLength(0);
        expect(raio).toBeGreaterThan(0.15);
        expect(aguaComBordaEm(x, z, s).borda).toBeGreaterThan(raio);
        expect(bordaComBarreiras(x, z, 3, [f.barreiras])).toBeLessThan(0);
      }
    }
    expect(pedras).toBeGreaterThan(10);
  });

  it('nenhuma planta nasce por dentro de uma pedra, nem da miúda, nem na divisa do chunk', () => {
    let pes = 0, naDivisa = 0, miudas = 0;
    for (const [s, x, z] of [[7, 405, 653], [7, 372, 612], [42, -685, 183]]) {
      const chunks = Array.from({ length: 25 }, (_, k) => ({ cx: Math.floor(x / L) - 2 + (k % 5), cz: Math.floor(z / L) - 2 + Math.floor(k / 5) })).map((c) => ({ ...c, f: fundoVivoDoChunk(c.cx, c.cz, s) }));
      const pedras = corposDasPedras(x - 3 * L, z - 3 * L, x + 3 * L, z + 3 * L, s);
      miudas += pedras.filter((p) => Math.hypot(p[2] - p[0], p[3] - p[1]) / 2 + p[4] < 0.3).length;
      for (const { cx, cz, f } of chunks) for (let v = 0; f && v < f.fundo.length / 3; v++) {
        if (f.fundo[3 * v + 2] < MOLE || f.fundo[3 * v] > 0.005) continue;
        const px = f.posicoes[3 * v], pz = f.posicoes[3 * v + 2];
        pes++;
        // Do pé à casca, sem a folga do bicho; o pé tem até 6 cm de largura.
        const dentro = bordaComBarreiras(px + cx * L, pz + cz * L, 9, pedras) / 5 + 0.1;
        if (dentro < 0.5 && Math.min(px, pz, L - px, L - pz) < 1) naDivisa++;
        expect(dentro).toBeGreaterThan(-0.06);
      }
    }
    expect(pes).toBeGreaterThan(100);
    expect(Math.min(naDivisa, miudas)).toBeGreaterThan(0);
  });

  it('com água editada, a pedra sai se qualquer ponta dela fica na água solta', () => {
    const [cx, cz] = [Math.floor(405 / L), Math.floor(653 / L)], todas = fundoVivoDoChunk(cx, cz, 7)!.barreiras;
    const i = Array.from({ length: todas.length / 5 }, (_, q) => 5 * q).find((q) => Math.hypot(todas[q + 2] - todas[q], todas[q + 3] - todas[q + 1]) > 0.2)!;
    const x = todas[i], z = todas[i + 1], ficou = fundoVivoDoChunk(cx, cz, 7, (px, pz) => (Math.hypot(px - x, pz - z) < 1e-3 ? 1 : -1))!.barreiras;
    expect(ficou).toHaveLength(todas.length - 5);
  });

  it('nas manchas: planta e folha se juntam, com fundo limpo entre elas', () => {
    // Quantos pés de planta, ou cantos de folha, há em cada quadrado de 2 u da água funda do lago.
    const quadros = (x: number, z: number, r: number, planta: boolean): number[] => {
      const conta = new Map<string, number>();
      for (let qx = Math.ceil((x - r) / 2); qx <= (x + r) / 2; qx++) for (let qz = Math.ceil((z - r) / 2); qz <= (z + r) / 2; qz++) if (aguaComBordaEm(2 * qx + 1, 2 * qz + 1, 42).borda > 1.5) conta.set(`${qx},${qz}`, 0);
      for (let cx = Math.floor((x - r) / L); cx <= (x + r) / L; cx++) for (let cz = Math.floor((z - r) / L); cz <= (z + r) / L; cz++) {
        const f = fundoVivoDoChunk(cx, cz, 42);
        for (let v = 0; f && v < f.fundo.length / 3; v++) {
          const mole = f.fundo[3 * v + 2] >= MOLE, alto = f.fundo[3 * v];
          if (planta ? !mole || alto > 0.005 : mole || alto < 0.01 || alto > 0.03 || f.normais[4 * v + 1] !== 127) continue;
          const k = `${Math.floor((f.posicoes[3 * v] + cx * L) / 2)},${Math.floor((f.posicoes[3 * v + 2] + cz * L) / 2)}`;
          if (conta.has(k)) conta.set(k, conta.get(k)! + 1);
        }
      }
      return [...conta.values()].sort((a, b) => a - b);
    };
    for (const [x, z, planta] of [[936, -559, true], [388, -207, true], [-312, -689, false], [157, -68, false]] as const) {
      const q = quadros(x, z, 12, planta), em = (p: number): number => q[Math.floor(p * (q.length - 1))];
      if (process.env.CONTAGEM) console.log('MANCHAS', x, z, q.length, em(0.25), em(0.5), em(0.9));
      expect(q.length).toBeGreaterThan(30);
      // Um quarto do lago ralo, e as manchas bem mais cheias.
      expect(em(0.25)).toBeLessThan(0.35 * em(0.9));
    }
  });

  it('do lago para o rio e para o pé da montanha o fundo muda aos poucos, e acaba rio acima', () => {
    let passos = 0, noRio = 0, longe = 0;
    // Lagos com saída de rio, e os de lodo e de folhas colados ao pé da montanha (2024 e 978).
    const lagos = [[42, ...baciasDoRelevo(-200, -200, 400, 400, 42)], [7, ...baciasDoRelevo(-200, -200, 400, 400, 7)], [2024, ...baciasDoRelevo(-350, 90, 10, 10, 2024)], [978, ...baciasDoRelevo(182, 862, 10, 10, 978)]] as Array<[number, ...ReturnType<typeof baciasDoRelevo>]>;
    for (const [s, ...bs] of lagos) for (const b of bs) for (let k = 0, n = s === 42 || s === 7 ? 24 : 48; k < n; k++) {
      const a = (k / n) * 2 * Math.PI, doLago = fundoDoLago(b, s);
      let antes: ReturnType<typeof fundosEm> | null = null;
      for (let r = 0.6 * b.raioLago; r < 2 * b.raioLago + 8; r += 0.1) {
        const x = b.lagoX + Math.cos(a) * r, z = b.lagoZ + Math.sin(a) * r, { agua, borda } = aguaComBordaEm(x, z, s), lago = lagoDoRelevo(x, z, s);
        if (!agua || borda < 0.3 || lago?.bacia.gx !== b.gx || lago.bacia.gz !== b.gz) { antes = null; continue; }
        const f = fundosEm(x, z, agua, s);
        if (antes) {
          passos++;
          expect(Math.max(...FUNDOS.map((q) => (q === 'areia' ? 0 : Math.abs(f[q] - antes![q])))), `${s} ${x} ${z}`).toBeLessThan(0.35);
        }
        if (agua.tipo === 'rio') {
          if (-lago.contorno < 1.2 && f[doLago] > 0.3) noRio++;
          if (-lago.contorno > 5 && doLago !== 'pedra') { longe++; expect(f[doLago]).toBe(0); }
        }
        antes = f;
      }
    }
    expect([passos > 2000, noRio > 20, longe > 20]).toEqual([true, true, true]);
  }, 60_000);

  it('no rio a areia fica na praia e no cascalho, só na água mansa', () => {
    const s = 42, p = Array.from({ length: 4000 }, (_, k) => ({ x: (k % 80) * 7 - 280, z: Math.floor(k / 80) * 7 - 170 })).find(({ x, z }) => !lagoDoRelevo(x, z, s) && !bocasDoRelevo(x, z, x, z, s).length)!;
    const areia = (corrente: number, curva: number, cascalho: number): number => fundosEm(p.x, p.z, { tipo: 'rio', corrente }, s, { curva, cascalho }).areia;
    expect([areia(0, 0, 0), areia(0, 1, 0), areia(0, 0, 1), areia(1, 1, 1)]).toEqual([0, 1, 1, 0]);
  });

  it('o leito do chunk traz o fundo em cada vértice, e a laje rachada em manchas da pedra', () => {
    let laje = 0, semLaje = 0, plantas = 0, areia = 0;
    const canais = (x: number, z: number, s: number): Float32Array => { const c = gerarChunkRelevo(Math.floor(x / L), Math.floor(z / L), s), m = margemETetoDoCampo(c)!; return vivaDoCampo(c, m.margem, m.conta)!; };
    for (const [v, s] of [[canais(372, 612, 7), 7], [canais(936, -559, 42), 42]] as const) for (let k = 0; k < v.length; k += CANAIS_VIVA) {
      for (let q = 0; q < 5; q++) expect(v[k + CANAL_DO_FUNDO + q]).toBeLessThanOrEqual(1);
      if (s === 42 && v[k + CANAL_DO_FUNDO + 2] > 0.99) plantas++;
      if (s === 7 && v[k + CANAL_DO_FUNDO + 3] > 0.99) if (v[k + 8] > 0.6) laje++; else semLaje++;
    }
    // A praia do rio de (108, -448).
    const praia = canais(108, -448, 42);
    for (let k = 0; k < praia.length; k += CANAIS_VIVA) if (praia[k + CANAL_DO_FUNDO + 4] > 0.9) areia++;
    expect([laje, semLaje, plantas, areia].every((n) => n > 20)).toBe(true);
  });

  it('o desenho tem os quatro recortes e nenhum toca a beira do quadro dele', () => {
    const px = pixelsDoFundo(), { largo, alto } = DESENHO_DO_FUNDO, alfa = (x: number, z: number): number => px[(z * largo + x) * 4 + 3];
    expect(px).toHaveLength(largo * alto * 4);
    for (const [x0, z0, x1, z1] of [[0, 64, 64, 128], [128, 0, 256, 64], [128, 64, 256, 128]]) {
      let cheios = 0;
      for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (alfa(x, z)) { cheios++; expect(x > x0 && z > z0 && x < x1 - 1 && z < z1 - 1).toBe(true); }
      expect(cheios / ((x1 - x0) * (z1 - z0))).toBeGreaterThan(0.09);
      expect(cheios / ((x1 - x0) * (z1 - z0))).toBeLessThan(0.7);
    }
    expect(MOLDES_DO_FUNDO.folha).toHaveLength(2);
  });
});
