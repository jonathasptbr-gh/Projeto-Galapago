import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { biomaNoPonto } from '../src/sim/flora_f2';
import { FUNDO_QUE_ESCONDE, type PedraNaAgua } from '../src/sim/fuga_peixe';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { DEFS_MICRO, Microfauna, novoBicho, type Bicho, type ContextoMicro, type MundoMicro } from '../src/sim/microfauna';
import { hash2 } from '../src/sim/mapa/ruido';

/** BG2 (operador): o peixe não some no meio do nada: só no junco, no vão entre pedras grandes e no fundo do lago. */
const DT = 1 / 30, VISTA = DEFS_MICRO.populacao.vista_m;
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => true, comFome: true };

/** O lago ou o rio da semente mais perto da origem, longe da beira do mundo lido. */
function aguaDaSemente(semente: number, tipo: 'lago' | 'rio'): { x: number; z: number } {
  const [ox, oz] = origemDoSelo(semente);
  for (let r = 0; r < 600; r += 8) for (let k = 0; k < Math.max(1, r / 4); k++) {
    const a = (k / Math.max(1, r / 4)) * Math.PI * 2, x = ox + 40 + r * Math.cos(a), z = oz + 40 + r * Math.sin(a), b = aguaComBordaEm(x, z, semente);
    if (b.agua?.tipo === tipo && b.borda > 1 && (b.agua.poca ?? 0) < 0.5) return { x, z };
  }
  throw new Error(`semente ${semente} sem ${tipo}`);
}

/** O lago mais fundo a até 800 m da origem. */
function lagoFundo(semente: number): { x: number; z: number } {
  const [ox, oz] = origemDoSelo(semente);
  let melhor = { x: 0, z: 0 }, fundo = 0;
  for (let x = ox - 800; x <= ox + 800; x += 20) for (let z = oz - 800; z <= oz + 800; z += 20) {
    const b = aguaComBordaEm(x, z, semente);
    if (b.agua?.tipo !== 'lago' || b.borda < 1) continue;
    const f = b.agua.nivel - alturaJogoEm(x, z, semente);
    if (f > fundo) { fundo = f; melhor = { x, z }; }
  }
  return melhor;
}

/** Com o junco do mapa, sem ele, ou sem ele e com pares de pedras grandes espalhados pela água, de 12 em 12 m. */
type Cena = 'junco' | 'nada' | 'pedras';
type Agua = 'lago' | 'rio' | 'lago fundo';
function mundoDa(semente: number, tipo: Agua, cena: Cena): { m: MundoMicro; x0: number; z0: number; x1: number; z1: number } {
  const meio = tipo === 'lago fundo' ? lagoFundo(semente) : aguaDaSemente(semente, tipo), ox = Math.round((meio.x - 40) / 16) * 16, oz = Math.round((meio.z - 40) / 16) * 16, pedras = cena === 'pedras';
  const mapa = gerarJanela(ox, oz, semente), agua = campoAguaDaJanela(mapa, aguaJson);
  const todas: PedraNaAgua[] = [];
  if (pedras) for (let x = ox; x < ox + mapa.largura; x += 12) for (let z = oz; z < oz + mapa.altura; z += 12) todas.push({ x, z, raio: 0.6 }, { x: x + 1.7, z, raio: 0.6 });
  const guardada = new Map<string, ReturnType<typeof aguaComBordaEm>>();
  const borda = (x: number, z: number): ReturnType<typeof aguaComBordaEm> => {
    const k = `${x},${z}`;
    let b = guardada.get(k);
    if (!b) guardada.set(k, b = aguaComBordaEm(x, z, semente));
    return b;
  };
  return {
    x0: ox, z0: oz, x1: ox + mapa.largura, z1: oz + mapa.altura,
    m: {
      prof: (x, z) => { const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) }; return agua.dentro(c) ? agua.agua[agua.indice(c)] : 0; },
      borda: (x, z) => borda(x, z).borda,
      lago: (x, z) => borda(x, z).agua?.tipo === 'lago',
      junco: (x, z, r) => (cena === 'junco' ? juncoMaisPerto(x, z, r, semente) : null),
      bioma: (x, z) => biomaNoPonto(x, z, semente),
      pedras: (x, z, r) => todas.filter((p) => Math.hypot(p.x - x, p.z - z) <= r + p.raio),
    },
  };
}

/** Um peixe de verdade da semente, sozinho, com ela correndo atrás dele. `perto`: onde sumiu à vista e em quê. */
function perseguir(m: MundoMicro, casa: Bicho, veloz: number, n: number): { sumiu: string | null; pego: boolean; noSeco: number } {
  const mf = new Microfauna(n), b: Bicho = { ...novoBicho('teste:peixe', 'peixe', casa.casaX, casa.casaZ, casa.casaX, casa.casaZ, casa.fase, true), corrente: casa.corrente };
  const a = hash2(n, 3, 77) * Math.PI * 2, j = { x: b.x + 9 * Math.cos(a), z: b.z + 9 * Math.sin(a) };
  let noSeco = 0, seguidos = 0;
  for (let t = 0; t < 20; t += DT) {
    const d = Math.hypot(b.x - j.x, b.z - j.z), passo = Math.min(veloz * DT, d);
    if (d > 1e-6) { j.x += ((b.x - j.x) / d) * passo; j.z += ((b.z - j.z) / d) * passo; }
    for (const id of mf.bichos.keys()) if (id !== b.id) mf.bichos.delete(id);
    mf.bichos.set(b.id, b);
    const pegos = mf.passo(DT, { x: j.x, z: j.z, movendo: true, correndo: veloz > 4, noAr: false, nadando: false, escondida: false }, ctx, m, null);
    if (pegos.some((c) => c.id === b.id)) return { sumiu: null, pego: true, noSeco };
    seguidos = m.prof(b.x, b.z) <= 0.03 ? seguidos + 1 : 0;
    noSeco = Math.max(noSeco, seguidos);
    if (b.estado !== 'escondido') continue;
    const longe = Math.hypot(b.x - j.x, b.z - j.z) > VISTA;
    if (longe) return { sumiu: 'longe', pego: false, noSeco };
    if (m.junco(b.x, b.z, 0.1)) return { sumiu: 'junco', pego: false, noSeco };
    if (m.pedras!(b.x, b.z, 0.3).filter((p) => p.raio >= 0.45).length >= 2) return { sumiu: 'pedras', pego: false, noSeco };
    return { sumiu: m.lago!(b.x, b.z) && m.prof(b.x, b.z) >= FUNDO_QUE_ESCONDE ? 'fundo' : 'NADA', pego: false, noSeco };
  }
  return { sumiu: null, pego: false, noSeco };
}

describe('BG2 — o peixe só some onde se esconde', () => {
  const casos: [number, Agua][] = [[42, 'rio'], [7, 'rio'], [99, 'lago'], ...[1234, 5, 9001, 21].flatMap((s): [number, Agua][] => [[s, 'rio'], [s, 'lago']]), [1234, 'lago fundo'], [42, 'lago fundo']];
  it.each(casos)('semente %i, %s: perseguido, nunca some no meio do nada, e ainda se pesca', (semente, tipo) => {
    const conta: Record<string, number> = {};
    let pegos = 0, n = 0, seco = 0;
    for (const cena of tipo === 'lago fundo' ? ['nada'] as const : ['junco', 'nada', 'pedras'] as const) {
      const { m, x0, z0, x1, z1 } = mundoDa(semente, tipo, cena), cel = DEFS_MICRO.populacao.celula_m, anel = new Microfauna(semente);
      const peixes: Bicho[] = [];
      if (tipo !== 'lago fundo') for (let i = Math.ceil((x0 + 14) / cel); i * cel < x1 - 14; i++) for (let k = Math.ceil((z0 + 14) / cel); k * cel < z1 - 14; k++) {
        const p = anel.daCelula(i, k, m, ctx).find((q) => q.esp === 'peixe');
        if (p) peixes.push(p);
      }
      // (o raso do lago fundo é uma faixa estreita, às vezes de 5 células: os peixes vão a ela, em célula com água, e não em cima de pedra)
      if (tipo === 'lago fundo') for (let x = x0 + 14.5; x < x1 - 14; x++) for (let z = z0 + 14.5; z < z1 - 14 && peixes.length < 5; z++) {
        if (m.lago!(x, z) && m.prof(x, z) > 0.03 && m.prof(x, z) < 0.45 && m.borda!(x, z) > 0.6 && [[8, 0], [-8, 0], [0, 8], [0, -8]].some(([a, b]) => m.prof(x + a, z + b) > 1)) peixes.push(novoBicho('lago', 'peixe', x, z, x, z, hash2(x, z, 5), true));
      }
      for (const p of peixes) {
        for (const veloz of [2.5, 7]) {
          const r = perseguir(m, p, veloz, ++n);
          // (o caminho é conferido de 0,25 em 0,25 m: a quina de uma célula seca pode ficar no meio)
          seco = Math.max(seco, r.noSeco);
          if (r.pego) pegos++;
          const c = `${cena}:${r.sumiu ?? (r.pego ? 'pego' : 'à vista')}`;
          conta[c] = (conta[c] ?? 0) + 1;
          expect(r.sumiu, `(${p.casaX.toFixed(1)}, ${p.casaZ.toFixed(1)}) a ${veloz} m/s`).not.toBe('NADA');
        }
      }
    }
    const texto = JSON.stringify(conta);
    if (tipo !== 'lago fundo') expect(conta['junco:junco'], texto).toBeGreaterThan(0);
    if (tipo === 'rio') expect(conta['pedras:pedras'], texto).toBeGreaterThan(0);
    if (tipo === 'lago fundo') expect(conta['nada:fundo'], texto).toBeGreaterThan(0);
    else expect(conta['nada:à vista'], texto).toBeGreaterThan(0);
    expect(seco * DT * 3.6).toBeLessThan(0.3);
    expect(n, texto).toBeGreaterThan(tipo === 'lago fundo' ? 1 : 5);
    expect(pegos).toBeGreaterThan(0);
  }, 60_000);

  /** Um lago raso e comprido, sem esconderijo; `seco`: o trecho que secou. */
  const raso = (seco = (_x: number): boolean => false): MundoMicro => ({ prof: (x, z) => (Math.abs(z) < 6 && !seco(x) ? 0.3 : 0), bioma: () => 'planicie', junco: () => null, lago: () => true });
  const parada = { x: 0, z: 7, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false };

  it('na troca de estação, o peixe à vista que a regra não quer mais foge, e só sai da lista fora da vista', () => {
    let foram = 0;
    for (let s = 0; s < 6; s++) {
      const mf = new Microfauna(s), m = raso(), inverno = { ...ctx, estacao: 3 };
      for (let k = 0; k < 90; k++) mf.passo(DT, parada, ctx, m, null);
      const eram = [...mf.bichos.values()].filter((b) => b.esp === 'peixe').length;
      expect(eram).toBeGreaterThan(3);
      let antes = new Map<string, number>();
      for (let k = 0; k < 900; k++) {
        mf.passo(DT, parada, inverno, m, null);
        const agora = new Map([...mf.bichos.values()].filter((b) => b.esp === 'peixe').map((b) => [b.id, Math.hypot(b.x - parada.x, b.z - parada.z)] as const));
        for (const [id, d] of antes) if (!agora.has(id)) { foram++; expect(d).toBeGreaterThan(VISTA - 0.5); }
        antes = agora;
      }
    }
    expect(foram).toBeGreaterThan(0);
  });

  it('parado à vista longe de casa: volta quando ela sai, e não fica no trecho que secou', () => {
    let seco = Infinity;
    const m = raso((x) => x < 0 || x > 16 || x > seco), mf = new Microfauna(3), b = novoBicho('teste:peixe', 'peixe', 3, 0, 3, 0, 0.4, true);
    const rodar = (s: number, j: typeof parada): void => {
      for (let t = 0; t < s; t += DT) {
        for (const id of mf.bichos.keys()) if (id !== b.id) mf.bichos.delete(id);
        mf.bichos.set(b.id, b);
        mf.passo(DT, j, ctx, m, null);
        expect(b.estado, `${b.x} ${b.z} ${b.onde} ${j.x}`).not.toBe('escondido');
      }
    };
    const perto = { ...parada, x: 1, z: 0 }, longe = { ...parada, x: -6, z: 0 };
    rodar(2, longe);
    rodar(0.2, { ...perto, movendo: true });
    rodar(10, perto);
    expect(b.x).toBeGreaterThan(12);
    expect(b.estado).toBe('livre');
    seco = b.x - 1.5;
    (mf as unknown as { aguaDaFugaMudou(x: number, z: number, w: MundoMicro): void }).aguaDaFugaMudou(12, 0, m);
    rodar(40, longe);
    expect(b.estado).toBe('livre');
    expect(m.prof(b.x, b.z)).toBeGreaterThan(0.03);
    expect(Math.hypot(b.x - b.casaX, b.z - b.casaZ)).toBeLessThan(0.01);
  });
});
