// O INCÊNDIO MEDIDO: em janelas de verdade (várias sementes e lugares), um tiro acende o mato perto do meio e o fogo corre
// até apagar. Diz quantas células queimam por estação (média e pior), quantas ardem ao mesmo tempo, por quanto tempo e quanto
// custa cada passo da regra na CPU do Node. Não mede desenho; o aparelho é ~4× mais lento que aqui.
// Diz também quanto o pulo ao lado do fogo pequeno, no verde, o segura.
// Rodar: `GALAPAGO_INCENDIO=1 tools/bench.sh bench/incendio.test.ts` (fora do CI, ~1 min). `=2` detalha por lugar,
// `GALAPAGO_INCENDIO_QUANDO=verão` mede só uma estação e `GALAPAGO_INCENDIO_VENTO=2` muda o vento do clima (0,55: dia limpo).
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

const LIGADO = !!process.env.GALAPAGO_INCENDIO, DT = 1 / 30, TETO_S = Number(process.env.GALAPAGO_INCENDIO_S ?? 420);
/** Semente e canto da janela. */
const LUGARES: readonly (readonly [number, number, number])[] = [[42, 0, 0], [42, 320, -240], [7, -160, 96], [7, 480, 480], [1234, 0, -400], [1234, -640, 160], [99, 240, 240], [99, -320, -320], [2024, 80, 560], [2024, -480, 0], [5, 400, 80], [5, -80, -720]];
/** Rótulo, estação e fração dela. */
const QUANDO: readonly (readonly [string, number, number])[] = [['primavera', 0, 0.5], ['verão', 1, 0.5], ['outono, começo', 2, 0.1], ['outono, fim', 2, 0.9], ['inverno', 3, 0.5]];

interface Queima { queimadas: number; terra: number; pico: number; segundos: number; msMedio: number; msPior: number; msFumaca: number; enfumacada: number; biomas: Record<string, number> }

function preparar([semente, ox, oz]: readonly [number, number, number]) {
  const mapa = new GerenciadorJanela(ox, oz, semente).mapa, veg = gerarVegetacaoDaJanela(mapa);
  return { mapa, veg, superficie: superficieDaJanela(mapa, veg), agua: campoAguaDaJanela(mapa, aguaJson) };
}

function queimar({ mapa, veg, superficie, agua }: ReturnType<typeof preparar>, estacao: number, fracao: number, ambiente = Number(process.env.GALAPAGO_INCENDIO_VENTO ?? 0.55)): Queima | null {
  const fogo: Fogo = fogoDaJanela(mapa, veg, [], fogoJson), vento = new Vento(ventoJson), L = fogo.largura, [ox, oz] = fogo.origem;
  vento.ambiente = ambiente;
  vento.semente = mapa.semente;
  vento.centro = { x: ox + L / 2, y: oz + L / 2 };
  vento.avancar(20);
  const amb: AmbienteFogo = {
    vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: securaDoTempo(estacao, fracao, 0, fogoJson), crescimento: crescimentoDaEstacao(estacao, fogoJson), dias: DT / 386,
    neveEm: (x, z) => superficie.neveEm(ox + x + 0.5, oz + z + 0.5),
    ventoEm: (x, z) => vento.vetor({ x: ox + x + 0.5, y: oz + z + 0.5 }),
  };
  let aceso = false;
  for (let r = 0; r < 30 && !aceso; r++) for (let a = 0; a < 8 && !aceso; a++) aceso = fogo.acender({ x: Math.floor(40 + r * Math.cos(a)), y: Math.floor(40 + r * Math.sin(a)) }, amb, agua);
  if (!aceso) return null;
  const fumaca = new Fumaca(L, fogo.altura, fogo.origem, fogoJson), noVento = (x: number, z: number): { x: number; y: number } => vento.vetor({ x, y: z });
  let pico = 0, segundos = 0, soma = 0, n = 0, msPior = 0, somaFumaca = 0, enfumacada = 0;
  const marca = new Uint8Array(L * fogo.altura);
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
    for (let i = 0; i < marca.length; i++) if (fogo.calor[i] > 0) { marca[i] = 1; q++; }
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
  return { queimadas, terra, pico, segundos: Math.round(segundos), msMedio: soma / n, msPior, msFumaca: somaFumaca / n, enfumacada, biomas };
}

/** Células que um fogo no verde queima, com um pulo de 3 m ao lado dele `quando` s depois (`null`: sem pulo). */
function comPulo(bioma: 'campo' | 'floresta', quando: number | null, k: number): number {
  const N = 21, fogo = new Fogo(N, N, [k * 7, k * 3], k + 1, fogoJson), vento = new Vento(ventoJson), rumo = (k * Math.PI) / 4, c = { x: k * 7 + 10.5, y: k * 3 + 10.5 };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) fogo.definirCelula({ x, y }, fichaDaCelula(bioma, null, bioma === 'floresta', fogoJson));
  vento.ambiente = 0.55;
  vento.centro = c;
  const amb: AmbienteFogo = { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: 0.3, crescimento: 0, dias: 0, ventoEm: (x, z) => vento.vetor({ x: k * 7 + x + 0.5, y: k * 3 + z + 0.5 }) };
  fogo.acender({ x: 10, y: 10 }, amb);
  let pulou = false;
  for (let t = 0; t < 60; t += DT) {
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

describe.runIf(LIGADO)('a queimada que fica', () => {
  it('quanto pesa no save e quanto custa a troca de janela com o incêndio', { timeout: 120_000 }, () => {
    for (const lugar of LUGARES.slice(0, 4)) {
      const [semente, ox, oz] = lugar, { mapa, veg } = preparar(lugar), fogo = fogoDaJanela(mapa, veg, [], fogoJson), q = new Queimada(fogoJson), amb: AmbienteFogo = { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: 0.9, crescimento: 1, dias: DT / 386 };
      for (let r = 0; r < 30 && !fogo.queimando(); r++) fogo.acender({ x: 40 + r, y: 40 }, amb);
      for (let t = 0; t < 60; t += DT) { fogo.passo(DT, amb); q.passo(fogo, amb); }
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
      console.info(`[incendio] ${nome}: ${media((q) => q.queimadas).toFixed(0)} células em média, ${pior((q) => q.queimadas)} no pior · parte da terra ${(100 * media((q) => q.queimadas / q.terra)).toFixed(0)} %, pior ${(100 * pior((q) => q.queimadas / q.terra)).toFixed(0)} % · `
        + `ardem juntas até ${media((q) => q.pico).toFixed(0)}, pior ${pior((q) => q.pico)} · ${media((q) => q.segundos).toFixed(0)} s, pior ${pior((q) => q.segundos)} · passo ${media((q) => q.msMedio).toFixed(3)} ms, pior ${pior((q) => q.msPior).toFixed(2)} · fumaça ${media((q) => q.msFumaca).toFixed(3)} ms, até ${(100 * media((q) => q.enfumacada)).toFixed(0)} % da janela`);
      if (process.env.GALAPAGO_INCENDIO === '2') r.forEach((q, k) => console.info(`   ${LUGARES[k].join(',')}: ${q ? `${q.queimadas} de ${q.terra}, pico ${q.pico}, ${q.segundos} s, ${JSON.stringify(q.biomas)}` : 'não acendeu'}`));
    }
    expect(janelas).toHaveLength(LUGARES.length);
  });
});
