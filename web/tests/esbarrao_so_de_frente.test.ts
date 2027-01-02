import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { BRISAS_MAX } from '../src/sim/brisas';
import { type Colisor, colisoresDe } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { arvoreBatida } from '../src/sim/derrubar';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { BATIDA_VAGAS, type Batida, MESMA_ARVORE_M, baterArvore, dadosDaBatida, passoDasBatidas } from '../src/sim/sopro';
import { type Vec2, v2 } from '../src/sim/vec';
import { CampoVentoArvores } from '../src/sim/vento_arvores';
import { ondasParadas } from './apoio/vento';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';
import { oLoboNaoSeDesvia } from './apoio/sem_desvio';

// O lobo correndo não bate (`desvio.test.ts`): aqui, o corpo de quem não se desvia.
oLoboNaoSeDesvia();

// B70: só a árvore tocada de verdade causa esbarrão, e só ela balança e solta
// fruto. B71: o traço em curso acaba na batida.
const PX = 32;
const DT = 1 / 60;

function campoAberto(): Mundo {
  return Mundo.criar(
    { celula_px: PX, celulas: Array.from({ length: 13 }, () => ','.repeat(24)), objetos: [] },
    terrenosJson as unknown as Terrenos,
  );
}
const circulo = (tipo: 'pedra' | 'arvore', x: number, y: number, raio: number): Colisor => ({
  tipo, a: v2(x * PX, y * PX), b: v2(x * PX, y * PX), raio: raio * PX, altura: tipo === 'pedra' ? 2 : 99,
});

/** Corre em linha reta de x = 4 a x = `fim` (m), em y = 6,5. */
function correrReto(m: Mundo, semente: number, fim = 18, correndo = true): { esbarrou: boolean; x: number; c: Corpo } {
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(semente);
  c.pos = v2(4 * PX, 6.5 * PX);
  const pts: Vec2[] = Array.from({ length: 30 }, (_, i) => v2((4 + ((fim - 4) * (i + 1)) / 30) * PX, 6.5 * PX));
  c.comandar({ acao: 'mover', alvo: pts[29], pontos: pts }, m, []);
  if (correndo) c.comandar({ acao: 'segurar', alvo: pts[29], pontos: [] }, m, []);
  let esbarrou = false;
  for (let t = 0; t < 10 && (c.emRota() || c.emInercia()); t += DT) {
    c.passo(DT, m, []);
    if (c.drenarEventos().includes('esbarrao:arvore')) esbarrou = true;
  }
  return { esbarrou, x: c.pos.x / PX, c };
}

describe('correndo em volta da pedra com árvore perto', () => {
  it('a árvore fora do caminho, com vão para o corpo, não vira esbarrão nem a para', () => {
    const rng = new Rng(11);
    const entre = (a: number, b: number): number => a + rng.next() * (b - a);
    let casos = 0;
    const falsos: number[] = [];
    for (let k = 0; k < 400; k++) {
      const rPedra = entre(0.3, 0.8), py = 6.5 + entre(-0.4, 0.4), vao = entre(0.45, 0.9), ang = entre(0, 2 * Math.PI);
      const rArv = entre(0.2, 0.5), d = rPedra + rArv + vao;
      const tx = 10 + Math.cos(ang) * d, ty = py + Math.sin(ang) * d;
      // A volta na pedra passa longe do tronco: o corpo (0,2 m) cabe no vão com sobra.
      if (Math.abs(ty - 6.5) < rArv + 0.5) continue;
      casos++;
      const m = campoAberto();
      colisoresDe(m).definir('arvores', [circulo('arvore', tx, ty, rArv)]);
      colisoresDe(m).definir('flora', [circulo('pedra', 10, py, rPedra)]);
      const r = correrReto(m, k + 1);
      if (r.esbarrou) falsos.push(k);
      else if (r.x < 16) {
        // Presa na pedra não é culpa da árvore: sem ela, o mesmo caminho também para ali.
        const so = campoAberto();
        colisoresDe(so).definir('arvores', []);
        colisoresDe(so).definir('flora', [circulo('pedra', 10, py, rPedra)]);
        if (correrReto(so, k + 1).x >= 16) falsos.push(k);
      }
    }
    expect(casos).toBeGreaterThan(150);
    expect(falsos).toEqual([]);
  });

  it('a árvore no caminho, logo depois da pedra, ainda é esbarrão', () => {
    const m = campoAberto();
    colisoresDe(m).definir('arvores', [circulo('arvore', 13, 6.5, 0.3)]);
    colisoresDe(m).definir('flora', [circulo('pedra', 9, 6.6, 0.5)]);
    const r = correrReto(m, 3);
    expect(r.esbarrou).toBe(true);
    expect(r.c.emRota()).toBe(false);
    expect(r.c.esbarraoEm!.arvore.x / PX).toBeCloseTo(13);
  });

  it('a corrida que acaba no pé da árvore, já freando, também esbarra e para', () => {
    for (const fim of [9, 9.2, 9.4, 9.5, 9.6, 10]) {
      const m = campoAberto();
      colisoresDe(m).definir('arvores', [circulo('arvore', 10, 6.5, 0.3)]);
      const r = correrReto(m, 3, fim);
      expect(r.esbarrou, `fim=${fim}`).toBe(true);
      expect(r.c.emInercia()).toBe(false);
      // rente ao tronco (raio 0,3 + corpo de quem corre 0,1), a menos de um passo: sem a folga de quem anda
      expect(r.x, `fim=${fim}`).toBeLessThan(9.61);
      expect(r.x, `fim=${fim}`).toBeGreaterThan(9.45);
      expect(correrReto(m, 3, fim, false).esbarrou, `andando, fim=${fim}`).toBe(false);
    }
    // Acaba longe do tronco: não chega a tocar.
    const m = campoAberto();
    colisoresDe(m).definir('arvores', [circulo('arvore', 10, 6.5, 0.3)]);
    expect(correrReto(m, 3, 7).esbarrou).toBe(false);
  });

  it('correndo, raspar no tronco não é esbarrão; de frente é', () => {
    const passa = (lado: number): boolean => {
      const m = campoAberto();
      colisoresDe(m).definir('arvores', [circulo('arvore', 10, 6.5 + lado, 0.3)]);
      return !correrReto(m, 3).esbarrou;
    };
    expect([0, 0.24, 0.36, 0.5].map(passa)).toEqual([false, false, true, true]);
  });

  it('no teclado, correr contra a árvore a balança, e ela escorrega sem parar', () => {
    const m = campoAberto();
    colisoresDe(m).definir('arvores', [circulo('arvore', 10, 6.6, 0.3)]);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.pos = v2(7 * PX, 6.5 * PX);
    const eventos: string[] = [];
    for (let t = 0; t < 4; t += DT) {
      c.dirigir(v2(1, 0));
      if (t === 0) c.comandar({ acao: 'segurar', alvo: c.pos, pontos: [] }, m, []);
      c.passo(DT, m, []);
      eventos.push(...c.drenarEventos());
    }
    expect(eventos.filter((e) => e === 'esbarrao:arvore')).toHaveLength(1);
    expect(c.dirigindo()).toBe(true);
  });
});

/** Pares de árvores vizinhas do jogo: na mesma célula do campo do vento ou com troncos a menos de 0,9 m. */
function paresVizinhos(): { a: { x: number; z: number }; b: { x: number; z: number } }[] {
  const out: { a: { x: number; z: number }; b: { x: number; z: number } }[] = [];
  for (const [s, x, z] of JANELAS_4_SEMENTES) {
    const { arvores } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO).veg;
    for (const a of arvores) {
      for (const b of arvores) {
        if (a === b) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) < 0.9 || CampoVentoArvores.vaga(a.x, a.z) === CampoVentoArvores.vaga(b.x, b.z)) out.push({ a, b });
      }
    }
  }
  return out;
}

describe('só a árvore batida balança e solta fruto, em várias sementes', () => {
  const pares = paresVizinhos();

  it('há vizinhas a provar, e nenhuma tão perto que passe pela mesma árvore', () => {
    expect(pares.length).toBeGreaterThan(40);
    for (const { a, b } of pares) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(MESMA_ARVORE_M);
  });

  it('a batida move a árvore e as pontas dela; a vizinha fica como sem batida', () => {
    const dir = { x: 1, z: 0 };
    const passo = Math.floor(pares.length / 10);
    for (const { a, b } of pares.filter((_, i) => i % passo === 0)) {
      const campo = new CampoVentoArvores(), calmo = new CampoVentoArvores();
      const lista: Batida[] = baterArvore([], { x: a.x - 0.5, z: a.z }, a);
      const batida = new Float32Array(8 * BATIDA_VAGAS);
      let mexeu = 0, pontas = 0;
      for (let i = 0; i < 180; i++) {
        passoDasBatidas(lista, DT);
        dadosDaBatida(batida, lista);
        const e = {
          fundo: 0.2, dir, tempo: i * DT, ondas: ondasParadas(i * DT), rajadas: new Float32Array(RAJADAS_MAX * 4), brisas: new Float32Array(BRISAS_MAX * 4),
          sopro: new Float32Array(8), centro: { x: a.x, z: a.z },
        };
        campo.passo(DT, { ...e, batida });
        calmo.passo(DT, { ...e, batida: null });
        expect(campo.amostra(b.x, b.z)).toEqual(calmo.amostra(b.x, b.z));
        const com = campo.amostra(a.x, a.z), sem = calmo.amostra(a.x, a.z);
        mexeu = Math.max(mexeu, com.tronco.x - sem.tronco.x);
        pontas = Math.max(pontas, com.pontas - sem.pontas);
      }
      expect(mexeu).toBeGreaterThan(0.1);
      expect(pontas).toBeGreaterThan(0.01);
    }
  });

  it('duas vizinhas batidas uma depois da outra: cada uma com o seu balanço, sem corte', () => {
    const { a, b } = pares.find((p) => CampoVentoArvores.vaga(p.a.x, p.a.z) === CampoVentoArvores.vaga(p.b.x, p.b.z))!;
    const serie = (bate: { x: number; z: number }[]): number[] => {
      const campo = new CampoVentoArvores();
      const lista: Batida[] = [];
      const batida = new Float32Array(8 * BATIDA_VAGAS);
      return Array.from({ length: 240 }, (_, i) => {
        if (i % 40 === 0 && bate[i / 40]) baterArvore(lista, { x: bate[i / 40].x - 0.5, z: bate[i / 40].z }, bate[i / 40]);
        passoDasBatidas(lista, DT);
        dadosDaBatida(batida, lista);
        campo.passo(DT, {
          fundo: 0, dir: { x: 1, z: 0 }, tempo: 0, ondas: ondasParadas(), rajadas: new Float32Array(RAJADAS_MAX * 4), brisas: new Float32Array(BRISAS_MAX * 4),
          sopro: new Float32Array(8), batida, centro: { x: a.x, z: a.z },
        });
        return campo.amostra(a.x, a.z).tronco.x;
      });
    };
    const so = serie([a]);
    serie([a, b]).forEach((v, i) => expect(v).toBeCloseTo(so[i], 6));
  });

  it('o fruto cai da árvore batida; a batida numa árvore sem fruto não derruba o da vizinha', () => {
    for (const { a, b } of pares) {
      const deFruto = [{ chave: 'b', x: b.x, z: b.z }, { chave: 'a', x: a.x, z: a.z }];
      expect(arvoreBatida(a, deFruto)?.chave).toBe('a');
      expect(arvoreBatida(a, deFruto.slice(0, 1))).toBeNull();
    }
  });
});

describe('a ligação no main (o toque de verdade está em e2e/dois_dedos)', () => {
  // Que a batida vem antes de o quadro refazer a rota, `ordem_do_quadro.test.ts` prova.
  it('a batida balança a árvore e, com o dedo desenhando, encerra o gesto; o sopro do bote e ela derrubam fruto', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    const batida = main.slice(main.indexOf('      batida({ corpo: c, eventos }) {'), main.indexOf('      folhagem({ dt, calendario }, et) {'));
    expect(batida).toContain('if (parou && jogo.caminho.desenhando()) jogo.caminho.gesto()!.cancelar();');
    expect(batida).toContain('jogo.vento.bater(jogo.chao.cena(c.esbarraoEm.de), arvore, jogo.criatura.medidas().empurra?.abala);');
    expect(main).toMatch(/passo\(\{ dt \}, batida, soprou\) \{\s+if \(soprou\) quedaFrutos\.bote\(soprou\.de, soprou\.ate\);\s+quedaFrutos\.quadro\(dt, batida\);/);
  });
});
