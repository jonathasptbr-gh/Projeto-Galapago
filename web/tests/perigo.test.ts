import { describe, expect, it } from 'vitest';
import perigoJson from '../../dados/perigo.json';
import necJson from '../../dados/necessidades.json';
import acoesJson from '../../dados/acoes.json';
import { Perigo, corridaMaxima, passoDoPerigo, velocidadeDoPredador, type ConsultasPerigo, type DefsPerigo, type JogadorPerigo } from '../src/sim/perigo';
import { imuneAoFogo } from '../src/sim/marca';
import { Necessidades, fraseDaMorte, type DefsNecessidades } from '../src/sim/necessidades';

const DEFS = perigoJson as unknown as DefsPerigo;
const DT = 1 / 60;
const TUDO_LIVRE: ConsultasPerigo = { livre: () => true, queimando: () => false, chamasAFerem: () => false };

/** O lobo parado em (0, 0). */
const lobo = (o: Partial<JogadorPerigo> = {}): JogadorPerigo => ({
  x: 0, z: 0, correndo: false, noAr: false, escondido: false, ...o,
});

function soPresa(semente = 7): Perigo {
  const p = new Perigo(DEFS, semente);
  p.proxPresa = 0;
  return p;
}

describe('perigo (E4)', () => {
  it('a presa foge do trote; correndo dá para pegá-la, e comer repõe a fome', () => {
    const corrida = (v: number): { comeu: boolean; fome: number } => {
      const p = soPresa();
      const j = lobo();
      p.passo(DT, 1, j, TUDO_LIVRE);
      expect(p.presa).not.toBeNull();
      const nec = new Necessidades(necJson as unknown as DefsNecessidades, 386);
      nec.fome = 0.3;
      let comeu = false;
      for (let t = 0; t < 20 && !comeu; t += DT) {
        const s = p.presa!;
        const dx = s.x - j.x, dz = s.z - j.z, d = Math.hypot(dx, dz);
        j.x += (dx / d) * v * DT;
        j.z += (dz / d) * v * DT;
        const r = p.passo(DT, 1, j, TUDO_LIVRE);
        if (r.fome > 0) {
          nec.comer(r.fome);
          comeu = true;
        }
      }
      return { comeu, fome: nec.fome };
    };
    // A fuga: no começo, trotando, a distância cresce.
    const p = soPresa();
    const j = lobo();
    p.passo(DT, 1, j, TUDO_LIVRE);
    p.presa!.x = 3;
    p.presa!.z = 0;
    for (let t = 0; t < 1; t += DT) {
      j.x += 3.4 * DT;
      p.passo(DT, 1, j, TUDO_LIVRE);
    }
    expect(p.presa!.estado).toBe('fugindo');
    expect(p.presa!.x - j.x).toBeGreaterThan(3);
    const sprint = corrida(5.8);
    expect(sprint.comeu).toBe(true);
    expect(sprint.fome).toBeCloseTo(0.3 + DEFS.presa.fome, 5);
  });

  it('o bote pega a presa (some do mundo)', () => {
    const p = soPresa();
    expect(p.pegarPresa()).toBe('');
    p.passo(DT, 1, lobo(), TUDO_LIVRE);
    expect(p.presa).not.toBeNull();
    expect(p.pegarPresa()).toBe('presa:pega');
    expect(p.presa).toBeNull();
  });

  it('R42: com a habilidade FOGO ela não se queima; a presa, sim', () => {
    for (const fogo of [true, false]) {
      const imune = imuneAoFogo({ fogo });
      expect(imune).toBe(fogo);
      const p = soPresa(2), q: ConsultasPerigo = { livre: () => true, queimando: () => true, chamasAFerem: () => !imune };
      p.passo(DT, 1, lobo(), { ...TUDO_LIVRE });
      const r = p.passo(DT, 1, lobo(), q);
      expect(r.eventos).toContain('presa:queimou');
      expect(r.dano > 0).toBe(!fogo);
      expect(r.causa).toBe(fogo ? null : 'fogo');
    }
  });

  it('o fogo queima quem está nele: tira vida por segundo e mata com "QUEIMADO"', () => {
    const p = new Perigo(DEFS, 1);
    p.proxPresa = 1e9;
    const q: ConsultasPerigo = { livre: () => true, queimando: () => true, chamasAFerem: () => true };
    const r = p.passo(1, 1, lobo(), q);
    expect(r.dano).toBeCloseTo(DEFS.fogo.dano_por_s, 6);
    expect(r.causa).toBe('fogo');
    const nec = new Necessidades(necJson as unknown as DefsNecessidades, 386);
    let morreu = false;
    for (let t = 0; t < 10 && !morreu; t += DT) {
      const k = p.passo(DT, 1, lobo(), q);
      morreu = nec.ferir(k.dano, k.causa!);
    }
    expect(morreu).toBe(true);
    expect(fraseDaMorte(nec.causaDano ?? nec.causa)).toBe('QUEIMADO');
    // A presa morre no fogo.
    const p2 = soPresa(2);
    p2.passo(DT, 1, lobo(), TUDO_LIVRE);
    const r2 = p2.passo(DT, 1, lobo(), q);
    expect(r2.eventos).toContain('presa:queimou');
  });

  it('desligada, nada aparece e nada queima', () => {
    const p = soPresa(5);
    const q: ConsultasPerigo = { livre: () => true, queimando: () => true, chamasAFerem: () => true };
    for (let t = 0; t < 300; t += 0.1) {
      const r = passoDoPerigo(false, p, 0.1, 60, lobo(), q);
      expect(r).toEqual({ dano: 0, causa: null, fome: 0, eventos: [] });
    }
    expect(p.presa).toBeNull();
    // Desligar com a presa em cena a faz sumir.
    passoDoPerigo(true, p, DT, 1, lobo(), TUDO_LIVRE);
    expect(p.presa).not.toBeNull();
    passoDoPerigo(false, p, DT, 1, lobo(), TUDO_LIVRE);
    expect(p.presa).toBeNull();
  });

  it('é determinístico pela semente', () => {
    const rodar = (): string => {
      const p = new Perigo(DEFS, 42);
      for (let t = 0; t < 400; t += 0.05) p.passo(0.05, 10, lobo({ x: Math.sin(t) * 3 }), TUDO_LIVRE);
      return JSON.stringify(p.estado());
    };
    expect(rodar()).toBe(rodar());
  });

  it('a presa nasce igual por semente (o sorteio do predador genérico que saiu segue consumido)', () => {
    // Medido antes de o predador genérico do E4 sair (passos de 0,05 s, relógio 3):
    // semente, passo em que a presa aparece, passo medido, o lugar dela e o
    // relógio da próxima depois de 4000 passos.
    const GRAVADO: [number, number, number, number, number, number][] = [
      [1, 325, 500, 6.2141, -5.6135, 68.231667],
      [7, 487, 500, 7.5743, 3.2802, 72.026822],
      [1234, 528, 1000, 1.0353, 8.8888, 4.600973],
    ];
    for (const [semente, kNasce, kMede, x, z, prox] of GRAVADO) {
      const p = new Perigo(DEFS, semente);
      for (let k = 0; k < 4000; k++) {
        const r = p.passo(0.05, 3, lobo(), TUDO_LIVRE);
        if (k <= kMede) expect(r.eventos.includes('presa:apareceu'), `semente ${semente}, passo ${k}`).toBe(k === kNasce);
        if (k === kMede) {
          expect(p.presa!.x, `semente ${semente}`).toBeCloseTo(x, 3);
          expect(p.presa!.z, `semente ${semente}`).toBeCloseTo(z, 3);
        }
      }
      expect(p.proxPresa, `semente ${semente}`).toBeCloseTo(prox, 5);
    }
  });
});

describe('B43 (c) — o carnívoro corre um pouco menos que a corrida máxima dela', () => {
  const NEC = necJson as unknown as DefsNecessidades;
  const ACOES = acoesJson as unknown as { mover: { velocidade: number }; sprint: { fator: number } };
  const PX_M = 32;
  const corrida = (fator: number) => corridaMaxima(ACOES.mover.velocidade, fator, ACOES.sprint.fator, PX_M);

  it('o número está em dados/perigo.json: 3 a 8 % mais lento', () => {
    expect(DEFS.predador.fracao_da_corrida_dela).toBeGreaterThanOrEqual(0.92);
    expect(DEFS.predador.fracao_da_corrida_dela).toBeLessThanOrEqual(0.97);
    // adulta e sem traço: o sprint cheio é ~5,8 m/s
    expect(corrida(1)).toBeCloseTo(5.84, 1);
  });

  it('em cada fase, e com o traço de velocidade, ele é mais lento por pouco', () => {
    for (const f of NEC.fases.fases) {
      // E5b: a adaptação (patas longas, passada) e o aperfeiçoamento do adulto somam ao número.
      for (const ganho of [0, 0.1, 0.3]) {
        const ela = corrida(f.velocidade * (1 + ganho));
        const ele = velocidadeDoPredador(DEFS.predador, ela);
        expect(ele, f.nome).toBeLessThan(ela);
        expect(ele / ela, f.nome).toBeGreaterThanOrEqual(0.92);
        expect(ele / ela, f.nome).toBeLessThanOrEqual(0.97);
      }
    }
    // sem a corrida dela, a velocidade fixa
    expect(velocidadeDoPredador(DEFS.predador, undefined)).toBe(DEFS.predador.velocidade);
  });
});
