import { afterEach, describe, expect, it } from 'vitest';
import perigoJson from '../../dados/perigo.json';
import terrenosJson from '../../dados/terrenos.json';
import { mundoDaJanela } from '../src/mundo_chunks';
import { Cacadores, type Cacador, type ConsultasCacador, type DefsCacadores, type Especie, type JogadorCacador } from '../src/sim/cacadores';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela } from '../src/sim/mapa/janela';
import { lugarDaMontanha } from '../src/sim/mapa/lugares_montanha';
import { lugarDoRelevo } from '../src/sim/mapa/lugares_relevo';
import { MONTANHA } from '../src/sim/mapa/montanha';
import { planoDoRelevo } from '../src/sim/mapa/relevo';
import { RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { Perigo, moverContornando, type ConsultasPerigo, type DefsPerigo } from '../src/sim/perigo';

/** MA4: caçadores, o grupo deles e a presa não atravessam parede íngreme. */
const DEFS = perigoJson.cacadores as unknown as DefsCacadores, PERIGO = perigoJson as unknown as DefsPerigo;
const DT = 1 / 30;

afterEach(() => { MONTANHA.ligada = RELEVO_NOVO.ligada = false; });

const jog = (x: number, z: number, o: Partial<JogadorCacador> = {}): JogadorCacador => ({ x, z, noAr: false, escondido: false, dieta: 'herbivora', comida: null, ...o });
type Consultas = ConsultasCacador & ConsultasPerigo;
const RESTO = { queimando: () => false, chamasAFerem: () => false, mata: () => 1, agua: () => true } as const;

function cacando(esp: Especie, x: number, z: number, q: ConsultasCacador): { cs: Cacadores; c: Cacador } {
  const cs = new Cacadores(DEFS, PERIGO.predador, 5);
  cs.prox.carnivoro = cs.prox.herbivoro = 1e9;
  cs.trazer(esp, jog(x - 7, z), { ...q, livre: () => true }, 7);
  const c = cs.bichos[esp]!;
  Object.assign(c, { x, z, lugar: { x, z }, wx: x, wz: z, cria: false, fome: 1, estado: 'perseguir', motivo: 'fome' });
  return { cs, c };
}

/** Um muro de x = 4 a 6 que não acaba, com 3 u de altura do lado de lá. */
const muro = (x: number): boolean => x > 4 && x < 6;
const COM_MURO: Consultas = { ...RESTO, livre: (x) => !muro(x), parede: muro, altura: (x) => Math.max(0, Math.min(3, (x - 4) * 1.5)) };

describe('MA4: a regra', () => {
  it.each(['carnivoro', 'herbivoro'] as const)('%s: não passa o muro, não a fere do outro lado e desiste', (esp) => {
    const { cs, c } = cacando(esp, 0, 0, COM_MURO);
    let dano = 0;
    const ev: string[] = [];
    for (let t = 0; t < 20; t += DT) {
      const r = cs.passo(DT, 1, jog(6.2, 0), COM_MURO);
      dano += r.dano;
      ev.push(...r.eventos);
      expect(muro(c.x)).toBe(false);
      expect(c.x).toBeLessThan(5);
    }
    expect(dano).toBe(0);
    expect(ev.some((e) => e.startsWith(`${esp}:recuou`))).toBe(true);
  });

  it.each([5, 6, 7, 7.9])('a investida do herbívoro que defende o lugar não a fere do outro lado do muro, a %f m, e ele desiste', (d) => {
    // Ele no alto e ela embaixo: o desnível não a protege.
    const q: Consultas = { ...COM_MURO, altura: (x) => 3 - COM_MURO.altura!(x, 0) };
    const { cs, c } = cacando('herbivoro', 6.2 - d < 4 ? 6.2 - d : 3.5, 0, q);
    Object.assign(c, { estado: 'aviso', motivo: 'defesa', fome: 0 });
    let dano = 0;
    const ev: string[] = [], ela = c.x + d;
    for (let t = 0; t < 20; t += DT) { const r = cs.passo(DT, 1, jog(ela, 0), q); dano += r.dano; ev.push(...r.eventos); }
    expect(dano).toBe(0);
    expect(ev.some((e) => e.startsWith('herbivoro:recuou'))).toBe(true);
    // Sem o muro ele fere daqui: é a parede que a protege.
    const livre: Consultas = { ...RESTO, livre: () => true, altura: () => 0 }, s = cacando('herbivoro', 0, 0, livre);
    Object.assign(s.c, { estado: 'aviso', motivo: 'defesa', fome: 0 });
    let semMuro = 0;
    for (let t = 0; t < 20; t += DT) semMuro += s.cs.passo(DT, 1, jog(d, 0), livre).dano;
    expect(semMuro).toBeGreaterThan(0);
  });

  it('a encosta o freia andando, e não no golpe: ele pousa onde mirou', () => {
    const { cs, c } = cacando('carnivoro', 0, 0, { ...RESTO, livre: () => true, altura: () => 0, encosta: () => 0.3 });
    Object.assign(c, { golpeT: 0.2, gx: 3, gz: 0, ataque: null });
    for (let t = 0; t < 0.2; t += DT) cs.passo(DT, 1, jog(9, 0), { ...RESTO, livre: () => true, altura: () => 0, encosta: () => 0.3 });
    expect(c.x).toBeGreaterThan(2.7);
  });

  it('sem a parede nas consultas, tudo como antes: o carnívoro atravessa e fere', () => {
    const q: Consultas = { ...RESTO, livre: () => true, altura: COM_MURO.altura };
    const { cs, c } = cacando('carnivoro', 0, 0, q);
    let dano = 0, longe = 0;
    for (let t = 0; t < 8; t += DT) { dano += cs.passo(DT, 1, jog(6.2, 0), q).dano; longe = Math.max(longe, c.x); }
    expect(dano).toBeGreaterThan(0);
    expect(longe).toBeGreaterThan(4);
  });

  it('empurrado contra o muro, para nele; quem ficou em cima da parede sai descendo, nunca subindo', () => {
    const b = { x: 3.9, z: 0, rumo: 0 };
    for (let k = 0; k < 40; k++) moverContornando(b, 1, 0, 0.1, COM_MURO);
    expect(b.x).toBeLessThanOrEqual(4);
    const c = { x: 5, z: 0, rumo: 0 };
    for (let k = 0; k < 40; k++) { const antes = COM_MURO.altura!(c.x, 0); moverContornando(c, 1, 0.2, 0.1, COM_MURO); expect(COM_MURO.altura!(c.x, 0)).toBeLessThanOrEqual(antes + 1e-6); }
    for (let k = 0; k < 40; k++) moverContornando(c, -1, 0, 0.1, COM_MURO);
    expect(c.x).toBeLessThan(4);
  });
});

/** As consultas do jogo (`main.mundoDoPerigo`) numa janela em volta do ponto; `teto` põe a parede em outra inclinação. */
function doJogo(x: number, z: number, s: number, teto?: number): Consultas {
  const ox = Math.round((x - 40) / 16) * 16, oz = Math.round((z - 40) / 16) * 16;
  const mundo = mundoDaJanela(gerarJanela(ox, oz, s), terrenosJson as never, { arvores: [], pois: [] } as never);
  const px = (a: number, b: number) => ({ x: (a - ox) * 32, y: (b - oz) * 32 });
  const parede = (a: number, b: number): boolean => (teto ? mundo.inclinacaoNo(px(a, b)) > teto : mundo.falesiaEm(px(a, b)));
  return { ...RESTO, parede, livre: (a, b) => mundo.andavel({ x: Math.floor(a - ox), y: Math.floor(b - oz) }, 'superficie') && !parede(a, b), altura: (a, b) => mundo.alturaEm(px(a, b)) };
}

describe('MA4: no chão do jogo', () => {
  interface Lugar { x: number; z: number; olhar: readonly [number, number] }
  const caca = (q: Consultas, { x, z, olhar }: Lugar): void => {
    // Ela além da parede; ele, a presa e o grupo do lado de cá, indo para lá de vários pontos.
    let tocou = 0;
    for (const lado of [-3, 0, 3]) for (const esp of ['carnivoro', 'herbivoro'] as const) {
      const cx = x - olhar[1] * lado, cz = z + olhar[0] * lado;
      if (!q.livre(cx, cz)) continue;
      const { cs, c } = cacando(esp, cx, cz, q);
      for (let t = 0; t < 12; t += DT) {
        cs.passo(DT, 1, jog(x + olhar[0] * 11, z + olhar[1] * 11), q);
        expect(q.livre(c.x, c.z)).toBe(true);
        for (const m of cs.grupos[esp]) expect(q.parede!(m.x, m.z)).toBe(false);
        for (let a = 0; a < 6; a++) if (q.parede!(c.x + 0.7 * Math.cos(a), c.z + 0.7 * Math.sin(a))) tocou++;
      }
    }
    expect(tocou).toBeGreaterThan(0);
  };
  const presa = (s: number, q: Consultas, { x, z }: Lugar): void => {
    const p = new Perigo(PERIGO, s);
    p.proxPresa = 0;
    let vista = 0;
    for (let t = 0; t < 20; t += DT) {
      p.passo(DT, 1, { x, z, correndo: false, noAr: false, escondido: false }, q);
      if (!p.presa) continue;
      vista++;
      expect(q.parede!(p.presa.x, p.presa.z)).toBe(false);
    }
    expect(vista).toBeGreaterThan(0);
  };

  describe.each([42, 7, 1234, 99])('semente %i, no pé do paredão gigante', (s) => {
    let pe: Lugar, q: Consultas;
    // O plano da montanha leva segundos: num caso só dele, os outros o encontram pronto.
    it('o plano dela fica pronto', () => { MONTANHA.ligada = true; expect(planoDoRelevo(s).gigantes.length).toBeGreaterThan(1); });
    it('a janela tem a parede de um lado e chão do outro', () => {
      MONTANHA.ligada = true;
      pe = lugarDaMontanha(s, 'pe')!;
      q = doJogo(pe.x, pe.z, s);
      expect(q.livre(pe.x, pe.z)).toBe(true);
      expect(Array.from({ length: 24 }, (_, i) => 1 + i / 2).some((u) => q.parede!(pe.x + pe.olhar[0] * u, pe.z + pe.olhar[1] * u))).toBe(true);
    });
    it('nem caçador nem o grupo sobem a parede', () => { MONTANHA.ligada = true; caca(q, pe); });
    it('nem a presa', () => { MONTANHA.ligada = true; presa(s, q, pe); });
  });

  it.each([42, 7, 1234, 99])('semente %i: no barranco do RELEVO NOVO também não', (s) => {
    RELEVO_NOVO.ligada = true;
    const [x, z] = inicioDoMundo(s), b = lugarDoRelevo('barranco', s, { x, z })!, q = doJogo(b.x, b.z, s, 45);
    // O barranco quase todo se sobe a pé: a forma dele prova o contorno com a parede a 45°.
    caca(q, b);
    presa(s, q, b);
  });
});
