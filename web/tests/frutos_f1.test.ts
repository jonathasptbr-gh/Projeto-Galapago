import { describe, expect, it } from 'vitest';
import { lerComCopas } from './copas_classicas';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { planejarFlora, resumoDaFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { comRaizes, type FloraAsset } from '../src/flora_detalhada';
import { curvarPonto, direcaoLocal } from '../src/sim/curva_arvore';
import { DOBRA_RIGIDEZ } from '../src/sim/dobra_arvore';
import {
  ancorasDoAsset, CASCA_MAX, contagemVazia, ESPECIES_FRUTO, estadoDoFruto, fenologiaDe, fracaoDoAno, novosBuffersFruto,
  PASSO_FRUTO, pontosDoFruto, preencherFrutos, ROLA_NO_CHAO, type FaseFruto,
} from '../src/sim/frutos';
import especiesJson from '../../dados/flora_especies.json';

/**
 * Item 2 (F1) — a camada de fruto provada pela regra: fenologia contra as
 * estações declaradas de cada espécie, e o plano em várias sementes e janelas
 * (nenhuma coordenada fixa).
 */
const JANELAS: ReadonlyArray<[number, number, number]> = [
  [42, 96, 144],
  [7, 48, 48],
  [1234, -64, 32],
  [99, 160, -96],
];
// Fim das copas de reserva: a copa clássica e as âncoras cruas vêm da oficina.
const base = lerComCopas('flora.json') as FloraAsset;
const f1 = lerComCopas('flora_f1.json') as FloraAsset;
const BRUTAS = (f1.meta as { ancoras: Record<string, number[][]> }).ancoras;
/** As âncoras como o jogo as usa: na casca da copa (`carregarFloraF1`). */
const ANCORAS = ancorasDoAsset(BRUTAS, f1.meshes);
const RESUMO = resumoDaFlora({ ...comRaizes({ meshes: { ...base.meshes, ...f1.meshes } }), ancoras: ANCORAS } as never);

const planos = new Map<string, PlanoFlora>();
function plano(s: number, x: number, z: number): PlanoFlora {
  const k = `${s},${x},${z}`;
  if (!planos.has(k)) {
    const mapa = gerarJanela(x, z, s);
    const veg = gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO, semTufos: true, perfilFlora: 'f1' });
    planos.set(k, planejarFlora(mapa, veg, RESUMO, { alturaChao: (px, pz) => alturaJogoEm(px, pz, s) }));
  }
  return planos.get(k)!;
}

/** Janelas do ano (fração) de cada estação em `flora_especies.json`. */
const ESTACAO: Record<string, [number, number]> = {
  primavera: [0, 0.25], verao: [0.25, 0.5], outono: [0.5, 0.75], inverno: [0.75, 1], verao_outono: [0.25, 0.75],
};
const dentro = (t: number, [a, b]: [number, number]) => t >= a && t < b;
/** T2b: as F0 com flor (fora do registro F1): a tília floresce no verão (operador) e solta a semente no outono. */
const ESTACOES_F0: Record<string, { flor: string; fruto: string }> = { tilia: { flor: 'verao', fruto: 'outono' } };
/** As frutas das árvores (F1 e a tília F0); a F2 tem o próprio teste, `f2_arbustos.test.ts`. */
const F1 = ESPECIES_FRUTO.filter((e) => e in especiesJson.especies || e in ESTACOES_F0);

/** Frutos sintéticos (sorteios espalhados) de uma espécie, fase a fase ao longo do ano. */
function anoDaEspecie(especie: string, passos = 448, frutos = 300): Map<FaseFruto, number[]> {
  const fen = fenologiaDe(especie)!;
  const porFase = new Map<FaseFruto, number[]>();
  for (let p = 0; p < passos; p++) {
    const t = p / passos;
    for (let i = 0; i < frutos; i++) {
      const e = estadoDoFruto(fen, t, (i * 0.618034) % 1, (i * 0.414214 + 0.1) % 1, (i * 0.732051 + 0.3) % 1);
      if (e.fase === 'nada') continue;
      const l = porFase.get(e.fase) ?? [];
      l.push(t);
      porFase.set(e.fase, l);
    }
  }
  return porFase;
}

describe('item 2 — fenologia dos frutos', () => {
  it('toda espécie com âncora (F1, e a tília F0 desde o T2b) tem fenologia, e só elas', () => {
    const F0_ANCORAS = (base.meta as { ancoras: Record<string, number[][]> }).ancoras;
    const comAncora = new Set([...Object.keys(ANCORAS), ...Object.keys(F0_ANCORAS)].map((k) => k.split('_')[0].toLowerCase()));
    expect([...comAncora].sort()).toEqual([...F1].sort());
  });

  it.each(F1)('%s: flor na estação da flor e maduro na estação do fruto (flora_especies.json)', (especie) => {
    const decl = (especiesJson.especies as Record<string, { estacoes: { flor: string; fruto: string } }>)[especie]?.estacoes ?? ESTACOES_F0[especie];
    const ano = anoDaEspecie(especie);
    const flor = ano.get('flor') ?? [];
    if (decl.flor === 'nenhuma') expect(flor.length).toBe(0);
    else expect(flor.filter((t) => dentro(t, ESTACAO[decl.flor])).length / flor.length).toBeGreaterThan(0.95);
    const maduro = ano.get('maduro')!;
    expect(maduro.length).toBeGreaterThan(0);
    // O fruto vira maduro dentro da estação declarada (a pinha segura na árvore até o inverno).
    expect(maduro.filter((t) => dentro(t, ESTACAO[decl.fruto])).length / maduro.length).toBeGreaterThan(0.6);
    // Ordem do ciclo: a flor vem antes do verde, o verde antes do maduro.
    const media = (l: number[] | undefined) => (l && l.length ? l.reduce((a, b) => a + b, 0) / l.length : NaN);
    if (flor.length) expect(media(flor)).toBeLessThan(media(ano.get('verde')));
    expect(media(ano.get('verde'))).toBeLessThan(media(maduro));
  });

  it('o maduro cai no chão ou some na árvore, e o do chão some com o tempo', () => {
    for (const especie of F1) {
      const fen = fenologiaDe(especie)!;
      let caiu = 0, sumiu = 0;
      for (let i = 0; i < 400; i++) {
        const h = [(i * 0.618034) % 1, (i * 0.414214 + 0.1) % 1, (i * 0.732051 + 0.3) % 1] as const;
        const antes = estadoDoFruto(fen, fen.maduro + 0.02, ...h);
        if (antes.fase !== 'maduro') continue;
        const depois = estadoDoFruto(fen, fen.queda + 0.06, ...h);
        if (depois.fase === 'chao') caiu++;
        else if (depois.fase === 'nada') sumiu++;
        // O chão não guarda fruto para sempre: depois de `chao_ate` não há nada.
        expect(estadoDoFruto(fen, (fen.chaoAte + 2 * fen.espalhamento + 0.01) % 1, ...h).fase).not.toBe('chao');
      }
      expect(caiu, especie).toBeGreaterThan(0);
      expect(sumiu, especie).toBeGreaterThan(0);
    }
  });

  it('nas caducas a árvore fica sem fruto no inverno; a fração do ano vem do relógio', () => {
    for (const especie of ['macieira', 'cerejeira', 'carvalho', 'castanheiro', 'tilia']) {
      const ano = anoDaEspecie(especie);
      for (const fase of ['flor', 'verde', 'maduro'] as const) {
        expect((ano.get(fase) ?? []).filter((t) => t > 0.78).length, `${especie} ${fase}`).toBe(0);
      }
    }
    expect(fracaoDoAno({ diaNoAno: 56, diasPorAno: 112, hora: 0 })).toBeCloseTo(0.5, 9);
    expect(fracaoDoAno({ diaNoAno: 111, diasPorAno: 112, hora: 24 })).toBeCloseTo(0, 9);
  });

  it('muda aos poucos: um quarto de dia não acende nem apaga mais que 5% dos frutos', () => {
    const p = plano(42, 96, 144).frutos;
    const n = p.length / PASSO_FRUTO;
    const buf = novosBuffersFruto(n);
    let antes = preencherFrutos(p, 0, buf);
    for (let k = 1; k <= 448; k++) {
      const agora = preencherFrutos(p, k / 448, buf);
      expect(Math.abs(agora - antes)).toBeLessThanOrEqual(Math.max(3, n * 0.05));
      antes = agora;
    }
  });
});

describe('item 2 — frutos nas árvores do plano', () => {
  it('a âncora sai de dentro da copa para a casca: para fora, sem descer, e com poucas folhas à frente', () => {
    let andaram = 0, total = 0;
    for (const nome of Object.keys(BRUTAS)) {
      const folhas = f1.meshes[`Folhas_${nome}`].v;
      BRUTAS[nome].forEach((a, i) => {
        const b = ANCORAS[nome][i];
        total++;
        const passo = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        expect(passo).toBeLessThanOrEqual(CASCA_MAX + 1e-9);
        expect(b[1]).toBeGreaterThanOrEqual(a[1] - 1e-9);
        if (passo > 0.05) {
          andaram++;
          expect(Math.hypot(b[0], b[2])).toBeGreaterThan(Math.hypot(a[0], a[2]));
        }
        // Folhas mais longe do eixo que a âncora nova, no cone dela: poucas.
        let fora = 0;
        const r = Math.hypot(b[0], b[2]);
        for (let k = 0; k < folhas.length; k += 3) {
          if (Math.hypot(folhas[k] - b[0], folhas[k + 1] - b[1], folhas[k + 2] - b[2]) < 0.6 && Math.hypot(folhas[k], folhas[k + 2]) > r + 0.3) fora++;
        }
        expect(fora, nome).toBeLessThan(40);
      });
    }
    // As folhosas tinham a ponta do galho enterrada; a conífera já está fora.
    expect(andaram / total).toBeGreaterThan(0.6);
  });

  // Um caso por janela: cada um gera e memoriza o plano dela, que os casos
  // seguintes só leem.
  it.each(JANELAS)('em toda janela as árvores F1 dão fruto, que fica na copa da árvore e cai em volta dela: semente %i, janela %i,%i', (s, x, z) => {
    const p = plano(s, x, z).frutos;
    expect(p.length % PASSO_FRUTO).toBe(0);
    expect(p.length / PASSO_FRUTO, `${s} ${x},${z}`).toBeGreaterThan(200);
    // Só os frutos das árvores F1 (os cogumelos da F2 ficam no chão: `f2_arbustos.test.ts`).
    const indicesF1 = new Set(F1.map((e) => ESPECIES_FRUTO.indexOf(e)));
    for (let o = 0; o < p.length; o += PASSO_FRUTO) {
      if (!indicesF1.has(p[o + 10])) continue;
      const [gx, gy, gz, cx, cy, cz, bx, by, bz, rigidez] = p.slice(o, o + 10);
      // B50: o 10º número é a rigidez da árvore (o vento do fruto), na faixa dela.
      expect(rigidez).toBeGreaterThanOrEqual(DOBRA_RIGIDEZ[0]);
      expect(rigidez).toBeLessThanOrEqual(DOBRA_RIGIDEZ[1]);
      // No alto da árvore, dentro do raio da copa (âncoras até ~2,6 u da malha × escala ≤ 1,2).
      expect(gy - by).toBeGreaterThan(0.5);
      expect(Math.hypot(gx - bx, gz - bz)).toBeLessThan(3.2 * 1.2 + 2.5);
      // O ponto no chão: em volta da projeção do galho, no chão do relevo (ou NaN = água).
      expect(Math.hypot(cx - gx, cz - gz)).toBeLessThanOrEqual(ROLA_NO_CHAO + 1e-6);
      if (Number.isNaN(cy)) expect(aguaComBordaEm(cx, cz, s).borda).toBeGreaterThan(0);
      else expect(cy).toBeCloseTo(alturaJogoEm(cx, cz, s), 5);
    }
  });

  it('o fruto acompanha a árvore curvada da beira e o porte dela', () => {
    let curvadas = 0, paraAgua = 0;
    for (const [s, x, z] of JANELAS) {
      const pl = plano(s, x, z);
      // As árvores com fruto: tronco F1 com âncora, na ordem do plano.
      const troncos = pl.itens.filter((i) => i.tipo === 'tronco' && ANCORAS[i.malha.replace(/^Troncos_/, '')]);
      let o = 0;
      for (const t of troncos) {
        const chave = t.malha.replace(/^Troncos_/, '');
        const especie = chave.split('_')[0].toLowerCase();
        // A mesma árvore, a mesma conta: refaz com pontosDoFruto e compara
        // (E3c: a árvore de fruto comível fica com cerca de metade).
        const refeito: number[] = [];
        const n = pontosDoFruto({ especie, ancoras: ANCORAS[chave], x: t.x, y: t.y, z: t.z, giro: t.giro, escala: t.escala, ...(t.curva ? { curva: t.curva } : {}) },
          (px, pz) => alturaJogoEm(px, pz, s), null, refeito);
        expect(n).toBeLessThanOrEqual(ANCORAS[chave].length * fenologiaDe(especie)!.porAncora);
        const meus = pl.frutos.slice(o * PASSO_FRUTO, (o + n) * PASSO_FRUTO);
        o += n;
        for (let k = 0; k < n; k++) {
          for (const j of [0, 1, 2, 6, 7, 8, 9, 10, 11]) expect(meus[k * PASSO_FRUTO + j]).toBeCloseTo(refeito[k * PASSO_FRUTO + j], 4);
        }
        // Porte: a altura do fruto sobre a base, dividida pela escala da árvore,
        // cai na faixa das âncoras da malha (o cacho pende até 0,75 × o raio dele).
        if (!t.curva) {
          const ys = ANCORAS[chave].map((a) => a[1]);
          const cacho = fenologiaDe(especie)!.cacho;
          for (let k = 0; k < n; k++) {
            const yl = (meus[k * PASSO_FRUTO + 1] - t.y) / t.escala[1];
            expect(yl).toBeGreaterThanOrEqual(Math.min(...ys) - 0.75 * cacho - 1e-4);
            expect(yl).toBeLessThanOrEqual(Math.max(...ys) + 1e-4);
          }
          continue;
        }
        curvadas++;
        // Curvada: o fruto sai do lugar da árvore reta na direção da água.
        const [wx, wz] = direcaoLocal(t.curva[0], t.curva[1], -t.giro);
        let desloc = 0;
        const c = { dx: t.curva[0], dz: t.curva[1], angulo: t.curva[2], comprimento: t.curva[3] };
        for (const a of ANCORAS[chave]) {
          const q = curvarPonto(a as [number, number, number], c);
          desloc += (q[0] - a[0]) * t.curva[0] + (q[2] - a[2]) * t.curva[1];
        }
        expect(desloc).toBeGreaterThan(0);
        // E3c: com metade dos frutos a média em volta da base fica ruidosa;
        // compara cada fruto com o da mesma árvore reta (o mesmo sorteio).
        const reto: number[] = [];
        pontosDoFruto({ especie, ancoras: ANCORAS[chave], x: t.x, y: t.y, z: t.z, giro: t.giro, escala: t.escala },
          (px, pz) => alturaJogoEm(px, pz, s), null, reto);
        let somaDot = 0;
        for (let k = 0; k < n; k++) somaDot += (meus[k * PASSO_FRUTO] - reto[k * PASSO_FRUTO]) * wx + (meus[k * PASSO_FRUTO + 2] - reto[k * PASSO_FRUTO + 2]) * wz;
        if (somaDot > 0) paraAgua++;
      }
      // Depois dos frutos das árvores, só os cogumelos da F2 (no chão, sem vento).
      for (let k = o * PASSO_FRUTO; k < pl.frutos.length; k += PASSO_FRUTO) {
        expect(F1.includes(ESPECIES_FRUTO[pl.frutos[k + 10]])).toBe(false);
        expect(pl.frutos[k + 9]).toBe(0);
      }
    }
    expect(curvadas).toBeGreaterThan(3);
    expect(paraAgua / curvadas).toBeGreaterThan(0.9);
  });

  it('as estações se veem nas janelas: flor na primavera, verde no verão, maduro e chão no outono, árvore quase vazia no inverno', () => {
    for (const [s, x, z] of JANELAS) {
      const p = plano(s, x, z).frutos;
      const buf = novosBuffersFruto(p.length / PASSO_FRUTO);
      const em = (t: number) => { const c = contagemVazia(); const vis = preencherFrutos(p, t, buf, c); return { c, vis }; };
      const prim = em(0.08), ver = em(0.35), out = em(0.62), inv = em(0.88);
      const k = `${s} ${x},${z}`;
      expect(prim.c.flor, k).toBeGreaterThan(prim.c.verde + prim.c.maduro);
      expect(ver.c.verde, k).toBeGreaterThan(ver.c.flor + ver.c.chao);
      expect(out.c.maduro + out.c.chao, k).toBeGreaterThan(out.c.verde);
      const naArvoreInv = inv.c.flor + inv.c.verde + inv.c.maduro;
      expect(naArvoreInv, k).toBeLessThan(0.15 * (out.c.maduro + out.c.verde));
      // Só o que é visível vai ao buffer, e a matriz é escala + posição.
      expect(out.vis).toBeLessThanOrEqual(out.c.flor + out.c.verde + out.c.maduro + out.c.chao + out.c.podre);
      for (let i = 0; i < out.vis; i++) {
        expect(buf.matrizes[i * 16]).toBeGreaterThan(0);
        expect(buf.matrizes[i * 16 + 1]).toBe(0);
        expect(Number.isFinite(buf.matrizes[i * 16 + 13])).toBe(true);
      }
    }
  });

  it('é determinístico: a mesma janela dá os mesmos frutos', () => {
    const [s, x, z] = JANELAS[1];
    const mapa = gerarJanela(x, z, s);
    const veg = gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO, semTufos: true, perfilFlora: 'f1' });
    const outro = planejarFlora(mapa, veg, RESUMO, { alturaChao: (px, pz) => alturaJogoEm(px, pz, s) }).frutos;
    expect(outro).toEqual(plano(s, x, z).frutos);
  });
});
