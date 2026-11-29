import { describe, expect, it } from 'vitest';
import { Adversario } from '../src/sim/adversario';
import { empurrar, montar, posDe, reage, sincronizar } from '../src/sim/alvos';
import { type Terrenos, Mundo, SUPERFICIE } from '../src/sim/mundo';
import terrenosJson from '../src/data/terrenos.json';
import type { Vec2 } from '../src/sim/vec';

const terrenos = terrenosJson as unknown as Terrenos;

function mundo(linhas: string[] = []): Mundo {
  const rows = linhas.length ? linhas : Array.from({ length: 6 }, () => ','.repeat(10));
  return Mundo.criar({ celula_px: 32, celulas: rows }, terrenos);
}

describe('alvos', () => {
  it('monta alvos dos objetos e resolve por id', () => {
    const m = mundo();
    const objetos = [
      { tipo: 'arvore', celula: [2, 2] as [number, number] },
      { tipo: 'tronco', celula: [8, 2] as [number, number] },
    ];
    const out = montar(objetos, [], m);
    expect(out).toHaveLength(2);
    expect(out[0].id).toBe('arvore:2,2');
    expect(out[0].travavel).toBe(true);
    expect(out[1].travavel).toBe(false);
    expect(posDe(out, 'arvore:2,2')).toEqual({ x: m.centro({ x: 2, y: 2 }).x, y: m.centro({ x: 2, y: 2 }).y + 6 });
  });

  it('sincroniza o alvo móvel do adversário', () => {
    const m = mundo();
    const adv = new Adversario(3);
    adv.pos = { x: 100, y: 100 };
    const out = montar([], [adv], m);
    expect(posDe(out, 'adversario:0').x).toBe(100);
    adv.pos = { x: 150, y: 120 };
    sincronizar(out, [adv]);
    expect(posDe(out, 'adversario:0').x).toBe(150);
  });

  it('alvo escondido não é travável nem reage (camelCase do port)', () => {
    const m = mundo();
    const adv = new Adversario(3);
    adv.definirHostil(true);
    adv.pos = { x: 100, y: 48 };
    const out = montar([], [adv], m);
    expect(out[0].travavel).toBe(true);
    expect(reage(out[0])).toBe(true);
    // força a fase oculta pelo caminho público do especial
    adv.empurrar({ x: 1, y: 0 }, 1);
    const isca = { pos: { x: 200, y: 100 }, levarGolpe: () => true };
    for (let i = 0; i < 160 && !adv.oculto(); i++) adv.passo(1 / 30, m, isca);
    expect(adv.oculto()).toBe(true);
    const out2 = montar([], [adv], m);
    expect(out2[0].travavel).toBe(false);
    expect(reage(out2[0])).toBe(false);
  });

  it('árvore não reage; adversário reage e empurra', () => {
    const m = mundo();
    const objetos = [
      { tipo: 'arvore', celula: [2, 2] as [number, number] },
      { tipo: 'tronco', celula: [8, 2] as [number, number] },
    ];
    const out = montar(objetos, [], m);
    expect(reage(out[0])).toBe(false);
    expect(empurrar(out, 'arvore:2,2', { x: 1, y: 0 }, 20)).toBe(false);

    const adv = new Adversario(3);
    adv.pos = { x: 100, y: 48 };
    const out2 = montar([], [adv], m);
    expect(reage(out2[0])).toBe(true);
    expect(empurrar(out2, 'adversario:0', { x: 1, y: 0 }, 30)).toBe(true);
    expect(adv.piscando()).toBe(true);
    for (let i = 0; i < 20; i++) adv.passo(1 / 30, m);
    expect(adv.pos.x).toBeGreaterThan(115);
    expect(adv.empurrado()).toBe(false);
    expect(adv.piscando()).toBe(false);
  });
});

describe('adversário passivo', () => {
  it('vagueia determinístico e fica em chão andável', () => {
    const m = mundo([...Array(6)].map(() => ','.repeat(10)));
    const a = new Adversario(11);
    const b = new Adversario(11);
    a.pos = { x: 150, y: 100 };
    b.pos = { x: 150, y: 100 };
    for (let i = 0; i < 300; i++) {
      a.passo(1 / 30, m);
      b.passo(1 / 30, m);
    }
    expect(a.pos.x).toBeCloseTo(b.pos.x, 3);
    expect(a.pos.y).toBeCloseTo(b.pos.y, 3);
    expect(Math.hypot(a.pos.x - 150, a.pos.y - 100)).toBeGreaterThan(20);
    expect(m.andavel(m.celulaDe(a.pos), SUPERFICIE)).toBe(true);
  });

  it('não entra na água', () => {
    const linhas = [',,,,,,,,,,', ',,~~,,,,,,', ',,,,,,,,,,'];
    const m = mundo(linhas);
    const adv = new Adversario(4);
    adv.pos = { x: 48, y: 48 };
    for (let i = 0; i < 600; i++) {
      adv.passo(1 / 30, m);
      expect(m.andavel(m.celulaDe(adv.pos), SUPERFICIE)).toBe(true);
    }
  });
});

class AlvoFalso {
  pos: Vec2 = { x: 0, y: 0 };
  golpes: { dir: Vec2; forca: number; atordoamento: number }[] = [];
  levarGolpe(dir: Vec2, forca: number, atordoamento: number): boolean {
    this.golpes.push({ dir, forca, atordoamento });
    return true;
  }
}

const DT = 1 / 30;
function mundoHostil(linhas: string[] = []): Mundo {
  const rows = linhas.length ? linhas : Array.from({ length: 12 }, () => ','.repeat(24));
  return Mundo.criar({ celula_px: 32, celulas: rows }, terrenos);
}
function adv(p: Vec2, semente = 7, hostil = true): Adversario {
  const a = new Adversario(semente);
  a.pos = p;
  if (hostil) a.definirHostil(true);
  return a;
}
function alvo(p: Vec2): AlvoFalso {
  const a = new AlvoFalso();
  a.pos = p;
  return a;
}
function ateEvento(a: Adversario, m: Mundo, alvo: AlvoFalso | null, prefixo: string, limite = 3): string[] {
  const evs: string[] = [];
  let t = 0;
  while (t < limite) {
    a.passo(DT, m, alvo);
    for (const e of a.drenarEventos()) {
      evs.push(e);
      if (e.startsWith(prefixo)) return evs;
    }
    t += DT;
  }
  return evs;
}
function rodar(a: Adversario, m: Mundo, alvo: AlvoFalso | null, segundos: number): string[] {
  const evs: string[] = [];
  let t = 0;
  while (t < segundos) {
    a.passo(DT, m, alvo);
    evs.push(...a.drenarEventos());
    t += DT;
  }
  return evs;
}

describe('adversário hostil', () => {
  it('persegue e é mais rápido que o passeio', () => {
    const m = mundoHostil();
    const perseguidor = adv({ x: 64, y: 100 }, 7, true);
    const passivo = adv({ x: 64, y: 100 }, 7, false);
    const alvoF = alvo({ x: 720, y: 100 });
    for (let i = 0; i < 45; i++) {
      perseguidor.passo(DT, m, alvoF);
      passivo.passo(DT, m);
    }
    expect(perseguidor.pos.x).toBeGreaterThan(140);
    expect(Math.hypot(perseguidor.pos.x - alvoF.pos.x, perseguidor.pos.y - alvoF.pos.y)).toBeLessThan(
      Math.hypot(64 - alvoF.pos.x, 100 - alvoF.pos.y) - 60
    );
    expect(Math.hypot(passivo.pos.x - 64, passivo.pos.y - 100)).toBeLessThan(40);
  });

  it('mesma semente, mesma caçada', () => {
    const m = mundoHostil();
    const a = adv({ x: 80, y: 96 }, 21, true);
    const b = adv({ x: 80, y: 96 }, 21, true);
    const alvoA = alvo({ x: 300, y: 120 });
    const alvoB = alvo({ x: 300, y: 120 });
    for (let i = 0; i < 90; i++) {
      a.passo(DT, m, alvoA);
      b.passo(DT, m, alvoB);
    }
    expect(a.pos.x).toBeCloseTo(b.pos.x, 3);
    expect(a.pos.y).toBeCloseTo(b.pos.y, 3);
    expect(a.olhar.x).toBeCloseTo(b.olhar.x, 3);
    expect(a.olhar.y).toBeCloseTo(b.olhar.y, 3);
  });

  it('não entra na água', () => {
    const linhas = Array.from({ length: 10 }, () => ',,,,,~~,,,,');
    const m = mundoHostil(linhas);
    const a = adv({ x: 80, y: 96 }, 3, true);
    const alvoF = alvo({ x: 300, y: 96 });
    for (let i = 0; i < 240; i++) {
      a.passo(DT, m, alvoF);
      expect(m.andavel(m.celulaDe(a.pos), SUPERFICIE)).toBe(true);
    }
  });

  it('bote demarca círculo, acerta quem fica e erra quem sai', () => {
    const m = mundoHostil();
    const a = adv({ x: 100, y: 100 }, 5, true);
    const alvoF = alvo({ x: 140, y: 100 });
    let evs = ateEvento(a, m, alvoF, 'perigo:bote', 1.5);
    expect(evs).toContain('perigo:bote');
    expect(a.perigos.length).toBeGreaterThan(0);
    expect(a.perigos[0].forma).toBe('circulo');
    expect(a.perigos[0].raio).toBeGreaterThan(0);
    evs = ateEvento(a, m, alvoF, 'acerta:bote', 2);
    expect(evs).toContain('acerta:bote');
    expect(alvoF.golpes).toHaveLength(1);
    expect(alvoF.golpes[0].forca).toBeCloseTo(70, 2);
    expect(alvoF.golpes[0].atordoamento).toBeCloseTo(0.45, 2);

    const m2 = mundoHostil();
    const b = adv({ x: 100, y: 100 }, 5, true);
    const alvo2 = alvo({ x: 140, y: 100 });
    ateEvento(b, m2, alvo2, 'perigo:bote', 1.5);
    alvo2.pos.y -= 90;
    const evs2 = rodar(b, m2, alvo2, 2);
    expect(evs2).not.toContain('acerta:bote');
  });

  it('esbarrão demarca faixa e acerta quem fica no corredor', () => {
    const m = mundoHostil();
    const a = adv({ x: 100, y: 100 }, 9, true);
    const alvoF = alvo({ x: 240, y: 100 });
    let evs = ateEvento(a, m, alvoF, 'perigo:esbarrao', 1.5);
    expect(evs).toContain('perigo:esbarrao');
    expect(a.perigos[0].forma).toBe('faixa');
    expect(a.perigos[0].largura).toBeGreaterThan(0);
    evs = ateEvento(a, m, alvoF, 'acerta:esbarrao', 2);
    expect(evs).toContain('acerta:esbarrao');
    expect(alvoF.golpes).toHaveLength(1);
    expect(alvoF.golpes[0].forca).toBeGreaterThan(70);
    expect(alvoF.golpes[0].atordoamento).toBeGreaterThan(0.45);
  });

  it('cuspe demarca linha e acerta quem fica nela', () => {
    const m = mundoHostil();
    const a = adv({ x: 100, y: 100 }, 4, true);
    const alvoF = alvo({ x: 400, y: 100 });
    let evs = ateEvento(a, m, alvoF, 'perigo:cuspe', 1.5);
    expect(evs).toContain('perigo:cuspe');
    expect(a.perigos[0].forma).toBe('linha');
    evs = ateEvento(a, m, alvoF, 'acerta:cuspe', 3);
    expect(evs).toContain('acerta:cuspe');
    expect(alvoF.golpes).toHaveLength(1);
    expect(alvoF.golpes[0].forca).toBeCloseTo(40, 2);
  });
});
