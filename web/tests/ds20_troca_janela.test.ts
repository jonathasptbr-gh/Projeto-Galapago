/** DS20: o quadro da troca de janela faz menos, e o que se vê e se sorteia é o mesmo. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { MAX_EDICOES, criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { gerarVegetacaoDaJanela } from '../src/mundo_chunks';
import { CenarioVivo, DEFS_CENA, type ContextoCena, type Ser } from '../src/sim/cenario_vivo';
import { leituraContinua, type TrocaDeJanela } from '../src/sim/continuidade';
import { fogoDaJanela, serraDoFogo } from '../src/sim/fogo_janela';
import { MARGEM_RAVINAS, estaticoDaJanela } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { entregarLajes, lajesMudadas, type Laje } from '../src/sim/mapa/lajes_montanha';
import { BASE_DAS_FORMAS, alturaProcedural } from '../src/sim/mapa/relevo';
import { instalarRavinas, ravinaDaCelula } from '../src/sim/mapa/relevo_formas';
import { Microfauna, type JogadorMicro } from '../src/sim/microfauna';
import { lugarDeSerra } from './apoio/lugar_de_serra';

const SEMENTES = [42, 7, 1234];
const LADO = 80;
const troca = (ax: number, az: number, bx: number, bz: number): TrocaDeJanela => ({ antes: [ax, az], agora: [bx, bz], largura: LADO, altura: LADO });
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({ x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o });
const dia: ContextoCena = { posicao: 0, noite: false };
/** Outra semente esvazia a memória das ravinas, como a da thread principal que não as leu. */
const esquecer = (semente: number): void => { ravinaDaCelula(0, 0, semente + 1, BASE_DAS_FORMAS); };
const PROIBIDA = new Proxy({}, { get: () => { throw new Error('conta a frio'); } }) as typeof BASE_DAS_FORMAS;

describe('DS20 — o Worker manda prontas as ravinas e a serra do fogo', () => {
  it.each(SEMENTES)('semente %i: as ravinas são as da conta direta, e instaladas evitam a conta', (semente) => {
    const [sx, sz] = lugarDeSerra(semente), ox = Math.floor(sx / 16) * 16, oz = Math.floor(sz / 16) * 16;
    let achadas = 0;
    for (const [x, z] of [[ox, oz], [0, 0], [-160, 240]]) {
      const mapa = gerarJanela(x, z, semente);
      const prontas = structuredClone(estaticoDaJanela(mapa).ravinas!);
      esquecer(semente);
      for (const { i, j, ravina } of prontas) {
        expect(ravinaDaCelula(i, j, semente, BASE_DAS_FORMAS)).toEqual(ravina);
        if (ravina) achadas++;
      }
      const M = MARGEM_RAVINAS, pontos = [[-M, -M], [mapa.largura + M, -M], [-M, mapa.altura + M], [mapa.largura + M, mapa.altura + M], [40.5, 40.5]].map(([a, b]) => [x + a, z + b]);
      const direto = pontos.map(([a, b]) => alturaProcedural(a, b, semente));
      esquecer(semente);
      const comRavina = prontas.find((p) => p.ravina);
      if (comRavina) expect(() => ravinaDaCelula(comRavina.i, comRavina.j, semente, PROIBIDA)).toThrow('conta a frio');
      instalarRavinas(semente, prontas);
      for (const { i, j, ravina } of prontas) expect(ravinaDaCelula(i, j, semente, PROIBIDA)).toEqual(ravina);
      expect(pontos.map(([a, b]) => alturaProcedural(a, b, semente))).toEqual(direto);
    }
    expect(achadas).toBeGreaterThan(0);
  });

  it.each(SEMENTES)('semente %i: o fogo com a serra do Worker é o da conta direta', (semente) => {
    const [sx, sz] = lugarDeSerra(semente);
    const mapa = gerarJanela(Math.floor(sx / 16) * 16 - 16, Math.floor(sz / 16) * 16 - 16, semente), veg = gerarVegetacaoDaJanela(mapa);
    const serra = structuredClone(estaticoDaJanela(mapa).serra);
    expect(serra).toEqual(serraDoFogo(mapa));
    expect(serra!.some((v) => v > 0)).toBe(true);
    const pronto = fogoDaJanela(mapa, veg, [], fogoJson, serra), direto = fogoDaJanela(mapa, veg, [], fogoJson);
    expect(pronto).toEqual(direto);
    // A serra que chega é a que vale: sem ela, a ficha é outra.
    expect(fogoDaJanela(mapa, veg, [], fogoJson, new Uint8Array(serra!.length)).carga).not.toEqual(direto.carga);
  });
});

describe('DS20 — leituraContinua', () => {
  const t = troca(0, 0, 16, 0);
  it('vale no miolo das duas janelas e fora das duas, com a folga', () => {
    expect(leituraContinua(t, 40, 40, 2)).toBe(true);
    expect(leituraContinua(t, 18, 40, 2)).toBe(true);
    expect(leituraContinua(t, -2, 40, 2)).toBe(true);
    expect(leituraContinua(t, 40, 200, 2)).toBe(true);
  });
  it('não vale para quem entrou, saiu ou está na beira de uma delas', () => {
    for (const [x, z] of [[8, 40], [88, 40], [17.9, 40], [78.1, 40], [40, 1.9], [40, 81.9], [-1.9, 40], [97.9, 40]]) {
      expect(leituraContinua(t, x, z, 2), `${x},${z}`).toBe(false);
    }
  });
});

/** O chão só tem a cova dentro da janela de agora, como a cratera; fora, a conta direta. */
function mundoComJanela() {
  const e = { origem: [0, 0] as [number, number], lajes: [] as { x: number; z: number; raio: number }[], lidas: 0 };
  const m: MundoCenaView = {
    prof: () => 0, bioma: () => 'planicie', junco: () => null, tronco: () => null,
    // Só a planta lê a grama: conta as relidas (os seres que andam lêem a altura).
    grama: () => { e.lidas++; return 1; },
    altura: (x, z) => {
      const dentro = x >= e.origem[0] && z >= e.origem[1] && x < e.origem[0] + LADO && z < e.origem[1] + LADO;
      return (dentro ? Math.sin(x) - 3 : 0) + (e.lajes.some((l) => Math.hypot(l.x - x, l.z - z) <= l.raio) ? 5 : 0);
    },
  };
  return { e, m };
}
function desenhista(semente: number) {
  const cena = new THREE.Scene(), v = criarCenarioVivoView(cena, semente, undefined, { orcamentoMs: Infinity });
  const ras = cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh, pontos = cena.getObjectByName('cenario-pontos') as THREE.Points;
  const desenho = (): number[][] => [
    Array.from(ras.instanceMatrix.array.slice(0, ras.count * 16)),
    Array.from((pontos.geometry.getAttribute('position').array as Float32Array).slice(0, pontos.geometry.drawRange.count * 3)),
  ];
  return { v, desenho };
}

describe('DS20 — janelaMudou', () => {
  it.each(SEMENTES)('semente %i: o desenho é o de reler tudo, com menos leituras, em trocas seguidas', (semente) => {
    const a = desenhista(semente), b = desenhista(semente), ma = mundoComJanela(), mb = mundoComJanela();
    let x = 60, origem: [number, number] = [0, 0], relidasA = 0, relidasB = 0, plantas = 0;
    const quadro = (): void => {
      const j = jog({ x, z: 40 });
      for (const [d, m] of [[a, ma], [b, mb]] as const) d.v.quadro(1.1, j, dia, m.m, []);
    };
    quadro();
    for (let n = 0; n < 5; n++) {
      const nova: [number, number] = [origem[0] + 16, 0], t = troca(...origem, ...nova);
      // Uma laje entrou no miolo depois da leitura (o chunk montou tarde).
      const laje = { x: x - 3, z: 40, raio: 6 };
      for (const w of [ma, mb]) { w.e.origem = nova; w.e.lajes.push(laje); }
      a.v.janelaMudou(t, [laje]);
      b.v.chaoMudou();
      const [la, lb] = [ma.e.lidas, mb.e.lidas];
      quadro();
      expect(a.desenho()).toEqual(b.desenho());
      plantas += a.desenho()[0].length;
      relidasA += ma.e.lidas - la;
      relidasB += mb.e.lidas - lb;
      origem = nova;
      x += 16;
      quadro();
      expect(a.desenho()).toEqual(b.desenho());
    }
    expect(plantas).toBeGreaterThan(0);
    expect(relidasA).toBeLessThan(relidasB * 0.8);
  });

  it('com a lista de mudanças cheia relê tudo, e segue certo', () => {
    const { v, desenho } = desenhista(42), w = mundoComJanela(), ref = desenhista(42);
    v.quadro(1.1, jog({ x: 40, z: 40 }), dia, w.m, []);
    w.e.lajes.push({ x: 40, z: 40, raio: 10 });
    v.janelaMudou(troca(0, 0, 0, 0), w.e.lajes);
    for (let n = 0; n < MAX_EDICOES + 3; n++) v.janelaMudou(troca(0, 0, 0, 0));
    v.quadro(0.01, jog({ x: 40, z: 40 }), dia, w.m, []);
    ref.v.quadro(1.1, jog({ x: 40, z: 40 }), dia, w.m, []);
    expect(desenho()).toEqual(ref.desenho());
  });

  it('as lajes que entraram e saíram da cena chegam uma vez, só as que dão chão', () => {
    lajesMudadas();
    const l = (x: number, barra?: true) => ({ x, z: 5, raio: 2, borda: [], fundo: [], livre: 1, a: 0, b: 0, c: 1, tom: 0, musgo: 0, ...(barra ? { barra } : {}) }) as Laje;
    const tirar = entregarLajes(0, 0, [l(4), l(10)]);
    const [c, ...resto] = lajesMudadas();
    expect(resto).toEqual([]);
    for (const x of [4, 10]) expect(Math.hypot(x - c.x, 5 - c.z) + 2).toBeLessThanOrEqual(c.raio + 1e-9);
    expect(lajesMudadas()).toEqual([]);
    tirar();
    expect(lajesMudadas()).toEqual([c]);
    entregarLajes(0, 0, [l(4, true)])();
    expect(lajesMudadas()).toEqual([]);
  });
});

describe('DS20 — os esquilos na troca', () => {
  /** A mata em grade, e a lista de árvores só com as da janela. */
  function mata() {
    const e = { origem: [0, 0] as [number, number], cortada: null as number | null, lidas: 0 };
    const m: MundoCenaView = {
      prof: () => 0, bioma: () => 'floresta', junco: () => null, altura: () => 0,
      tronco: (x, z, raio) => {
        e.lidas++;
        const t = { x: Math.round(x / 4) * 4, z: Math.round(z / 4) * 4 };
        const dentro = t.x >= e.origem[0] && t.z >= e.origem[1] && t.x < e.origem[0] + LADO && t.z < e.origem[1] + LADO;
        return dentro && t.x !== e.cortada && Math.hypot(t.x - x, t.z - z) <= raio ? t : null;
      },
    };
    return { e, m };
  }
  const esquilos = (c: CenarioVivo): string[] => [...c.seres.values()].filter((s: Ser) => s.esp === 'esquilo').map((s) => `${s.id} ${s.trX},${s.trZ} ${s.estado}`).sort();
  const passo = (c: CenarioVivo, m: MundoCenaView, x: number, dt = DEFS_CENA.populacao.refaz_s + 0.01): void => c.passo(dt, jog({ x, z: 40 }), dia, m);

  it.each(SEMENTES)('semente %i: com a troca, os mesmos esquilos de conferir todos', (semente) => {
    const [a, b] = [new CenarioVivo(semente), new CenarioVivo(semente)], ma = mata(), mb = mata();
    let x = 60, origem: [number, number] = [0, 0], vistos = 0, lidasA = 0, lidasB = 0;
    passo(a, ma.m, x);
    passo(b, mb.m, x);
    for (let n = 0; n < 5; n++) {
      const nova: [number, number] = [origem[0] + 16, 0];
      ma.e.origem = mb.e.origem = nova;
      a.troncosMudaram(troca(...origem, ...nova));
      b.troncosMudaram();
      const [la, lb] = [ma.e.lidas, mb.e.lidas];
      passo(a, ma.m, x);
      passo(b, mb.m, x);
      expect(esquilos(a)).toEqual(esquilos(b));
      lidasA += ma.e.lidas - la;
      lidasB += mb.e.lidas - lb;
      vistos += esquilos(a).length;
      origem = nova;
      x += 16;
    }
    expect(vistos).toBeGreaterThan(0);
    expect(lidasA).toBeLessThan(lidasB);
  });

  it('duas trocas (ou uma cratera e uma troca) antes de conferir: ninguém que a primeira alcança fica com a árvore que saiu', () => {
    for (const primeira of [troca(0, 0, 16, 0), undefined]) {
      const c = new CenarioVivo(42), w = mata();
      passo(c, w.m, 20);
      const naFaixa = [...c.seres.values()].filter((s) => s.esp === 'esquilo' && s.trX < 16);
      expect(naFaixa.length).toBeGreaterThan(0);
      w.e.origem = [16, 0];
      c.troncosMudaram(primeira);
      w.e.origem = [16, 16];
      c.troncosMudaram(troca(16, 0, 16, 16));
      passo(c, w.m, 20);
      // Sem árvore, ou já com outra, das que ficaram.
      for (const s of c.seres.values()) if (s.esp === 'esquilo') expect(s.estado === 'sem_arvore' || (s.trX >= 16 && s.trZ >= 16), s.id).toBe(true);
    }
  });
});

describe('DS20 — o quadro da troca adia, e o seguinte faz igual', () => {
  it('cenário vivo: nada é lido no quadro adiado; depois, os mesmos seres e plantas', () => {
    const a = desenhista(42), b = desenhista(42), ma = mundoComJanela(), mb = mundoComJanela(), j = jog({ x: 40, z: 40 });
    a.v.quadro(0.016, j, dia, ma.m, [], { adiar: true });
    expect([a.v.sim.seres.size, a.v.sim.plantas.length, ma.e.lidas]).toEqual([0, 0, 0]);
    a.v.quadro(0.016, j, dia, ma.m, []);
    b.v.quadro(0.016, j, dia, mb.m, []);
    expect(a.v.sim.plantas).toEqual(b.v.sim.plantas);
    expect([...a.v.sim.seres.keys()]).toEqual([...b.v.sim.seres.keys()]);
    expect(a.desenho()).toEqual(b.desenho());
    // O chão que a troca mudou também espera um quadro; a cratera à vista, não.
    ma.e.origem = [32, 0];
    a.v.janelaMudou(troca(0, 0, 32, 0));
    const antes = ma.e.lidas;
    a.v.quadro(0.016, j, dia, ma.m, [], { adiar: true });
    expect(ma.e.lidas).toBe(antes);
    a.v.quadro(0.016, j, dia, ma.m, []);
    expect(ma.e.lidas).toBeGreaterThan(antes);
    a.v.chaoMudou({ x: 40, z: 40, raio: 30 });
    const depois = ma.e.lidas;
    a.v.quadro(0.016, j, dia, ma.m, [], { adiar: true });
    expect(ma.e.lidas).toBeGreaterThan(depois);
  });

  it('microfauna: o anel fica para o quadro seguinte, com os mesmos bichos', () => {
    const { m } = mundoComJanela(), ctx = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false }, j = jog({ x: 40, z: 40 });
    const [a, b] = [new Microfauna(42), new Microfauna(42)];
    a.passo(0.016, j, ctx, m, null, { adiar: true });
    expect(a.bichos.size).toBe(0);
    for (let n = 0; n < 200; n++) {
      a.passo(0.016, j, ctx, m, null);
      b.passo(0.016, j, ctx, m, null);
    }
    expect(b.bichos.size).toBeGreaterThan(0);
    expect([...a.bichos.keys()]).toEqual([...b.bichos.keys()]);
  });

  it('o jogo: o descarte espera os quadros da troca e das copas, e os vivos sabem dela antes de rodar', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const laco = main.slice(main.indexOf('\nfunction loop('));
    const [conta, janela, descarte] = ['  quadrosDaTroca++;', '  atualizarJanela();', '  if (quadrosDaTroca > 1) cenaJanela?.processarDescarte('].map((t) => laco.indexOf(t));
    expect(conta).toBeGreaterThan(0);
    expect(janela).toBeGreaterThan(conta);
    expect(descarte).toBeGreaterThan(janela);
    expect(main.match(/adiar: quadrosDaTroca === 0 \}/g)).toHaveLength(2);
    expect(main).toMatch(/janelaMudou\(ultimaTroca, lajesMudadas\(\)\);\n\s+quadrosDaTroca = 0;/);
    // O mundo não anda com a origem: a troca não refaz a sombra guardada (e2e `sombra_teto`).
    expect(main).not.toContain("invalidarSombra('rebase')");
  });
});
