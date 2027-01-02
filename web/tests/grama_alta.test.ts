import { describe, expect, it } from 'vitest';
import { smoothstep } from '../src/sim/mapa/ruido';
import { ALTA_LONGE_AGUA, ALTA_SERRA_MAX, campoGramaAlta, CRESCE_MAX, crescerNaMancha, FORMAS_ALTAS, manchaDaCelula, tomDosMontes, type ManchaAlta } from '../src/sim/mapa/grama_alta';
import { elevacao } from '../src/sim/mapa/campo';
import { douradoDaSerra } from '../src/sim/mapa/zonas_serra';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { CRESCE_LONGE, CRESCE_PERTO } from '../src/sim/mapa/margem_grama';
import { crescerDaGramaNaArea } from '../src/sim/mapa/regra_grama';
import superficieJson from '../../dados/superficie.json';
import { instanciarGrama, prepararCamposGrama } from './apoio/de_uma_vez';
import { arbustoMiudoDaCelula, BLOCO_F2, especiesDoBloco } from '../src/sim/flora_f2';
import { gerarJanela } from '../src/sim/mapa/janela';
import { PASSO_ESTILO, estiloQuente } from '../src/sim/grama_estilo';
import { tomNaMata } from '../src/sim/mapa/mata_zonas';
import { baixaNaMargem } from '../src/sim/mapa/terra_nua';
import { monteMaisPerto } from './apoio/lugares_mata';

/** R27: a grama do lugar cresce em tufos e montes longe da água, e a moita pequena solta. */
const SEMENTES = [1, 7, 42, 99, 1234, 2024];
/** O canto (de chunk) de 48 u de terra firme e baixa da semente. */
const terra = (s: number): [number, number] => {
  for (let i = 0; i < 4000; i++) {
    const x = (i % 60) * 32 - 960, z = Math.floor(i / 60) * 32 - 960;
    if ([0, 24, 48].every((a) => [0, 24, 48].every((b) => elevacao(x + a, z + b, s) > 0.05 && climaEm(x + a, z + b, s).serra < 0.2))) return [x, z];
  }
  throw new Error(`sem terra na semente ${s}`);
};

/** As manchas da forma com a célula no quadrado de 48 u. */
const manchas = (forma: keyof typeof FORMAS_ALTAS, x: number, z: number, s: number): ManchaAlta[] => {
  const G = FORMAS_ALTAS[forma].grade, out: ManchaAlta[] = [];
  for (let i = Math.floor(x / G); i * G < x + 48; i++) for (let k = Math.floor(z / G); k * G < z + 48; k++) {
    const m = manchaDaCelula(forma, i, k, s);
    if (m) out.push(m);
  }
  return out;
};

describe('a grama alta', () => {
  it('a mancha cabe na célula dela: nenhuma é cortada, e o campo é o da mancha inteira', () => {
    for (const s of SEMENTES) {
      const [x, z] = terra(s), campo = campoGramaAlta(s);
      for (const forma of ['tufo', 'monte'] as const) for (const m of manchas(forma, x, z, s)) {
        const G = FORMAS_ALTAS[forma].grade;
        for (let a = 0; a < 6.28; a += 0.4) for (const r of [0.2, 0.6, 0.95]) {
          const px = m.x + Math.cos(a) * r * m.raio, pz = m.z + Math.sin(a) * r * m.raio;
          expect([Math.floor(px / G), Math.floor(pz / G)]).toEqual([Math.floor(m.x / G), Math.floor(m.z / G)]);
          expect(campo(px, pz)).toBeGreaterThanOrEqual(crescerNaMancha(m, px, pz, s));
        }
      }
    }
  });

  it('a costura do chunk não muda a grama: a faixa de dois chunks e o chunk sozinho', () => {
    const [x, z] = terra(42), cx = x / 16, cz = z / 16;
    const alturas = (l: { tufos: number; matrizesTufos: Float32Array }): string[] => Array.from({ length: l.tufos }, (_, i) =>
      [12, 14, 5].map((o) => l.matrizesTufos[i * 16 + o].toFixed(4)).join(' ')).sort();
    const faixa = gramaDosChunks([[cx, cz], [cx + 1, cz]], 42), so = gramaDosChunks([[cx + 1, cz]], 42)[0];
    expect(alturas(faixa.find((g) => g.cx === cx + 1)!.lote)).toEqual(alturas(so.lote));
  });

  it('tufos e montes só longe da água e fora da serra, e há mais tufo que monte', () => {
    let tufos = 0, montes = 0;
    for (const s of SEMENTES) {
      const [x, z] = terra(s);
      const doTufo = manchas('tufo', x, z, s), doMonte = manchas('monte', x, z, s);
      tufos += doTufo.length;
      montes += doMonte.length;
      for (const m of [...doTufo, ...doMonte]) {
        expect(aguaComBordaEm(m.x, m.z, s).borda).toBeLessThanOrEqual(-ALTA_LONGE_AGUA - m.raio);
        expect(climaEm(m.x, m.z, s).serra).toBeLessThanOrEqual(ALTA_SERRA_MAX);
      }
    }
    expect(montes).toBeGreaterThan(5);
    expect(tufos).toBeGreaterThan(montes * 2);
  });

  it('alta no miolo e na altura do campo na borda, sem degrau', () => {
    for (const s of SEMENTES) for (let i = -6; i < 6; i++) for (let k = -6; k < 6; k++) {
      const m = manchaDaCelula('monte', i, k, s);
      if (!m) continue;
      expect(crescerNaMancha(m, m.x, m.z, s)).toBeCloseTo(m.alto, 6);
      expect(crescerNaMancha(m, m.x + m.raio, m.z, s)).toBe(1);
      expect(crescerNaMancha(m, m.x + m.raio * 0.98, m.z, s)).toBeLessThan(1.1);
    }
  });

  it('os montes vêm em grupos com campo aberto entre eles, e o tom quente é só do monte', () => {
    for (const s of SEMENTES) {
      const G = FORMAS_ALTAS.monte.grade, ha = (i: number, k: number): boolean => !!manchaDaCelula('monte', i, k, s);
      let montes = 0, comVizinho = 0, firmes = 0;
      const tom = tomDosMontes(s), campo = campoGramaAlta(s);
      for (let i = -20; i < 20; i++) for (let k = -20; k < 20; k++) {
        if (elevacao((i + 0.5) * G, (k + 0.5) * G, s) > 0) firmes++;
        const m = manchaDaCelula('monte', i, k, s);
        if (!m) continue;
        montes++;
        if ([-1, 0, 1].some((a) => [-1, 0, 1].some((b) => (a || b) && ha(i + a, k + b)))) comVizinho++;
        expect(tom(m.x, m.z)).toBeCloseTo(1, 6);
        expect(tom(m.x + m.raio, m.z)).toBe(0);
        const x = m.x + 0.6 * m.raio;
        expect(tom(x, m.z) > 0).toBe(crescerNaMancha(m, x, m.z, s) > 1);
        expect(campo(x, m.z)).toBeGreaterThanOrEqual(crescerNaMancha(m, x, m.z, s));
      }
      expect(montes, `semente ${s}`).toBeGreaterThan(20);
      expect(comVizinho / montes, `semente ${s}`).toBeGreaterThan(0.7);
      expect(montes / firmes, `semente ${s}`).toBeLessThan(0.45);
    }
  });

  it('a parte alta do monte tem a largura da faixa alta da beira', () => {
    const ALTA = 1.5; // vezes a grama do campo
    // A faixa da beira: até onde o crescimento dela (`margem_grama`, sem o ruído) passa de ALTA.
    let beira = 0;
    while (CRESCE_MAX + (1 - CRESCE_MAX) * smoothstep(CRESCE_PERTO, CRESCE_LONGE, beira) > ALTA) beira += 0.01;
    for (const s of SEMENTES) {
      const larguras: number[] = [];
      for (let i = -20; i < 20; i++) for (let k = -20; k < 20; k++) {
        const m = manchaDaCelula('monte', i, k, s);
        if (!m) continue;
        let n = 0;
        for (let d = -m.raio; d <= m.raio; d += 0.05) if (crescerNaMancha(m, m.x + d, m.z, s) > ALTA) n++;
        larguras.push(n * 0.05);
      }
      const media = larguras.reduce((a, b) => a + b, 0) / larguras.length;
      expect(media / beira, `semente ${s}`).toBeGreaterThan(0.75);
      expect(media / beira, `semente ${s}`).toBeLessThan(1.1);
      expect(Math.max(...larguras) / beira, `semente ${s}`).toBeLessThan(1.5);
    }
  });

  it('a grama do monte sai só um pouco mais quente que a do lugar dela', () => {
    const [x, z] = terra(42), tom = tomDosMontes(42), cs: Array<[number, number]> = [[x / 16, z / 16], [x / 16 + 1, z / 16], [x / 16, z / 16 + 1], [x / 16 + 1, z / 16 + 1]];
    const estilo = { manchaEscala: 0.05, terraEscala: 0.1, terraLimiar: 2 };
    let noMonte = 0, n = 0, maisFrio = 0;
    for (const { lote } of gramaDosChunks(cs, 42, undefined, undefined, estilo)) for (let i = 0; i < lote.tufos; i++) {
      const px = lote.matrizesTufos[i * 16 + 12], pz = lote.matrizesTufos[i * 16 + 14], t = tom(px, pz), base = estiloQuente(px, pz, estilo);
      // Na serra o capim dourado também esquenta o tom.
      if (douradoDaSerra(px, pz, 42) > 0) continue;
      // LC5: sem o verde de sombra da mata, que anda o monte e o campo por igual.
      const quente = lote.estiloTufos![i * PASSO_ESTILO] - tomNaMata(px, pz, 42);
      if (t === 0) { expect(quente).toBeCloseTo(base, 5); continue; }
      if (quente < base - 1e-6) maisFrio++;
      if (t > 0.9) { noMonte += quente - base; n++; }
    }
    expect(n).toBeGreaterThan(20);
    expect(maisFrio).toBe(0);
    // Pedido do operador: o amarelo forte destoava do verde em volta.
    expect(noMonte / n).toBeGreaterThan(0.05);
    expect(noMonte / n).toBeLessThan(0.15);
  });

  it('a grama desenhada cresce ali, e as flores leem o mesmo fator', () => {
    for (const s of SEMENTES.slice(0, 2)) {
      const [x, z] = terra(s);
      const { lote } = gramaDosChunks([[x / 16, z / 16]], s)[0];
      const campo = campoGramaAlta(s), area = crescerDaGramaNaArea(x, z, 32, 32, s);
      let alto = 0, nAlto = 0, baixo = 0, nBaixo = 0;
      for (let i = 0; i < lote.tufos; i++) {
        const m = lote.matrizesTufos.subarray(i * 16, i * 16 + 16), k = campo(m[12], m[14]);
        if (k > 1.8) { alto += m[5]; nAlto++; expect(area.crescer(m[12], m[14])).toBeGreaterThanOrEqual(k * baixaNaMargem(m[12], m[14], s) - 1e-9); } else if (k === 1) { baixo += m[5]; nBaixo++; }
      }
      expect(nAlto).toBeGreaterThan(20);
      expect(alto / nAlto).toBeGreaterThan((baixo / nBaixo) * 1.5);
    }
  });

  it('crescer não tira nem põe grama: a densidade é a mesma', () => {
    const campos = prepararCamposGrama(Array.from({ length: 16 }, () => ','.repeat(16)));
    const conta = (crescerNaAgua?: () => number): number[] => {
      const l = instanciarGrama(campos, superficieJson, { crescerNaAgua });
      return [l.tufos, l.cartoes, l.flores];
    };
    expect(conta()[0]).toBeGreaterThan(100);
    expect(conta(() => FORMAS_ALTAS.monte.alto[1])).toEqual(conta());
  });

  it('a busca acha um monte na grama', () => {
    let achados = 0;
    for (const s of SEMENTES.slice(0, 4)) {
      const [x, z] = terra(s), mapa = gerarJanela(Math.floor(x / 16) * 16, Math.floor(z / 16) * 16, s);
      const m = monteMaisPerto(mapa, x + 24, z + 24);
      if (!m) continue;
      achados++;
      expect(mapa.celulas[Math.floor(m.z) - mapa.origem[1]][Math.floor(m.x) - mapa.origem[0]]).toBe(',');
    }
    expect(achados).toBeGreaterThan(1);
  });
});

describe('a moita pequena solta', () => {
  it('é espécie do bloco, no nicho dela, e segue a densidade', () => {
    let n = 0, meia = 0;
    for (const s of SEMENTES) for (let x = 0; x < 96; x++) for (let z = 0; z < 96; z++) {
      const e = arbustoMiudoDaCelula(x, z, 'floresta', s);
      const m = arbustoMiudoDaCelula(x, z, 'floresta', s, 0.5);
      if (m) { meia++; expect(m).toBe(e); }
      if (!e) continue;
      n++;
      expect(especiesDoBloco(Math.floor(x / BLOCO_F2), Math.floor(z / BLOCO_F2), s)).toContain(e);
      expect(e.nicho.floresta).toBeGreaterThan(0);
    }
    expect(n).toBeGreaterThan(500);
    expect(meia / n).toBeGreaterThan(0.4);
    expect(meia / n).toBeLessThan(0.6);
  });
});
