import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import terrenosJson from '../../dados/terrenos.json';
import { pertoDoEixo, ponteDeCaidas, type FormaCaida } from '../src/sim/caidas';
import { colisorDaForma, colisoresDe, colisoresLocais, marcarPontes } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { foraDoEixo, troncoQueSustenta, troncosDoLago, type TroncoDoFundo } from '../src/sim/mapa/fundo_vivo';
import { fundoDoLago } from '../src/sim/mapa/fundo_lago';
import type { Bacia } from '../src/sim/mapa/hidrografia';
import { alturaProcedural, baciasDoRelevo } from '../src/sim/mapa/relevo';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { v2, type Vec2 } from '../src/sim/vec';

const SEMENTES = [42, 7, 2024], PX = 32, DT = 1 / 30;
const troncos = (s: number): TroncoDoFundo[] => baciasDoRelevo(-450, -450, 450, 450, s).flatMap((b) => troncosDoLago(b, s));

describe('em que tronco do lago se sobe', () => {
  it.each(SEMENTES)('semente %i: no trecho que sai da água, e só nele; na cheia que o cobre, não', (s) => {
    let pontes = 0;
    for (const t of troncos(s)) {
      const f = troncoQueSustenta(t);
      if (t.tipo === 'toco' || t.tipo === 'afundado') {
        expect(f).toBeNull();
        continue;
      }
      if (t.tipo === 'flutua') expect(f).not.toBeNull();
      if (!f) continue;
      pontes++;
      // A linha em que ela anda corre por cima da madeira que se vê.
      expect(foraDoEixo(t, f)).toBeLessThan(0.75 * f.raio);
      const chao = (x: number, z: number): number => alturaProcedural(x, z, s), agua = (sobe: number) => (x: number, z: number): number => Math.max(0, t.agua.nivel + sobe - chao(x, z));
      for (const k of [0.05, 0.3, 0.5, 0.7, 0.95]) {
        const x = f.x0 + (f.x1 - f.x0) * k, z = f.z0 + (f.z1 - f.z0) * k, topo = ponteDeCaidas([f], x, z, chao, agua(0));
        expect(topo).toBeGreaterThan(t.agua.nivel);
        expect(ponteDeCaidas([f], x, z, chao, agua(1))).toBeNull();
      }
      // O pé que ficou na água não é chão.
      if (Math.hypot(t.a[0] - f.x0, t.a[2] - f.z0) > 0.1) expect(ponteDeCaidas([f], t.a[0], t.a[2], chao, agua(0))).toBeNull();
    }
    expect(pontes).toBeGreaterThan(2);
  });
});

it('outra cópia do mesmo lago dá os mesmos troncos: a memória das bacias o solta e o refaz', () => {
  const lago = baciasDoRelevo(370, 116, 398, 144, 42).find((b) => Math.hypot(b.lagoX - 384, b.lagoZ - 130) < 2)!, certos = troncosDoLago(lago, 42);
  expect(certos.length).toBeGreaterThan(0);
  const copia: Bacia = { ...lago };
  expect(fundoDoLago(copia, 42)).toBe('lodo');
  expect(troncosDoLago(copia, 42)).toEqual(certos);
});

/** Um tronco de (8; 4,5) a (12; 4,5) num lago sem margem à vista, com a água a 1 e o topo a 1,15. */
const FORMA: FormaCaida = { tipo: 'antiga', x0: 8, y0: 1, z0: 4.5, x1: 12, y1: 1, z1: 4.5, raio: 0.15, altura: 0.1, naAgua: true };
const chao = (): number => 0, agua = (): number => 1;

/** Ela nada pelo traço de `de` a `ate`, em metros. */
function nadar(de: Vec2, ate: Vec2): { eventos: string[]; fim: Vec2; lateral: number; noTronco: number; s: number } {
  const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 9 }, () => ','.repeat(24)) }, terrenosJson as unknown as Terrenos);
  colisoresDe(m).definir('flora', colisoresLocais(marcarPontes([colisorDaForma(FORMA)], (x, z) => ponteDeCaidas([FORMA], x, z, chao, agua) !== null), { x: 0, y: 0 }, PX));
  const c = new Corpo(acoesJson as unknown as Defs);
  c.rng = new Rng(5);
  c.pos = v2(de.x * PX, de.y * PX);
  c.comandar({ acao: 'mover', pontos: Array.from({ length: 40 }, (_, i) => v2((de.x + ((ate.x - de.x) * (i + 1)) / 40) * PX, (de.y + ((ate.y - de.y) * (i + 1)) / 40) * PX)) }, m, []);
  const eventos: string[] = [];
  let lateral = 0, noTronco = 0, s = 0;
  for (; c.emRota() && s < 14; s += DT) {
    c.passo(DT, m, []);
    eventos.push(...c.drenarEventos());
    const x = c.pos.x / PX, z = c.pos.y / PX, l = Math.hypot(ate.x - de.x, ate.y - de.y);
    lateral = Math.max(lateral, Math.abs((x - de.x) * (ate.y - de.y) - (z - de.y) * (ate.x - de.x)) / l);
    if (pertoDoEixo(FORMA, x, z).d <= FORMA.raio) noTronco += DT;
  }
  return { eventos, fim: v2(c.pos.x / PX, c.pos.y / PX), lateral, noTronco, s };
}

describe('nadando até o tronco', () => {
  it('ao longo dele ela sobe, anda por cima e desce na ponta', () => {
    const r = nadar(v2(5, 4.7), v2(15, 4.7));
    expect(r.eventos).toContain('ponte:sobe');
    expect(r.eventos).toContain('ponte:desce');
    expect(r.noTronco).toBeGreaterThan(0.5);
    expect(r.fim.x).toBeGreaterThan(14.5);
  });

  it('de través ela passa reto, sem pulo, desvio nem espera', () => {
    for (const [de, ate] of [[v2(10, 2), v2(10, 7)], [v2(8, 2), v2(12, 7)]]) {
      const r = nadar(de, ate), livre = nadar(v2(de.x + 8, de.y), v2(ate.x + 8, ate.y));
      expect(r.eventos.filter((e) => e.startsWith('ponte:') || e.startsWith('pulo'))).toEqual([]);
      expect(r.lateral).toBeCloseTo(livre.lateral, 6);
      expect(r.s).toBeCloseTo(livre.s, 1);
      expect(Math.hypot(r.fim.x - ate.x, r.fim.y - ate.y)).toBeLessThan(0.3);
    }
  });
});
