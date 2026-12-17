import { describe, expect, it } from 'vitest';
import perigoJson from '../src/data/perigo.json';
import necJson from '../src/data/necessidades.json';
import acoesJson from '../src/data/acoes.json';
import { Perigo, corridaMaxima, passoDoPerigo, velocidadeDoPredador, type ConsultasPerigo, type DefsPerigo, type JogadorPerigo } from '../src/sim/perigo';
import { Necessidades, fraseDaMorte, type DefsNecessidades } from '../src/sim/necessidades';

const DEFS = perigoJson as unknown as DefsPerigo;
const DT = 1 / 60;
const TUDO_LIVRE: ConsultasPerigo = { livre: () => true, queimando: () => false };

/** O lobo parado em (0, 0). */
const lobo = (o: Partial<JogadorPerigo> = {}): JogadorPerigo => ({
  x: 0, z: 0, correndo: false, noAr: false, escondido: false, ...o,
});

/** Um perigo com o predador aparecendo já e a presa nunca. */
function soPredador(semente = 7): Perigo {
  const p = new Perigo(DEFS, semente);
  p.proxPredador = 0;
  p.proxPresa = 1e9;
  return p;
}

function soPresa(semente = 7): Perigo {
  const p = new Perigo(DEFS, semente);
  p.proxPredador = 1e9;
  p.proxPresa = 0;
  return p;
}

describe('perigo (E4)', () => {
  it('o predador aparece longe, persegue e morde; as mordidas matam com a causa', () => {
    const p = soPredador();
    const nec = new Necessidades(necJson as unknown as DefsNecessidades, 386);
    let r = p.passo(DT, 1, lobo(), TUDO_LIVRE);
    expect(r.eventos).toContain('predador:apareceu');
    const d0 = Math.hypot(p.predador!.x, p.predador!.z);
    // Nasce a distancia_m e já dá o primeiro passo no mesmo quadro.
    expect(DEFS.predador.distancia_m - d0).toBeCloseTo(DEFS.predador.velocidade * DT, 6);
    let t = 0, mordidas = 0, morreu = false;
    while (t < 30 && !morreu) {
      r = p.passo(DT, 1, lobo(), TUDO_LIVRE);
      if (r.eventos.includes('predador:mordeu')) mordidas++;
      if (r.dano > 0 && r.causa) morreu = nec.ferir(r.dano, r.causa);
      t += DT;
    }
    expect(morreu).toBe(true);
    expect(mordidas).toBe(Math.ceil(1 / DEFS.predador.dano_mordida - 1e-9));
    expect(fraseDaMorte(nec.causaDano ?? nec.causa)).toBe('MORTO POR PREDADOR');
  });

  it('aparece a qualquer hora: o passo não lê relógio do dia, só o intervalo sorteado', () => {
    const p = new Perigo(DEFS, 3);
    const [, max] = DEFS.predador.intervalo_s;
    let t = 0;
    while (!p.predador && t < max + 1) {
      p.passo(DT * 10, 1, lobo(), TUDO_LIVRE);
      t += DT * 10;
    }
    expect(p.predador).not.toBeNull();
    expect(t).toBeGreaterThanOrEqual(DEFS.predador.intervalo_s[0] - 0.2);
  });

  it('mordido, um sprint (5,8 m/s por 2,2 s de energia, depois trote) escapa; só trotando (3,4 m/s) segue mordido', () => {
    const fugir = (sprintS: number): { mordidas: number; desistiu: boolean } => {
      const p = soPredador();
      const j = lobo();
      // Parado até a primeira mordida.
      while (!p.passo(DT, 1, j, TUDO_LIVRE).eventos.includes('predador:mordeu'));
      // Foge na direção oposta ao predador.
      const a = Math.atan2(-p.predador!.z, -p.predador!.x);
      let mordidas = 0, desistiu = false;
      for (let t = 0; t < 20; t += DT) {
        const v = t < sprintS ? 5.8 : 3.4;
        j.x += Math.cos(a) * v * DT;
        j.z += Math.sin(a) * v * DT;
        const r = p.passo(DT, 1, j, TUDO_LIVRE);
        if (r.eventos.includes('predador:mordeu')) mordidas++;
        if (r.eventos.some((e) => e.startsWith('predador:desistiu'))) desistiu = true;
      }
      return { mordidas, desistiu };
    };
    expect(fugir(2.2)).toEqual({ mordidas: 0, desistiu: true });
    expect(fugir(0).mordidas).toBeGreaterThan(3);
  });

  it('pular perto do predador: ele perde o rastro e não morde no ar', () => {
    const p = soPredador();
    const j = lobo();
    p.passo(DT, 1, j, TUDO_LIVRE);
    // Deixa chegar perto (antes da mordida).
    while (Math.hypot(p.predador!.x, p.predador!.z) > DEFS.predador.raio_pulo_m - 0.5) p.passo(DT, 1, j, TUDO_LIVRE);
    j.noAr = true;
    let r = p.passo(DT, 1, j, TUDO_LIVRE);
    expect(r.eventos).toContain('predador:perdeu');
    expect(p.predador!.estado).toBe('pausado');
    let dano = 0;
    for (let t = 0; t < 0.4; t += DT) dano += p.passo(DT, 1, j, TUDO_LIVRE).dano;
    j.noAr = false;
    // Na pausa, o lobo trota para longe e não é mordido.
    for (let t = 0; t < DEFS.predador.pausa_pulo_s - 0.5; t += DT) {
      j.x -= 3.4 * DT * Math.sign(p.predador!.x || 1);
      r = p.passo(DT, 1, j, TUDO_LIVRE);
      dano += r.dano;
    }
    expect(dano).toBe(0);
  });

  it('na água funda o predador não entra, não morde e desiste', () => {
    // Água funda em x < 2: o lobo está nadando em (0, 0).
    const q: ConsultasPerigo = { livre: (x) => x >= 2, queimando: () => false };
    const p = new Perigo(DEFS, 11);
    p.proxPresa = 1e9;
    p.predador = { x: 4, z: 0, rumo: Math.PI, t: 0, estado: 'perseguindo', perto: true, perseguido: 0, escondidoT: 0, mordidaT: 0 };
    let dano = 0, desistiu = false;
    for (let t = 0; t < 10; t += DT) {
      const r = p.passo(DT, 1, lobo({ escondido: true }), q);
      dano += r.dano;
      if (r.eventos.includes('predador:desistiu:agua')) desistiu = true;
      if (p.predador) expect(p.predador.x).toBeGreaterThanOrEqual(2);
    }
    expect(dano).toBe(0);
    expect(desistiu).toBe(true);
  });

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

  it('o fogo queima quem está nele: tira vida por segundo e mata com "QUEIMADO"', () => {
    const p = new Perigo(DEFS, 1);
    p.proxPredador = p.proxPresa = 1e9;
    const q: ConsultasPerigo = { livre: () => true, queimando: () => true };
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
    // O predador também foge do fogo, e a presa morre nele.
    const p2 = new Perigo(DEFS, 2);
    p2.proxPredador = p2.proxPresa = 0;
    p2.passo(DT, 1, lobo(), TUDO_LIVRE);
    const r2 = p2.passo(DT, 1, lobo(), q);
    expect(r2.eventos).toContain('predador:desistiu:fogo');
    expect(r2.eventos).toContain('presa:queimou');
  });

  it('desligada, nada aparece, nada morde e nada queima', () => {
    const p = new Perigo(DEFS, 5);
    p.proxPredador = p.proxPresa = 0;
    const q: ConsultasPerigo = { livre: () => true, queimando: () => true };
    for (let t = 0; t < 300; t += 0.1) {
      const r = passoDoPerigo(false, p, 0.1, 60, lobo(), q);
      expect(r).toEqual({ dano: 0, causa: null, fome: 0, eventos: [] });
    }
    expect(p.predador).toBeNull();
    expect(p.presa).toBeNull();
    // Desligar com um predador em cena o faz sumir.
    passoDoPerigo(true, p, DT, 1, lobo(), TUDO_LIVRE);
    expect(p.predador).not.toBeNull();
    passoDoPerigo(false, p, DT, 1, lobo(), TUDO_LIVRE);
    expect(p.predador).toBeNull();
  });

  it('é determinístico pela semente', () => {
    const rodar = (): string => {
      const p = new Perigo(DEFS, 42);
      for (let t = 0; t < 400; t += 0.05) p.passo(0.05, 10, lobo({ x: Math.sin(t) * 3 }), TUDO_LIVRE);
      return JSON.stringify(p.estado());
    };
    expect(rodar()).toBe(rodar());
  });
});

describe('B43 (c) — o predador corre um pouco menos que a corrida máxima dela', () => {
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
    // sem a corrida dela, a velocidade fixa de antes
    expect(velocidadeDoPredador(DEFS.predador, undefined)).toBe(DEFS.predador.velocidade);
  });

  it('ela correndo no máximo não é alcançada; parada, é', () => {
    for (const f of NEC.fases.fases) {
      const vMax = corrida(f.velocidade);
      // Correndo: foge em linha reta a partir de 3 m dele.
      const p = soPredador();
      let x = 0;
      p.passo(DT, 1, lobo({ corridaMax: vMax }), TUDO_LIVRE);
      p.predador!.x = -3;
      p.predador!.z = 0;
      let mordidas = 0;
      for (let t = 0; t < 10; t += DT) {
        x += vMax * DT;
        const r = p.passo(DT, 1, lobo({ x, correndo: true, corridaMax: vMax }), TUDO_LIVRE);
        if (r.eventos.includes('predador:mordeu')) mordidas++;
      }
      expect(mordidas, f.nome).toBe(0);
      // Parada (desprevenida): ele chega e morde.
      const q = soPredador();
      let mordeu = false;
      for (let t = 0; t < 10 && !mordeu; t += DT) {
        mordeu = q.passo(DT, 1, lobo({ corridaMax: vMax }), TUDO_LIVRE).eventos.includes('predador:mordeu');
      }
      expect(mordeu, f.nome).toBe(true);
      // Trotando (não no máximo): ele alcança também.
      const s = soPredador();
      let xs = 0, alcançou = false;
      s.passo(DT, 1, lobo({ corridaMax: vMax }), TUDO_LIVRE);
      s.predador!.x = -3;
      s.predador!.z = 0;
      const trote = (ACOES.mover.velocidade * f.velocidade) / PX_M;
      for (let t = 0; t < 10 && !alcançou; t += DT) {
        xs += trote * DT;
        alcançou = s.passo(DT, 1, lobo({ x: xs, corridaMax: vMax }), TUDO_LIVRE).eventos.includes('predador:mordeu');
      }
      expect(alcançou, f.nome).toBe(true);
    }
  });

  it('PREDADOR PERTO (teste) põe um novo a perto_teste_m dela no próximo passo', () => {
    const p = new Perigo(DEFS, 5);
    p.proxPredador = 1e9;
    p.proxPresa = 1e9;
    p.predadorPerto();
    const r = p.passo(DT, 1, lobo({ x: 10, z: 4 }), TUDO_LIVRE);
    expect(r.eventos).toContain('predador:apareceu');
    expect(Math.hypot(p.predador!.x - 10, p.predador!.z - 4)).toBeCloseTo(DEFS.predador.perto_teste_m - DEFS.predador.velocidade * DT, 6);
    expect(p.pertoPedido).toBe(0);
  });
});
