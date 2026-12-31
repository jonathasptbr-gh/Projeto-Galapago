/** O que a geração guarda em grade: a mistura dos quatro nós, o nó mais perto onde é ele que vale, e o mesmo número em qualquer ordem de pergunta. */
import { describe, expect, it } from 'vitest';
import { sal } from '../src/sim/mapa/campo';
import { coberturaDoChao, porteDaGrama, temAguaPerto, tomDoAlto } from '../src/sim/mapa/cobertura_montanha';
import { baciasDescritasNaArea } from '../src/sim/mapa/hidrografia';
import { ALCANCE_MARGEM, margemDaMontanha, margemPodeChegar } from '../src/sim/mapa/margem_montanha';
import { florNaMata, motivosNaArea, porteNaMata, terraDaTrilha, tomNaMata } from '../src/sim/mapa/mata_zonas';
import { primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm, encostaDePedra, pedraEm } from '../src/sim/mapa/montanha_pedra';
import { BASE_DAS_FORMAS, LONGE_DO_RELEVO, alturaProcedural, baseJogo, beiraDoAltoDoRelevo, distanciaDaAguaDoRelevo } from '../src/sim/mapa/relevo';
import { chaoComFormas, type ChaoDeBase } from '../src/sim/mapa/relevo_formas';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { clamp01, ruidoValor, smoothstep } from '../src/sim/mapa/ruido';

const SEMENTES = [42, 7, 20261130];
type Ponto = readonly [number, number];
type Conta = (x: number, z: number, s: number) => number;

/** A média dos quatro nós de `passo` (u) em volta do ponto. */
function entreNos(no: (x: number, z: number) => number, passo: number, x: number, z: number): number {
  const u = x / passo, v = z / passo, i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k, q = (a: number, b: number): number => no(a * passo, b * passo);
  return (q(i, k) * (1 - fx) + q(i + 1, k) * fx) * (1 - fz) + (q(i, k + 1) * (1 - fx) + q(i + 1, k + 1) * fx) * fz;
}

/** Pontos soltos em volta dos rios do alto da montanha. */
function juntoDaAgua(s: number): Ponto[] {
  const m = primeiraMontanha(s), out: Ponto[] = [];
  for (const b of baciasDescritasNaArea(m.x - 330, m.z - 330, m.x + 330, m.z + 330, s, baseJogo)) for (const r of b.rios) {
    for (let i = 2; i < r.niveis.length; i += 9) {
      const x = r.pontos[i * 2], z = r.pontos[i * 2 + 1];
      if (somaDaMontanha(x, z, s) > 6) for (let q = 0; q < 6; q++) out.push([x + 2.7 * q * Math.cos(i + q), z + 2.7 * q * Math.sin(i + q)]);
    }
  }
  return out.slice(0, 900);
}

/** Pontos soltos nas clareiras e em volta delas. */
const naMata = (s: number): Ponto[] => motivosNaArea(-500, -500, 500, 500, s).slice(0, 60).flatMap((n) => Array.from({ length: 12 }, (_, q): Ponto => [n.x + 1.13 * q * Math.cos(q), n.z + 1.13 * q * Math.sin(q)]));

/** O que a água perto e a dobra do morro devolvem de grama no nó. */
function abrigoNoNo(x: number, z: number, s: number): number {
  const S = (a: number, b: number): number => somaDaMontanha(a, b, s), umido = 1 - smoothstep(2.5, 13, distanciaDaAguaDoRelevo(x, z, 13, s));
  return 0.6 * umido + 0.2 * Math.max(-1, Math.min(1, ((S(x + 9, z) + S(x - 9, z) + S(x, z + 9) + S(x, z - 9)) / 4 - S(x, z)) / 1.6));
}

describe.each(SEMENTES)('semente %i', (s) => {
  it('a margem da montanha mistura a distância, a força e o lago dos nós de 1 u', () => {
    const soma = { forca: 0, parada: 0 }, erros: string[] = [];
    for (const [x, z] of juntoDaAgua(s)) {
      const no = (a: number, b: number): ReturnType<typeof beiraDoAltoDoRelevo> => beiraDoAltoDoRelevo(a, b, ALCANCE_MARGEM + 2, s);
      const forca = entreNos((a, b) => no(a, b).forca, 1, x, z), parada = entreNos((a, b) => no(a, b).parada, 1, x, z);
      // Chão baixo, plano e verde: a margem comum é o quanto a água é lago.
      const m = margemDaMontanha(x, z, s, 0, 0, 1, { zona: 0, dist: 0, forca: 0, pedra: 0, suave: 0, comum: 0 });
      if (m.dist !== entreNos((a, b) => no(a, b).dist, 1, x, z) || m.forca !== forca || m.comum !== parada) erros.push(`${x},${z}`);
      soma.forca += forca;
      soma.parada += parada;
    }
    expect(erros).toEqual([]);
    expect(Math.min(soma.forca, soma.parada)).toBeGreaterThan(5);
  });

  it('se a margem chega e se há água perto quem diz é o nó mais perto, não a mistura', () => {
    let outraResposta = 0, sim = 0;
    const erros: string[] = [], limite = ALCANCE_MARGEM + 1.5, dist = (a: number, b: number): number => beiraDoAltoDoRelevo(a, b, ALCANCE_MARGEM + 2, s).dist;
    for (const [x, z] of juntoDaAgua(s)) {
      const chega = dist(Math.round(x), Math.round(z)) < limite, molhado = distanciaDaAguaDoRelevo(4 * Math.round(x / 4), 4 * Math.round(z / 4), 13, s) < 13;
      if (margemPodeChegar(x, z, s) !== chega || temAguaPerto(x, z, s) !== (molhado && chega)) erros.push(`${x},${z}`);
      if (chega) sim++;
      if (chega !== entreNos(dist, 1, x, z) < limite) outraResposta++;
    }
    expect(erros).toEqual([]);
    expect(sim).toBeGreaterThan(50);
    expect(outraResposta).toBeGreaterThan(0);
  });

  it.each<[string, Conta, number, (s: number) => Ponto[]]>([
    ['o porte da grama na montanha', porteDaGrama, 4, juntoDaAgua],
    ['o porte do capim na mata', porteNaMata, 0.5, naMata],
    ['o tom do capim na mata', tomNaMata, 0.5, naMata],
    ['a flor do capim na mata', florNaMata, 0.5, naMata],
    ['a terra da trilha', terraDaTrilha, 0.5, naMata],
  ])('%s é a mistura dos nós, e a ordem das perguntas não muda o número', (_nome, conta, passo, onde) => {
    const pontos = onde(s), ida = pontos.map(([x, z]) => conta(x, z, s));
    expect(pontos.map(([x, z]) => entreNos((a, b) => conta(a, b, s), passo, x, z))).toEqual(ida);
    // Outro mundo no meio esvazia a grade, e a volta pergunta de trás para a frente.
    conta(0, 0, s + 1);
    expect([...pontos].reverse().map(([x, z]) => conta(x, z, s)).reverse()).toEqual(ida);
    expect(new Set(ida).size).toBeGreaterThan(20);
  });

  it('no nó, o porte da grama encurta com o alto da serra e devolve o que a água e a dobra do morro abrigam', () => {
    const erros: string[] = [];
    let curtos = 0, molhados = 0;
    for (const [px, pz] of juntoDaAgua(s)) {
      const x = 4 * Math.round(px / 4), z = 4 * Math.round(pz / 4), alto = tomDoAlto(x, z, s);
      const agua = distanciaDaAguaDoRelevo(x, z, 13, s), abrigo = abrigoNoNo(x, z, s), porte = porteDaGrama(x, z, s);
      if (Math.abs(porte - (1 - 0.58 * alto * (1 - clamp01(1.6 * abrigo)))) > 1e-12) erros.push(`${x},${z}`);
      if (porte < 0.9) curtos++;
      if (agua > 2.5 && agua < 13) molhados++;
    }
    expect(erros).toEqual([]);
    expect(Math.min(curtos, molhados)).toBeGreaterThan(10);
  });

  it('a falta de grama do chão da montanha desconta o abrigo misturado entre os nós, e no chão mais baixo só parte dele', () => {
    const m = primeiraMontanha(s), erros: string[] = [], mancha = sal(58013, s);
    let meia = 0, peloNo = 0;
    // Um remendo no pé, onde o chão não é todo de pedra.
    for (let q = 0; q < 2400; q++) {
      const x = m.x + 270 + (q % 60) * 1.3, z = m.z + Math.floor(q / 60) * 1.7, altura = q % 2 ? 15 : 60;
      // Chão plano, seco e fora do caminho e da encosta de pedra: a grama é só a mancha contra a falta.
      const c = coberturaDoChao(x, z, s, altura, 0);
      if (c.peso <= 0 || c.margem || c.queda || c.rocha > 0 || encostaDePedra(x, z, s, LONGE_DO_RELEVO) > 0 || pedraEm(x, z, s, LONGE_DO_RELEVO).bloco || caminhoEm(x, z, s, LONGE_DO_RELEVO).beira < 1.5) continue;
      const u = (altura - 9) / 103, fino = ruidoValor(x / 2.4, z / 2.4, mancha + 2), gx = 0.8 * x - 0.6 * z + 1.6 * (fino - 0.5), gz = 0.6 * x + 0.8 * z - 1.6 * (fino - 0.5);
      const lugar = smoothstep(0.2, 0.8, 0.42 * ruidoValor(gx / 21, gz / 21, mancha) + 0.34 * ruidoValor(gz / 7.3, gx / 7.3, mancha + 1) + 0.24 * fino);
      const solo = (abrigo: number): number => { const falta = -0.22 + 1.15 * u ** 0.95 - abrigo * smoothstep(0, 0.12, u); return smoothstep(falta - 0.2, falta + 0.2, lugar); };
      const certo = solo(entreNos((a, b) => abrigoNoNo(a, b, s), 4, x, z));
      if (Math.abs(c.grama - certo) > 1e-9) erros.push(`${x},${z}: ${c.grama} em vez de ${certo}`);
      if (certo > 0 && certo < 1) meia++;
      if (Math.abs(certo - solo(abrigoNoNo(4 * Math.round(x / 4), 4 * Math.round(z / 4), s))) > 1e-3) peloNo++;
    }
    expect(erros.slice(0, 3)).toEqual([]);
    expect([meia > 50, peloNo > 50]).toEqual([true, true]);
  });

  it('a altura pronta se guarda inteira: a segunda pergunta não refaz conta, e a refeita é a mesma', () => {
    let contas = 0;
    const base: ChaoDeBase = { ...BASE_DAS_FORMAS, chao: (x, z, q) => { contas++; return BASE_DAS_FORMAS.chao(x, z, q); } }, [mx, mz] = juntoDaAgua(s)[0], m = naMata(s)[0];
    // Pontos vizinhos na treliça de 0,5 u, que ficam em vagas vizinhas.
    const pontos = [[mx, mz], m, [0, 0]].flatMap(([a, b]) => Array.from({ length: 64 }, (_, q): Ponto => [Math.floor(a) + (q >> 3) / 2, Math.floor(b) + (q & 7) / 2]));
    const ler = (): number[] => pontos.map(([x, z]) => chaoComFormas(x, z, s, base)), ida = ler();
    expect(contas).toBeGreaterThanOrEqual(pontos.length);
    // Fora da ravina as formas só erguem o chão.
    expect(ida.reduce((n, h, q) => n + Math.sign(h - BASE_DAS_FORMAS.chao(...pontos[q], s)), 0)).toBeGreaterThan(20);
    contas = 0;
    expect(ler()).toEqual(ida);
    expect(contas).toBe(0);
    // Outro mundo nos mesmos pontos: o guardado é de um mundo só.
    const deOutro = pontos.map(([x, z]) => alturaProcedural(x, z, s + 1));
    expect(deOutro.filter((h, q) => h !== ida[q]).length).toBeGreaterThan(pontos.length / 2);
    expect([...pontos].reverse().map(([x, z]) => alturaProcedural(x, z, s)).reverse()).toEqual(ida);
    RELEVO_NOVO.ligada = false;
    try { expect(ler()).toEqual(pontos.map(([x, z]) => BASE_DAS_FORMAS.chao(x, z, s))); } finally { RELEVO_NOVO.ligada = true; }
  });
});
