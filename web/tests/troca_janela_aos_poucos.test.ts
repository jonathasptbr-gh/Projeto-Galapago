/** DS20: o quadro da troca de janela faz menos, e o que se vê e se sorteia é o mesmo. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { criarCenarioVivoView, type MundoCenaView } from '../src/cenario_vivo_view';
import { MAX_EDICOES } from '../src/sim/chao_lembrado';
import { gerarVegetacaoDaJanela } from '../src/mundo_chunks';
import { CenarioVivo, DEFS_CENA, type ContextoCena, type Ser } from '../src/sim/cenario_vivo';
import { leituraContinua, type TrocaDeJanela } from '../src/sim/continuidade';
import { fogoDaJanela, serraDoFogo } from '../src/sim/fogo_janela';
import { MARGEM_RAVINAS, buffersDoEstatico, estaticoDaJanela } from '../src/sim/mapa/estatico_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { entregarLajes, lajesMudadas, type Laje } from '../src/sim/mapa/lajes_montanha';
import { BASE_DAS_FORMAS, alturaProcedural } from '../src/sim/mapa/relevo';
import { instalarRavinas, ravinaDaCelula, ravinasNaArea } from '../src/sim/mapa/relevo_formas';
import { Microfauna, type JogadorMicro } from '../src/sim/microfauna';
import { coberturaDaSerra, urzeNaSerra } from '../src/sim/mapa/serra';
import { lugarDeSerra } from './apoio/lugar_de_serra';

const SEMENTES = [42, 7, 1234];
const LADO = 80;
const troca = (ax: number, az: number, bx: number, bz: number): TrocaDeJanela => ({ antes: [ax, az], agora: [bx, bz], largura: LADO, altura: LADO });
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({ x: 0, z: 0, movendo: false, correndo: false, noAr: false, escondida: false, ...o });
const dia: ContextoCena = { posicao: 0, noite: false };
/** Outra semente esvazia a memória das ravinas, como a da thread principal que não as leu. */
const esquecer = (semente: number): void => { ravinaDaCelula(0, 0, semente + 1, BASE_DAS_FORMAS); };
const PROIBIDA = new Proxy({}, { get: () => { throw new Error('conta a frio'); } }) as typeof BASE_DAS_FORMAS;

describe('o Worker manda prontas as ravinas e a serra do fogo', () => {
  let achadas = 0;
  it.each(SEMENTES.flatMap((s) => [[s, 0, 0], [s, -160, 240]]))('semente %i, janela (%i, %i): as ravinas são as da conta direta, e instaladas evitam a conta', (semente, x, z) => {
    const mapa = gerarJanela(x, z, semente);
    const prontas = structuredClone(estaticoDaJanela(mapa).ravinas!);
    esquecer(semente);
    // As células cobrem a margem toda, dos quatro lados.
    const L = mapa.largura + MARGEM_RAVINAS, A = mapa.altura + MARGEM_RAVINAS;
    expect(prontas).toEqual(ravinasNaArea(x - MARGEM_RAVINAS, z - MARGEM_RAVINAS, x + L, z + A, semente, BASE_DAS_FORMAS));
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
  });
  it('alguma daquelas janelas tem ravina', () => { expect(achadas).toBeGreaterThan(0); });

  it.each(SEMENTES)('semente %i: o fogo com a serra do Worker é o da conta direta', (semente) => {
    const [sx, sz] = lugarDeSerra(semente);
    const mapa = gerarJanela(sx, sz, semente), veg = gerarVegetacaoDaJanela(mapa);
    const doWorker = estaticoDaJanela(mapa, {}, veg), { serra, verdor } = structuredClone({ serra: doWorker.serra, verdor: doWorker.verdor });
    expect(buffersDoEstatico(doWorker)).toContain(doWorker.verdor!.buffer);
    expect(buffersDoEstatico(doWorker)).toContain(doWorker.serra!.buffer);
    expect(serra).toEqual(serraDoFogo(mapa));
    // A conta de cada célula, à parte, com a serra encostada na borda da janela.
    const aMao = [...serra!].map((_, i) => {
      const x = i % mapa.largura, z = Math.floor(i / mapa.largura), c = coberturaDaSerra(sx + x + 0.5, sz + z + 0.5, semente, 0);
      if (mapa.biomas[z][x] !== 'montanha' || mapa.celulas[z][x] === '~' || c.peso <= 0.5 || c.grama <= 0.5) return 0;
      return urzeNaSerra(sx + x + 0.5, sz + z + 0.5, semente) > 0.5 ? 2 : 1;
    });
    expect([...serra!]).toEqual(aMao);
    expect(serra!.some((v) => v > 0)).toBe(true);
    const pronto = fogoDaJanela(mapa, veg, [], fogoJson, serra, verdor), direto = fogoDaJanela(mapa, veg, [], fogoJson);
    expect(pronto).toEqual(direto);
    expect(fogoDaJanela(mapa, veg, [], fogoJson, serra, new Float32Array(serra!.length)).verdor).not.toEqual(direto.verdor);
    // A serra que chega é a que vale: sem ela, a ficha é outra.
    expect(fogoDaJanela(mapa, veg, [], fogoJson, new Uint8Array(serra!.length)).carga).not.toEqual(direto.carga);
  });
});

describe('leituraContinua', () => {
  const t = troca(100, -50, 116, -50), leitura = (x: number, z: number): boolean => leituraContinua(t, 100 + x, z - 50, 2);
  it('vale no miolo das duas janelas e fora das duas, com a folga', () => {
    expect(leitura(40, 40)).toBe(true);
    expect(leitura(18, 40)).toBe(true);
    expect(leitura(-2, 40)).toBe(true);
    expect(leitura(40, 200)).toBe(true);
  });
  it('não vale para quem entrou, saiu ou está na beira de uma delas', () => {
    for (const [x, z] of [[8, 40], [88, 40], [17.9, 40], [78.1, 40], [40, 1.9], [40, 81.9], [-1.9, 40], [97.9, 40]]) {
      expect(leitura(x, z), `${x},${z}`).toBe(false);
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

describe('janelaMudou', () => {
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
      b.v.chaoMudou({ x: 0, z: 0, raio: 1e6 });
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

  it('relê só as plantas do lugar que mudou, aos poucos', () => {
    const cena = new THREE.Scene(), v = criarCenarioVivoView(cena, 42, undefined, { orcamentoMs: 0 }), w = mundoComJanela(), j = jog({ x: 40, z: 40 });
    v.antecipar(40, 40, 0, w.m);
    const lugar = { x: 44, z: 36, raio: 6 }, dali = v.sim.plantas.filter((p) => Math.hypot(p.x - 44, p.z - 36) <= 6 && (p.flor || Math.hypot(p.x - 40, p.z - 40) <= DEFS_CENA.desenho.flor_perto_m));
    expect(dali.length).toBeGreaterThan(2);
    expect(dali.length).toBeLessThan(v.sim.plantas.length / 2);
    v.janelaMudou(troca(0, 0, 0, 0), [lugar]);
    w.e.lidas = 0;
    v.quadro(1e-3, j, dia, w.m, []);
    expect(w.e.lidas).toBe(1);
    for (let n = 0; n < 200; n++) v.quadro(1e-3, j, dia, w.m, []);
    expect(w.e.lidas).toBe(dali.length);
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
    expect(c).toEqual({ x: 7, z: 5, raio: 5 });
    expect(lajesMudadas()).toEqual([]);
    tirar();
    expect(lajesMudadas()).toEqual([c]);
    entregarLajes(0, 0, [l(4, true)])();
    expect(lajesMudadas()).toEqual([]);
    // O chunk refeito sem lajes (a cratera) já as tira do chão, com o velho ainda por soltar; descartado, elas voltam.
    const velho = entregarLajes(0, 0, [l(4)]), onde = lajesMudadas();
    const novo = entregarLajes(0, 0, []);
    expect(lajesMudadas()).toEqual(onde);
    // A que valia é a última da pilha, não a primeira.
    const outro = entregarLajes(0, 0, [l(10)]);
    expect(lajesMudadas()).toEqual([{ x: 10, z: 5, raio: 2 }]);
    outro();
    expect(lajesMudadas()).toEqual([{ x: 10, z: 5, raio: 2 }]);
    novo();
    expect(lajesMudadas()).toEqual(onde);
    velho();
    lajesMudadas();
  });
});

describe('os esquilos na troca', () => {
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

  it('no salto o anel em volta dela se lê já; andando, no ritmo dele', () => {
    for (const [t, x, ja] of [[troca(0, 0, 400, 0), 440, true], [troca(0, 0, 48, 0), 85, true], [troca(0, 0, 32, 0), 72, true], [troca(100, 70, 116, 70), 156, false], [troca(0, 0, 16, 0), 56, false], [troca(0, 0, 16, 16), 56, false]] as const) {
      const c = new CenarioVivo(42), w = mata();
      passo(c, w.m, 40, 0.01);
      const antes = c.plantas;
      c.troncosMudaram(t);
      passo(c, w.m, x, 0.01);
      expect(c.plantas !== antes, String(t.agora)).toBe(ja);
    }
  });

  it('nenhuma célula guarda uma árvore que saiu da janela', () => {
    const c = new CenarioVivo(42), w = mata();
    // Cada célula com a árvore a 5 m do meio dela, no limite do alcance: a célula fica, a árvore sai.
    w.m.tronco = (x, z, raio) => (raio >= 5 && x - 5 >= w.e.origem[0] ? { x: x - 5, z } : null);
    const guardadas = (): { x: number; z: number }[] => [...(c as unknown as { celulasSer: Map<string, { tronco?: { x: number; z: number } | null }> }).celulasSer.values()].flatMap((s) => s.tronco ?? []);
    const saiu = (t: { x: number; z: number }): boolean => t.x < 16;
    passo(c, w.m, 20);
    expect(guardadas().some(saiu)).toBe(true);
    w.e.origem = [16, 0];
    c.troncosMudaram(troca(0, 0, 16, 0));
    expect(guardadas().filter(saiu)).toEqual([]);
    expect(guardadas().length).toBeGreaterThan(0);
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

describe('o quadro da troca adia, e o seguinte faz igual', () => {
  it('cenário vivo: nada é lido no quadro adiado; depois, os mesmos seres e plantas', () => {
    const a = desenhista(42), b = desenhista(42), ma = mundoComJanela(), mb = mundoComJanela(), j = jog({ x: 40, z: 40 });
    a.v.quadro(0.016, j, dia, ma.m, [], { adiar: true });
    expect([a.v.sim.seres.size, a.v.sim.plantas.length, ma.e.lidas]).toEqual([0, 0, 0]);
    a.v.quadro(0.016, j, dia, ma.m, []);
    b.v.quadro(0.016, j, dia, mb.m, []);
    expect(a.v.sim.plantas).toEqual(b.v.sim.plantas);
    expect([...a.v.sim.seres.keys()]).toEqual([...b.v.sim.seres.keys()]);
    expect(a.desenho()).toEqual(b.desenho());
    // O chão que a troca mudou também espera um quadro.
    ma.e.origem = [32, 0];
    a.v.janelaMudou(troca(0, 0, 32, 0));
    const antes = ma.e.lidas;
    a.v.quadro(0.016, j, dia, ma.m, [], { adiar: true });
    expect(ma.e.lidas).toBe(antes);
    a.v.quadro(0.016, j, dia, ma.m, []);
    expect(ma.e.lidas).toBeGreaterThan(antes);
  });

  it('microfauna: o anel fica para o quadro seguinte, com os mesmos bichos', () => {
    const { m } = mundoComJanela(), ctx = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: false }, j = jog({ x: 40, z: 40 });
    const [a, b] = [new Microfauna(42), new Microfauna(42)];
    a.passo(0.016, j, ctx, m, { adiar: true });
    expect(a.bichos.size).toBe(0);
    for (let n = 0; n < 200; n++) {
      a.passo(0.016, j, ctx, m);
      b.passo(0.016, j, ctx, m);
    }
    expect(b.bichos.size).toBeGreaterThan(0);
    expect([...a.bichos.keys()]).toEqual([...b.bichos.keys()]);
  });

  it('o jogo: o descarte espera os quadros da troca e das copas, e os vivos sabem dela antes de rodar', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    // Que o descarte vem depois da troca, `ordem_do_quadro.test.ts` prova.
    expect(main).toMatch(/ {6}trocar\(\) \{\n\s+quadrosDaTroca\+\+;\n\s+atualizarJanela\(\);\n/);
    expect(main).toContain('custouDescarte = quadrosDaTroca > 1 ? ORCAMENTO.volta(agoraMs, voltaDescarte) : Infinity;');
    expect(main.match(/adiar: quadrosDaTroca === 0 \}/g)).toHaveLength(2);
    // O cenário vivo sabe da troca ao rodar, já com as lajes que o quadro dela montou.
    expect(main).toMatch(/ultimaTroca = \{ antes: \[antes\.x, antes\.y\], agora: j\.mapa\.origem, [^}]+\};\n\s+trocasPorReler\.push\(ultimaTroca\);\n\s+quadrosDaTroca = 0;/);
    expect(main).toMatch(/for \(const t of trocasPorReler\.splice\(0\)\) cenarioVivo\.janelaMudou\(t, lajesMudadas\(\)\);/);
    expect(main).toMatch(/cenarioVivo\?\.troncosMudaram\(troca\);/);
    expect(main).toMatch(/definirCopasJunto\(pronto \? pronto\.copas : .*, false, ultimaTroca \?\? undefined\);/);
    expect(main).toMatch(/if \(estatico\?\.ravinas\) instalarRavinas\(mapa\.semente, estatico\.ravinas\);/);
    // O mundo não anda com a origem: a troca não refaz a sombra guardada (e2e `sombra_teto`).
    expect(main).not.toContain("invalidarSombra('rebase')");
  });
});
