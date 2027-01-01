// O INCÊNDIO MEDIDO: em janelas de verdade (várias sementes e lugares), um tiro acende o mato perto do meio e o fogo corre
// até apagar. Diz quantas células queimam por estação (média e pior), quantas ardem ao mesmo tempo, por quanto tempo e quanto
// custa cada passo da regra na CPU do Node. Não mede desenho; o aparelho é ~4× mais lento que aqui.
// Diz também quanto o pulo ao lado do fogo pequeno, no verde, o segura, e quanto o fogo que os tiros alimentam entra na beira úmida.
// Rodar: `GALAPAGO_INCENDIO=1 tools/bench.sh bench/incendio.test.ts` (fora do CI, minutos). `=2` detalha por lugar,
// `GALAPAGO_INCENDIO_QUANDO=verão` mede só uma estação e `GALAPAGO_INCENDIO_VENTO=2` muda o vento do clima (0,55: dia limpo).
// O incêndio dura até meia hora de jogo; `GALAPAGO_INCENDIO_S` muda o teto em segundos.
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import fogoJson from '../../dados/fogo.json';
import ventoJson from '../../dados/vento.json';
import { campoAguaDaJanela, gerarVegetacaoDaJanela, superficieDaJanela } from '../src/mundo_chunks';
import { type AmbienteFogo, Fogo, crescimentoDaEstacao, fichaDaCelula, securaDoTempo } from '../src/sim/fogo';
import { fogoDaJanela } from '../src/sim/fogo_janela';
import { Fumaca } from '../src/sim/fumaca';
import { GerenciadorJanela } from '../src/sim/mapa/gerenciador';
import { Queimada } from '../src/sim/queimada';
import { Vento } from '../src/sim/vento';

const LIGADO = !!process.env.GALAPAGO_INCENDIO, DT = 1 / 30, TETO_S = Number(process.env.GALAPAGO_INCENDIO_S ?? 3000);
/** Semente e canto da janela. */
const LUGARES: readonly (readonly [number, number, number])[] = [[42, 0, 0], [42, 320, -240], [7, -160, 96], [7, 480, 480], [1234, 0, -400], [1234, -640, 160], [99, 240, 240], [99, -320, -320], [2024, 80, 560], [2024, -480, 0], [5, 400, 80], [5, -80, -720]];
/** Rótulo, estação e fração dela. */
const QUANDO: readonly (readonly [string, number, number])[] = [['primavera', 0, 0.5], ['verão', 1, 0.5], ['outono, começo', 2, 0.1], ['outono, fim', 2, 0.9], ['inverno', 3, 0.5]];

interface Queima { queimadas: number; terra: number; deNovo: number; pico: number; segundos: number; msMedio: number; msPior: number; msFumaca: number; enfumacada: number; biomas: Record<string, number> }

function preparar([semente, ox, oz]: readonly [number, number, number]) {
  const mapa = new GerenciadorJanela(ox, oz, semente).mapa, veg = gerarVegetacaoDaJanela(mapa);
  return { mapa, veg, superficie: superficieDaJanela(mapa, veg), agua: campoAguaDaJanela(mapa, aguaJson) };
}

const VENTO_DO_CLIMA = Number(process.env.GALAPAGO_INCENDIO_VENTO ?? 0.55);
/** A grade da janela, com o vento e o ar da estação. */
function montar({ mapa, veg, superficie }: ReturnType<typeof preparar>, estacao: number, fracao: number, ambiente: number): { fogo: Fogo; vento: Vento; amb: AmbienteFogo } {
  const fogo = fogoDaJanela(mapa, veg, [], fogoJson), vento = new Vento(ventoJson), L = fogo.largura, [ox, oz] = fogo.origem;
  vento.ambiente = ambiente;
  vento.semente = mapa.semente;
  vento.centro = { x: ox + L / 2, y: oz + L / 2 };
  vento.avancar(20);
  return { fogo, vento, amb: {
    vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: securaDoTempo(estacao, fracao, 0, fogoJson), crescimento: crescimentoDaEstacao(estacao, fogoJson), dias: DT / 386,
    neveEm: (x, z) => superficie.neveEm(ox + x + 0.5, oz + z + 0.5),
    ventoEm: (x, z) => vento.vetor({ x: ox + x + 0.5, y: oz + z + 0.5 }),
  } };
}

function queimar(janela: ReturnType<typeof preparar>, estacao: number, fracao: number): Queima | null {
  const { mapa, agua } = janela, { fogo, vento, amb } = montar(janela, estacao, fracao, VENTO_DO_CLIMA), L = fogo.largura;
  let aceso = false;
  for (let r = 0; r < 30 && !aceso; r++) for (let a = 0; a < 8 && !aceso; a++) aceso = fogo.acender({ x: Math.floor(40 + r * Math.cos(a)), y: Math.floor(40 + r * Math.sin(a)) }, amb, agua);
  if (!aceso) return null;
  const fumaca = new Fumaca(L, fogo.altura, fogo.origem, fogoJson), noVento = (x: number, z: number): { x: number; y: number } => vento.vetor({ x, y: z });
  let pico = 0, segundos = 0, soma = 0, n = 0, msPior = 0, somaFumaca = 0, enfumacada = 0;
  const marca = new Uint8Array(L * fogo.altura), ardia = new Uint8Array(L * fogo.altura);
  for (; segundos < TETO_S; segundos += DT) {
    vento.avancar(DT);
    const t = performance.now();
    fogo.passo(DT, amb, agua);
    const ms = performance.now() - t;
    soma += ms;
    const f = performance.now();
    fumaca.passo(DT, fogo, noVento);
    fumaca.sustos(DT, () => {});
    somaFumaca += performance.now() - f;
    n++;
    msPior = Math.max(msPior, ms);
    if (n % 15) continue;
    let q = 0;
    for (let i = 0; i < marca.length; i++) {
      const arde = Number(fogo.calor[i] > 0);
      if (arde && !ardia[i]) marca[i] = Math.min(2, marca[i] + 1);
      ardia[i] = arde;
      q += arde;
    }
    pico = Math.max(pico, q);
    enfumacada = Math.max(enfumacada, fumaca.densidade.reduce((s, d) => s + Number(d >= fogoJson.fumaca.espanta), 0) / fumaca.densidade.length);
    if (!q) break;
  }
  const biomas: Record<string, number> = {};
  let queimadas = 0, terra = 0;
  for (let i = 0; i < marca.length; i++) {
    const x = i % L, z = Math.floor(i / L);
    if (mapa.celulas[z][x] !== '~') terra++;
    if (!marca[i]) continue;
    queimadas++;
    biomas[mapa.biomas[z][x]] = (biomas[mapa.biomas[z][x]] ?? 0) + 1;
  }
  return { queimadas, terra, deNovo: marca.reduce((n, v) => n + Number(v > 1), 0), pico, segundos: Math.round(segundos), msMedio: soma / n, msPior, msFumaca: somaFumaca / n, enfumacada, biomas };
}

/** As larguras (m) cujo segundo se mede. */
const LARGURAS = [2, 5, 10, 20] as const;
interface Ritmo { bioma: string; sai: number; ate: number[]; curva: [number, number][] }

/** Da fagulha em diante, no miolo mais seco de cada bioma da janela: o segundo em que o fogo passa de uma célula e de cada largura (o maior lado do que queimou ou arde), e a área e a largura a cada 5 s. */
function crescer(janela: ReturnType<typeof preparar>, ventoDoClima: number): Ritmo[] {
  const L = 80, EM = 6, saida: Ritmo[] = [], { mapa, agua } = janela;
  for (const bioma of ['planicie', 'floresta', 'montanha']) {
    const { fogo, vento, amb } = montar(janela, 1, 0.5, ventoDoClima);
    const secas = Uint8Array.from({ length: L * L }, (_, i) => Number(fogo.seca(i, amb, agua)));
    let onde = -1, mais = 0;
    for (let z = 16; z < L - 16; z++) for (let x = 16; x < L - 16; x++) {
      if (!secas[z * L + x] || mapa.biomas[z][x] !== bioma) continue;
      let n = 0;
      for (let dz = -EM; dz <= EM; dz++) for (let dx = -EM; dx <= EM; dx++) n += secas[(z + dz) * L + x + dx];
      if (n > mais) [onde, mais] = [z * L + x, n];
    }
    // Numa ilha de seco o fogo não chega a 10 m: ali não há ritmo a medir.
    if (mais < 0.6 * (2 * EM + 1) ** 2) continue;
    fogo.acender({ x: onde % L, y: Math.floor(onde / L) }, amb, agua);
    let sai = Infinity;
    const ate = LARGURAS.map(() => Infinity), curva: [number, number][] = [];
    for (let k = 0, t = 0; t < TETO_S && ate[ate.length - 1] === Infinity; t = ++k * DT) {
      vento.avancar(DT);
      fogo.passo(DT, amb, agua);
      let x0 = L, x1 = -1, z0 = L, z1 = -1, n = 0;
      for (const i of fogo.ativos()) {
        if (fogo.calor[i] <= 0 && fogo.queimado[i] <= 0) continue;
        const x = i % L, z = Math.floor(i / L);
        [x0, x1, z0, z1, n] = [Math.min(x0, x), Math.max(x1, x), Math.min(z0, z), Math.max(z1, z), n + 1];
      }
      const largura = Math.max(x1 - x0, z1 - z0) + 1;
      if (n > 1) sai = Math.min(sai, t);
      LARGURAS.forEach((m, q) => { if (largura >= m) ate[q] = Math.min(ate[q], t); });
      if (k % Math.round(5 / DT) === 0) curva.push([n, largura]);
    }
    saida.push({ bioma, sai, ate, curva });
  }
  return saida;
}

describe.runIf(LIGADO)('o ritmo do fogo', () => {
  it('quantos segundos da fagulha a cada largura, no mato seco do verão', { timeout: 600_000 }, () => {
    const segundos = (t: number[]): string => {
      const o = t.slice().sort((a, b) => a - b), f = (v: number): string => (v === Infinity ? '—' : v.toFixed(1));
      return `${f(o[o.length >> 1])} (${f(o[0])} a ${f(o[o.length - 1])})`;
    };
    const janelas = LUGARES.map(preparar);
    for (const [nome, vento] of [['parado', 0], ['dia limpo', 0.55], ['ventania', 2]] as const) {
      const todos = janelas.map((j) => crescer(j, vento)), r = todos.flat();
      for (const bioma of ['planicie', 'floresta', 'montanha']) {
        const b = r.filter((q) => q.bioma === bioma);
        if (b.length) console.info(`[ritmo] ${nome}, ${bioma} (${b.length}): sai da célula em ${segundos(b.map((q) => q.sai))} s · ${LARGURAS.map((m, k) => `${m} m em ${segundos(b.map((q) => q.ate[k]))}`).join(' · ')}`);
      }
      if (process.env.GALAPAGO_INCENDIO === '2') todos.forEach((t, k) => { for (const q of t) console.info(`   ${LUGARES[k].join(',')} ${q.bioma}: a cada 5 s, células/largura ${q.curva.map((c) => c.join('/')).join(' ')}`); });
      expect(r.length).toBeGreaterThan(6);
    }
  });
});

/** Células que um fogo no verde queima, com um pulo de 3 m ao lado dele `quando` s depois (`null`: sem pulo). */
function comPulo(bioma: 'campo' | 'floresta', quando: number | null, k: number): number {
  const N = 21, fogo = new Fogo(N, N, [k * 7, k * 3], k + 1, fogoJson), vento = new Vento(ventoJson), rumo = (k * Math.PI) / 4, c = { x: k * 7 + 10.5, y: k * 3 + 10.5 };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) fogo.definirCelula({ x, y }, fichaDaCelula(bioma, null, bioma === 'floresta', fogoJson));
  vento.ambiente = 0.55;
  vento.centro = c;
  const amb: AmbienteFogo = { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: 0.3, crescimento: 0, dias: 0, ventoEm: (x, z) => vento.vetor({ x: k * 7 + x + 0.5, y: k * 3 + z + 0.5 }) };
  fogo.acender({ x: 10, y: 10 }, amb);
  let pulou = false;
  for (let t = 0; t < 400 && fogo.queimando(); t += DT) {
    if (quando !== null && !pulou && t >= quando) {
      // O meio da linha do pulo passa a 1,2 m do fogo.
      const a = { x: c.x - 1.2 * Math.sin(rumo) - 1.5 * Math.cos(rumo), y: c.y + 1.2 * Math.cos(rumo) - 1.5 * Math.sin(rumo) };
      vento.local.soltarAnel(a, { x: a.x + 3 * Math.cos(rumo), y: a.y + 3 * Math.sin(rumo) });
      pulou = true;
    }
    vento.avancar(DT);
    fogo.passo(DT, amb);
  }
  return fogo.queimado.reduce((n, q) => n + Number(q > 0), 0);
}

describe.runIf(LIGADO)('o pulo ao lado do fogo', () => {
  it('quanto o fogo pequeno ainda queima', () => {
    for (const bioma of ['campo', 'floresta'] as const) {
      const media = (quando: number | null): string => (Array.from({ length: 40 }, (_, k) => comPulo(bioma, quando, k)).reduce((s, n) => s + n) / 40).toFixed(1);
      console.info(`[pulo] ${bioma}: sem pulo ${media(null)} células; pulo a 0,5 s ${media(0.5)}, a 2 s ${media(2)}, a 5 s ${media(5)}`);
    }
    expect(comPulo('campo', null, 0)).toBeGreaterThan(5);
  });
});

/** Das células úmidas encostadas no que queimou, quantas queimaram também, com `tiros` (um a cada 2 s) no trecho de beira que tem mais o que queimar ao lado. `null`: janela sem beira. */
function naBeira(janela: ReturnType<typeof preparar>, estacao: number, fracao: number, tiros: number): { encostadas: number; queimadas: number } | null {
  const { agua } = janela, { fogo, vento, amb } = montar(janela, estacao, fracao, VENTO_DO_CLIMA), L = fogo.largura, n = L * L, ardeu = new Uint8Array(n);
  const pega = (i: number): boolean => fogo.podeQueimar(i) && fogo.umidade(i, amb, agua) < fogoJson.campo.umidade_nao_queima, umida = Uint8Array.from({ length: n }, (_, i) => Number(fogo.podeQueimar(i) && !pega(i)));
  const perto = (i: number, r: number, qual: (j: number) => boolean): number => { let k = 0; for (let z = Math.floor(i / L) - r; z <= Math.floor(i / L) + r; z++) for (let x = (i % L) - r; x <= (i % L) + r; x++) k += Number(x >= 0 && z >= 0 && x < L && z < L && qual(z * L + x)); return k; };
  let alvo = -1, mais = 0;
  for (let i = 0; i < n; i++) {
    if (!umida[i] || Math.min(i % L, Math.floor(i / L)) < 10 || Math.max(i % L, Math.floor(i / L)) > L - 11) continue;
    const nota = Math.min(20, perto(i, 3, (j) => umida[j] > 0)) + perto(i, 4, pega);
    if (nota > mais) [alvo, mais] = [i, nota];
  }
  if (alvo < 0) return null;
  for (let t = 0, k = 0; t < TETO_S && (k < tiros || fogo.queimando()); t += DT) {
    if (k < tiros && t >= 2 * k) {
      k++;
      // O mais perto do alvo que ainda pega, longe do que já arde; a úmida que já secou vem primeiro.
      let onde = -1, melhor = -Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.hypot((i % L) - (alvo % L), Math.floor(i / L) - Math.floor(alvo / L));
        if (d > 7 || fogo.queimado[i] > 0 || !pega(i)) continue;
        const nota = 20 * umida[i] - d - 3 * perto(i, 1, (j) => fogo.calor[j] > 0);
        if (nota > melhor) [onde, melhor] = [i, nota];
      }
      if (onde >= 0) fogo.acender({ x: onde % L, y: Math.floor(onde / L) }, amb, agua);
    }
    vento.avancar(DT);
    fogo.passo(DT, amb, agua);
    for (const i of fogo.quentes()) if (fogo.calor[i] > 0) ardeu[i] = 1;
  }
  let encostadas = 0, queimadas = 0;
  for (let i = 0; i < n; i++) if (umida[i] && perto(i, 1, (j) => ardeu[j] > umida[j])) { encostadas++; queimadas += ardeu[i]; }
  return { encostadas, queimadas };
}

describe.runIf(LIGADO)('a beira úmida', () => {
  it('quanto o fogo entra nela, com um tiro e alimentado por 45', { timeout: 900_000 }, () => {
    const janelas = LUGARES.map(preparar);
    for (const [nome, estacao, fracao] of QUANDO.slice(0, 4).filter(([q]) => q.includes(process.env.GALAPAGO_INCENDIO_QUANDO ?? ''))) for (const tiros of [1, 45]) {
      const r = janelas.map((j) => naBeira(j, estacao, fracao, tiros)).filter((q) => q !== null), soma = (f: (q: { encostadas: number; queimadas: number }) => number): number => r.reduce((s, q) => s + f(q), 0);
      console.info(`[beira] ${nome}, ${tiros} tiro(s): queimam ${soma((q) => q.queimadas)} das ${soma((q) => q.encostadas)} células úmidas encostadas no fogo, em ${r.length} janelas`);
      expect(r.length).toBeGreaterThan(6);
    }
  });
});

describe.runIf(LIGADO)('a queimada que fica', () => {
  it('quanto pesa no save e quanto custa a troca de janela com o incêndio', { timeout: 120_000 }, () => {
    for (const lugar of LUGARES.slice(0, 4)) {
      const [semente, ox, oz] = lugar, { mapa, veg } = preparar(lugar), fogo = fogoDaJanela(mapa, veg, [], fogoJson), q = new Queimada(fogoJson), amb: AmbienteFogo = { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: 0.9, crescimento: 1, dias: DT / 386 };
      for (let r = 0; r < 30 && !fogo.queimando(); r++) fogo.acender({ x: 40 + r, y: 40 }, amb);
      for (let t = 0; t < 600 && fogo.queimando(); t += DT) { fogo.passo(DT, amb); q.passo(fogo, amb); }
      const texto = q.texto(fogo), nova = (dx: number): Fogo => { const j = preparar([semente, ox + dx, oz]); return fogoDaJanela(j.mapa, j.veg, [], fogoJson); }, trocas: string[] = [];
      let antes = fogo;
      for (const dx of [16, 32, 480, 0]) {
        const g = nova(dx), t = performance.now();
        g.copiarSobreposicaoDe(antes, g.origem[0] - antes.origem[0], 0);
        q.sair(antes, g);
        q.entrar(g, antes);
        trocas.push((performance.now() - t).toFixed(1));
        antes = g;
      }
      console.info(`[queimada] ${lugar.join(',')}: ${fogo.queimado.reduce((n, v) => n + Number(v > 0), 0)} células, ${texto.length} letras no save, trocas de ${trocas.join(', ')} ms`);
      expect(texto.length).toBeGreaterThan(0);
    }
  });
});

describe.runIf(LIGADO)('a queimada no teto', () => {
  it('quanto pesa e quanto custa com todos os blocos guardados e queimados', { timeout: 120_000 }, () => {
    const L = 80, q = new Queimada(fogoJson), nova = (x: number): Fogo => { const f = new Fogo(L, L, [x, 0], 1, fogoJson); for (let i = 0; i < L * L; i++) f.definirCelula({ x: i % L, y: Math.floor(i / L) }, fichaDaCelula('floresta', 'mata', true, fogoJson)); return f; };
    const queimar = (f: Fogo): Fogo => { for (let i = 0; i < L * L; i++) f.restaurar(i, ((i * 7919) % 97) / 99, ((i * 104729) % 89) / 91, ((i * 1299709) % 83) / 85); return f; };
    for (let w = 0; w * 25 < fogoJson.longe.blocos + 25; w++) q.sair(queimar(nova(w * L)), null);
    const aqui = queimar(nova(-L)), ali = nova(-L + 16), ms = (f: () => unknown): string => { const t = performance.now(); f(); return (performance.now() - t).toFixed(1); };
    const primeiro = ms(() => q.texto(aqui)), outro = ms(() => q.texto(aqui)), troca = ms(() => { q.passo(aqui, { secura: 0.3, chuva: 0, neve: 0, crescimento: 1, dias: 0.1 }); q.sair(aqui, ali); q.entrar(ali, aqui); });
    console.info(`[queimada] no teto: ${q.texto(ali).length} letras; texto de ${primeiro} ms na primeira vez e ${outro} ms depois; troca de ${troca} ms`);
    expect(q.guarda).toBe(true);
  });
});

describe.runIf(LIGADO)('o incêndio de um tiro', () => {
  it('quanto queima e quanto custa, por estação', { timeout: 600_000 }, () => {
    const janelas = LUGARES.map(preparar);
    for (const [nome, estacao, fracao] of QUANDO.filter(([q]) => q.includes(process.env.GALAPAGO_INCENDIO_QUANDO ?? ''))) {
      const r = janelas.map((j) => queimar(j, estacao, fracao)), v = r.filter((q) => q !== null);
      const media = (f: (q: Queima) => number): number => v.reduce((s, q) => s + f(q), 0) / v.length, pior = (f: (q: Queima) => number): number => Math.max(...v.map(f));
      console.info(`[incendio] ${nome}: ${media((q) => q.queimadas).toFixed(0)} células em média, ${pior((q) => q.queimadas)} no pior, até ${pior((q) => q.deNovo)} delas mais de uma vez · parte da terra ${(100 * media((q) => q.queimadas / q.terra)).toFixed(0)} %, pior ${(100 * pior((q) => q.queimadas / q.terra)).toFixed(0)} % · `
        + `ardem juntas até ${media((q) => q.pico).toFixed(0)}, pior ${pior((q) => q.pico)} · ${media((q) => q.segundos).toFixed(0)} s, pior ${pior((q) => q.segundos)} · passo ${media((q) => q.msMedio).toFixed(3)} ms, pior ${pior((q) => q.msPior).toFixed(2)} · fumaça ${media((q) => q.msFumaca).toFixed(3)} ms, até ${(100 * media((q) => q.enfumacada)).toFixed(0)} % da janela`);
      if (process.env.GALAPAGO_INCENDIO === '2') r.forEach((q, k) => console.info(`   ${LUGARES[k].join(',')}: ${q ? `${q.queimadas} de ${q.terra}, pico ${q.pico}, ${q.segundos} s, ${JSON.stringify(q.biomas)}` : 'não acendeu'}`));
    }
    expect(janelas).toHaveLength(LUGARES.length);
  });
});
