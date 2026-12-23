import { describe, expect, it } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import necessidadesJson from '../../dados/necessidades.json';
import perigoJson from '../../dados/perigo.json';
import terrenosJson from '../../dados/terrenos.json';
import { montar } from '../src/sim/alvos';
import { golpesDela } from '../src/sim/cacadores';
import { type Colisor, colisoresDe, distanciaAoEixo } from '../src/sim/contato';
import { Corpo, type Defs } from '../src/sim/corpo';
import { CicloDeVida, TRACOS, type DefsFases, type Opcao } from '../src/sim/fases';
import { Gestos } from '../src/sim/gestos';
import { Recusas, decidirIda } from '../src/sim/instinto';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, distance, v2 } from '../src/sim/vec';
import { Boneco } from './boneco';

/** As decisões do operador na caça a bugs: câmera lenta do traço, bote e tronco, teto das luas, beber com fome, golpe do traço. */

const PX = 32, DT = 1 / 60;
const SEMENTES = Array.from({ length: 24 }, (_, i) => i + 1);

describe('câmera lenta: só com o traço sendo desenhado', () => {
  const lim = gestosJson.limiares;

  it.each(SEMENTES)('semente %i: vale com o dedo andando, solta com ele parado, volta quando ele anda', (s) => {
    const rng = new Rng(s), g = new Gestos(lim);
    let t = 1000, x = 100, y = 300;
    const anda = (ms: number): boolean[] => {
      const r: boolean[] = [];
      for (const fim = t + ms; t < fim;) {
        t += 16;
        x += rng.range(2, 9);
        y += rng.range(-6, 6);
        g.mover(1, v2(x, y), t);
        g.tick(t);
        r.push(g.planejando());
      }
      return r;
    };
    g.iniciar(1, v2(x, y), t);
    anda(lim.desenho_min_ms + 200);
    expect(anda(500).every(Boolean)).toBe(true);
    // parado (o tremor de menos de 1 px não conta)
    const parou = t;
    let soltou = 0;
    for (let k = 0; k < 60; k++) {
      t += 16;
      g.mover(1, v2(x + rng.range(-0.4, 0.4), y + rng.range(-0.4, 0.4)), t);
      g.tick(t);
      if (!soltou && !g.planejando()) soltou = t - parou;
      if (soltou) expect(g.planejando()).toBe(false);
    }
    expect(g.desenhando()).toBe(true);
    // Os últimos px do traço cabem no tremor: ela pode soltar até dois quadros antes.
    expect(soltou).toBeGreaterThan(lim.desenho_parado_ms - 32);
    expect(soltou).toBeLessThanOrEqual(lim.desenho_parado_ms + 32);
    expect(anda(300).slice(1).every(Boolean)).toBe(true);
    g.soltar(1, v2(x, y), t);
    expect(g.planejando()).toBe(false);
  });
});

describe('o bote e o tronco de árvore em pé', () => {
  const RAIO = 0.3 * PX;

  function cena(s: number, tipo: 'arvore' | 'pedra', altura: number): { c: Corpo; m: Mundo; col: Colisor; frente: Vec2; alcance: number } {
    const rng = new Rng(s);
    const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 40 }, () => ','.repeat(40)), objetos: [] } as never, terrenosJson as unknown as Terrenos);
    const c = new Corpo(acoesJson as unknown as Defs);
    c.rng = new Rng(s);
    c._autoEspera = 1e9;
    c.porte = [0.5, 0.75, 1][s % 3];
    c.pos = v2(20 * PX + rng.range(-9, 9), 20 * PX + rng.range(-9, 9));
    const a = rng.range(0, Math.PI * 2), frente = v2(Math.cos(a), Math.sin(a));
    c.olhar = { ...frente };
    const alcance = c.comprimentoBote();
    // no meio do voo e um pouco de lado, sem deixar de barrar
    const d = alcance * rng.range(0.45, 0.8), lado = rng.range(-0.25, 0.25) * PX;
    const p = v2(c.pos.x + frente.x * d - frente.y * lado, c.pos.y + frente.y * d + frente.x * lado);
    const col = { tipo, a: p, b: { ...p }, raio: RAIO, altura } as Colisor;
    colisoresDe(m).definir(tipo === 'arvore' ? 'arvores' : 'flora', [col]);
    c.passo(DT, m, []);
    c.olhar = { ...frente };
    return { c, m, col, frente, alcance };
  }

  it.each(SEMENTES)('semente %i: para antes do tronco, sem entrar nele em nenhum passo', (s) => {
    const { c, m, col, frente } = cena(s, 'arvore', 99);
    const de = { ...c.pos };
    c.comandar({ acao: 'pular', alvo: c.pos, pontos: [] } as never, m, []);
    expect(c.noAr()).toBe(true);
    let perto = Infinity;
    for (let k = 0; k < 60 && c.noAr(); k++) {
      c.passo(DT, m, []);
      perto = Math.min(perto, distanciaAoEixo(c.pos, col));
      const andou = (c.pos.x - de.x) * frente.x + (c.pos.y - de.y) * frente.y;
      const tronco = (col.a.x - de.x) * frente.x + (col.a.y - de.y) * frente.y;
      expect(andou).toBeLessThan(tronco);
    }
    expect(c.noAr()).toBe(false);
    expect(perto).toBeGreaterThanOrEqual(RAIO);
    // chega até ele: não encurta à toa
    expect(perto).toBeLessThan(RAIO + 0.6 * PX);
  });

  it.each(SEMENTES)('semente %i: pedra baixa no meio não encurta; e encostada no tronco ela salta para longe dele', (s) => {
    const p = cena(s, 'pedra', 0.4);
    const de = { ...p.c.pos };
    p.c.comandar({ acao: 'pular', alvo: p.c.pos, pontos: [] } as never, p.m, []);
    for (let k = 0; k < 60 && p.c.noAr(); k++) p.c.passo(DT, p.m, []);
    expect(distance(de, p.c.pos)).toBeCloseTo(p.alcance, 0);
    const a = cena(s, 'arvore', 99);
    a.c.pos = v2(a.col.a.x + a.frente.x * (RAIO + 2), a.col.a.y + a.frente.y * (RAIO + 2));
    const de2 = { ...a.c.pos };
    a.c.comandar({ acao: 'pular', alvo: a.c.pos, pontos: [] } as never, a.m, []);
    for (let k = 0; k < 60 && a.c.noAr(); k++) a.c.passo(DT, a.m, []);
    expect(distance(de2, a.c.pos)).toBeCloseTo(a.alcance, 0);
  });
});

describe('as melhoras das luas têm teto', () => {
  const F = necessidadesJson.fases as unknown as DefsFases;
  const adulta = F.fases[F.fases.length - 1];

  it.each(SEMENTES)('semente %i: muitas luas de adulta não passam do teto, e o começo não muda', (s) => {
    const rng = new Rng(s);
    const c = new CicloDeVida(F, 100, () => rng.range(0, 1));
    c.idadeDias = F.lua_dias * 2;
    const somas = Object.fromEntries(TRACOS.map((t) => [t, 0])) as Record<(typeof TRACOS)[number], number>;
    const gasto: Record<string, number> = {};
    for (let lua = 0; lua < 80; lua++) {
      for (const v of Object.keys(F.vivencias)) if (rng.range(0, 1) < 0.5) c.semana[v as never] = rng.range(1, 30) as never;
      const m = c.trocarLua('desempenho').mudanca as Opcao | null;
      if (!m) continue; // semana sem vivência
      for (const t of TRACOS) somas[t] += m.numeros[t] ?? 0;
      for (const [k, x] of Object.entries(m.receita)) gasto[k] = (gasto[k] ?? 1) * x;
      for (const t of TRACOS) {
        const teto = F.teto_melhoras[t];
        expect(c.fator(t)).toBeCloseTo(adulta[t] * (1 + Math.min(teto, somas[t])), 9);
        expect(c.noTeto(t)).toBe(somas[t] > teto - 1e-6); // a soma de decimais chega a 0,4999…
      }
      const r = c.receita();
      for (const [k, x] of Object.entries(gasto)) expect(r[k]).toBeCloseTo(Math.max(F.receita_min, x), 9);
    }
    expect(TRACOS.some((t) => c.noTeto(t))).toBe(true);
  });

  it('o arquétipo e o elemento cabem inteiros, com folga para a adulta', () => {
    for (const t of TRACOS) {
      const maior = (tema: 'arquetipo' | 'elemento' | 'desempenho'): number => Math.max(...Object.values(F.temas[tema].opcoes).map((o) => o.numeros[t] ?? 0));
      expect(maior('arquetipo') + maior('elemento') + maior('desempenho')).toBeLessThanOrEqual(F.teto_melhoras[t]);
    }
  });
});

describe('bebendo com fome', () => {
  const I = necessidadesJson.instinto as never, A = necessidadesJson.afinidade as never;
  const base = { ocupada: false, saciada: false, marcada: null, instinto: { especie: 'amora' }, forca: 1, efetiva: 1, recusas: new Recusas() };

  it('o instinto espera; a marca do jogador vale', () => {
    expect(decidirIda({ ...base, bebe: false }, I, A)).toEqual({ ir: true, por: 'instinto' });
    expect(decidirIda({ ...base, bebe: true }, I, A)).toEqual({ ir: false });
    expect(decidirIda({ ...base, bebe: true, marcada: { especie: 'amora' } }, I, A)).toEqual({ ir: true, por: 'marca' });
  });
});

describe('o golpe do fim do traço', () => {
  const id = 'inimigo:1';

  it('tem número próprio, com FOGO ligada ou não; o tiro segue sendo fogo', () => {
    for (const fogo of [true, false]) {
      expect(golpesDela(['golpe:ataque', 'acerto:' + id, 'golpe_final:' + id], id, fogo)).toEqual(['golpe']);
      expect(golpesDela(['batida:' + id, 'acerto:' + id], id, fogo)).toEqual(['esbarrao']);
      expect(golpesDela(['bote:acerto:' + id], id, fogo)).toEqual(['bote']);
      expect(golpesDela(['acerto:' + id], id, fogo)).toEqual(fogo ? ['fogo'] : []);
      expect(golpesDela(['acerto:' + id, 'acerto:' + id, 'golpe_final:' + id], id, fogo)).toEqual(fogo ? ['golpe', 'fogo'] : ['golpe']);
      expect(golpesDela(['acerto:outro', 'golpe_final:outro'], id, fogo)).toEqual([]);
    }
    const d = perigoJson.cacadores.criatura.dano;
    expect(d.golpe).toBeGreaterThan(d.esbarrao);
    expect(d.golpe).toBeLessThan(d.fogo);
  });

  it.each(SEMENTES)('semente %i: o corpo que fecha o traço no marcado dá esse golpe, e não um tiro', (s) => {
    const rng = new Rng(s);
    const m = Mundo.criar({ celula_px: PX, celulas: Array.from({ length: 40 }, () => ','.repeat(40)), objetos: [] } as never, terrenosJson as unknown as Terrenos);
    const c = new Corpo(acoesJson as unknown as Defs);
    c._autoEspera = 1e9;
    c.pos = v2(20 * PX, 20 * PX);
    const a = rng.range(0, Math.PI * 2), d = rng.range(3, 6) * PX;
    const boneco = new Boneco();
    boneco.pos = v2(c.pos.x + Math.cos(a) * d, c.pos.y + Math.sin(a) * d);
    const alvos = montar([], [boneco], m), alvo = alvos[0];
    c.passo(DT, m, alvos);
    c.tracar(Array.from({ length: 20 }, (_, k) => v2(c.pos.x + (Math.cos(a) * d * k) / 19, c.pos.y + (Math.sin(a) * d * k) / 19)), m, false, alvos);
    c.finalizarRota(alvos);
    expect(c.miraFinalId).toBe(alvo.id);
    const golpes: string[] = [];
    for (let k = 0; k < 900; k++) {
      c.passo(DT, m, alvos);
      golpes.push(...golpesDela(c.drenarEventos(), alvo.id, true));
    }
    expect(golpes).toContain('golpe');
    expect(golpes).not.toContain('fogo');
  });
});
