import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { NADO, criarMicrofaunaView, type MundoMicroView } from '../src/microfauna_view';
import { campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { biomaNoPonto } from '../src/sim/flora_f2';
import { escolherFuga, mapaDeFuga, mapearFuga, rotaPelaAgua, trechoMolhado, type AguaDaFuga, type MapaDeFuga } from '../src/sim/fuga_peixe';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { DEFS_MICRO, Microfauna, defsPeixeRio, temFeixe, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';

const D = defsPeixeRio();
const DT = 1 / 30;
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => false, comFome: true };
const ela = (x: number, z: number, o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x, z, movendo: true, correndo: false, noAr: false, nadando: false, escondida: false, ...o,
});
type P = { x: number; z: number };
const lido = (m: AguaDaFuga, x: number, z: number): MapaDeFuga => {
  const mapa = mapaDeFuga(x, z, D);
  for (const leituras of mapearFuga(mapa, m, D)) expect(leituras).toBeLessThanOrEqual(30);
  return mapa;
};
const fim = (r: P[]): P => r[r.length - 1];
/** Um feixe de juncos: pés a 0,4 m em volta do centro. */
const feixe = (x: number, z: number): P[] => [0, 1, 2, 3, 4, 5].map((k) => ({ x: x + 0.4 * Math.cos(k), z: z + 0.4 * Math.sin(k) }));
const comJuncos = (prof: AguaDaFuga['prof'], pes: P[]): MundoMicro => ({
  prof, bioma: () => 'planicie',
  junco: (x, z, r) => pes.filter((p) => Math.hypot(p.x - x, p.z - z) <= r).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null,
});
/** Todo o caminho está na água, a partir de `de`. */
const naAgua = (m: AguaDaFuga, de: P, rota: P[]): boolean => rota.every((p, i) => trechoMolhado(m, i ? rota[i - 1] : de, p));

describe('R25 — o peixe foge para longe, até um feixe de juncos', () => {
  const lago = (x: number): number => (x < 0 ? 0 : 0.3);

  it('vai ao feixe longe dela, não ao que está ao lado; o cardume se espalha pelos pés', () => {
    const m = comJuncos(lago, [...feixe(6, 2), ...feixe(5, 11)]);
    const mapa = lido(m, 4, 3), fins = new Set<string>();
    for (const fase of [0, 0.3, 0.6, 0.9]) {
      const f = escolherFuga(mapa, m, { x: 4, z: 3 }, { x: 6.5, z: 1 }, fase, D);
      expect(f.junco).toBe(true);
      expect(Math.hypot(fim(f.rota).x - 5, fim(f.rota).z - 11)).toBeLessThan(0.5);
      fins.add(`${fim(f.rota).x},${fim(f.rota).z}`);
    }
    expect(fins.size).toBeGreaterThan(1);
  });

  it('entre dois feixes igualmente longe, o da água mais funda', () => {
    const m = comJuncos((x, z) => (x < 0 ? 0 : z > 0 ? 0.8 : 0.2), [...feixe(5, 8), ...feixe(5, -8)]);
    expect(fim(escolherFuga(lido(m, 5, 0), m, { x: 5, z: 0 }, { x: 3, z: 0 }, 0.5, D).rota).z).toBeGreaterThan(7);
  });

  it('segue a água: contorna a língua de terra e não alcança o junco do outro lado do seco', () => {
    // Uma parede de terra em x 4–5, aberta só em z > 5; e uma poça isolada em x > 14.
    const prof = (x: number, z: number): number => (x < 0 || x > 12 && x < 14 || (x >= 4 && x < 5 && z < 5) ? 0 : 0.3);
    const m = comJuncos(prof, [...feixe(7, 1), ...feixe(15, 3)]), de = { x: 2, z: 2 };
    const f = escolherFuga(lido(m, 2, 2), m, de, { x: 1, z: -1 }, 0.2, D);
    expect(Math.hypot(fim(f.rota).x - 7, fim(f.rota).z - 1)).toBeLessThan(0.5);
    expect(f.rota.length).toBeGreaterThan(1);
    expect(naAgua(m, de, f.rota)).toBe(true);
  });

  it('o caminho não passa por ela; cercado, mergulha onde está', () => {
    const corrego = comJuncos((_x, z) => (Math.abs(z) < 1 ? 0.3 : 0), [...feixe(9, 0), ...feixe(-6, 0)]), de = { x: 0, z: 0 };
    // Ela no meio do córrego, entre ele e o feixe da direita: vai para o da esquerda.
    expect(fim(escolherFuga(lido(corrego, 0, 0), corrego, de, { x: 2, z: 0 }, 0, D).rota).x).toBeLessThan(-5);
    const poca = comJuncos((x, z) => (Math.hypot(x, z) < 1.5 ? 0.2 : 0), []);
    const f = escolherFuga(lido(poca, 0, 0), poca, de, { x: 1, z: 0 }, 0, D);
    expect(f).toEqual({ rota: [de], junco: false });
  });

  it('sem junco ao alcance: o ponto mais fundo e longe dela', () => {
    const m = comJuncos((x) => (x < 0 ? 0 : Math.min(1, 0.1 + x * 0.1)), []), de = { x: 2, z: 0 };
    const f = escolherFuga(lido(m, 2, 0), m, de, { x: 0, z: 0 }, 0.4, D);
    expect(f.junco).toBe(false);
    expect(fim(f.rota).x).toBeGreaterThan(8);
    expect(m.prof(fim(f.rota).x, 0)).toBeGreaterThan(0.85);
    expect(temFeixe(m, 2, 0)).toBe(false);
    // O cardume se espalha também ali.
    expect(new Set([0, 0.3, 0.6, 0.9].map((fase) => JSON.stringify(fim(escolherFuga(lido(m, 2, 0), m, de, { x: 0, z: 0 }, fase, D).rota)))).size).toBeGreaterThan(1);
  });

  it('a água que secou depois da leitura fecha o caminho', () => {
    let seco = false;
    const m = comJuncos((x) => (x < 0 || (seco && x > 5 && x < 6) ? 0 : 0.3), feixe(9, 0));
    const mapa = lido(m, 2, 0);
    expect(rotaPelaAgua(mapa, m, { x: 2, z: 0 }, { x: 9, z: 0 })).not.toBeNull();
    seco = true;
    expect(rotaPelaAgua(mapa, m, { x: 2, z: 0 }, { x: 9, z: 0 })).toBeNull();
  });
});

/** Um peixe sozinho com a casa em `(x, z)`, sem o anel. */
function sozinho(x: number, z: number): { mf: Microfauna; b: Bicho; so(): void } {
  const mf = new Microfauna(42);
  const agua: MundoMicro = { prof: () => 0.3, bioma: () => 'planicie', junco: () => null };
  mf.chamar(x, z, agua);
  const b = mf.bichos.get('teste:peixe')!;
  b.x = b.casaX = x;
  b.z = b.casaZ = z;
  const so = (): void => { for (const id of mf.bichos.keys()) if (id !== b.id) mf.bichos.delete(id); };
  so();
  return { mf, b, so };
}

describe('R25 — a ida e a volta', () => {
  const m = comJuncos((x) => (x < 0 ? 0 : 0.4), feixe(9, 0));

  it('nada até o feixe, some lá dentro e volta para casa pela água, sem salto', () => {
    const { mf, b, so } = sozinho(2, 0);
    let x = b.x, z = b.z, visto = '', andouVoltando = 0;
    const passo = (j: JogadorMicro): void => {
      mf.passo(DT, j, ctx, m, null);
      so();
      const d = Math.hypot(b.x - x, b.z - z);
      expect(d).toBeLessThanOrEqual(DEFS_MICRO.especies.peixe.fuga_ms * DT + 1e-6);
      expect(m.prof(b.x, b.z)).toBeGreaterThan(0.03);
      if (b.estado === 'livre' && visto.endsWith('escondido')) andouVoltando += d;
      if (!visto.endsWith(b.estado)) visto += ` ${b.estado}`;
      x = b.x;
      z = b.z;
    };
    // Ela a 10 m, parada: a água em volta dele vai sendo lida antes do susto.
    for (let t = 0; t < 2; t += DT) passo(ela(-8, 0, { movendo: false }));
    passo(ela(0.5, 0));
    expect(b.estado).toBe('fugindo');
    for (let t = 0; t < 5; t += DT) passo(ela(0.5, 0, { movendo: false }));
    expect(b.estado).toBe('escondido');
    expect(Math.hypot(b.x - 9, b.z)).toBeLessThan(0.5);
    // Ela na casa dele: não volta. Longe, volta nadando.
    for (let t = 0; t < 8; t += DT) passo(ela(0.5, 0, { movendo: false }));
    expect(b.estado).toBe('escondido');
    for (let t = 0; t < 30; t += DT) passo(ela(-16, 0));
    expect(b.estado).toBe('livre');
    expect(Math.hypot(b.x - 2, b.z)).toBeLessThan(1e-6);
    expect(b.rota).toBeNull();
    expect(visto).toBe(' livre fugindo escondido livre');
  });

  it('assustado antes de a água estar lida, já foge para algum lado', () => {
    const { mf, b } = sozinho(2, 0);
    mf.abalo({ tipo: 'pouso', x: 1, z: 0 }, ela(1, 0), ctx, m, []);
    expect(b.estado).toBe('fugindo');
    expect(b.rota!.length).toBeGreaterThan(0);
  });

  it('desenhado: só começa a sumir dentro do feixe, já perto do fundo', () => {
    const mundo: MundoMicroView = { ...m, altura: () => 0 };
    const cena = new THREE.Scene(), v = criarMicrofaunaView(cena, 42);
    v.chamar(2, 0, mundo);
    const b = v.sim.bichos.get('teste:peixe')!;
    b.x = b.casaX = 2;
    b.z = b.casaZ = 0;
    const agua = cena.getObjectByName('microfauna-agua') as THREE.InstancedMesh, dados = agua.geometry.getAttribute('aDado') as THREE.InstancedBufferAttribute, mat = new THREE.Matrix4(), p = new THREE.Vector3();
    const quadro = (j: JogadorMicro): { x: number; y: number; alfa: number } | null => {
      v.quadro(DT, j, ctx, mundo, null);
      for (const id of v.sim.bichos.keys()) if (id !== b.id) v.sim.bichos.delete(id);
      // O corpo (tipo 0) mais perto de onde ele está (os outros do anel somem onde estavam).
      let q: { x: number; y: number; alfa: number } | null = null, dMin = 1.5;
      for (let i = 0; i < agua.count; i++) {
        if (dados.getX(i) !== 0) continue;
        agua.getMatrixAt(i, mat);
        p.setFromMatrixPosition(mat);
        const d = Math.hypot(p.x - b.x, p.z - b.z);
        if (d >= dMin) continue;
        dMin = d;
        q = { x: p.x, y: p.y, alfa: dados.getY(i) };
      }
      return q;
    };
    for (let t = 0; t < 2; t += DT) quadro(ela(-8, 0, { movendo: false }));
    const cheio = quadro(ela(-8, 0, { movendo: false }))!;
    let some: { x: number; y: number } | null = null, sumiu = false;
    for (let t = 0; t < 8; t += DT) {
      const q = quadro(ela(0.5, 0));
      if (!q) { sumiu = true; break; }
      if (!some && q.alfa < cheio.alfa - 0.01) some = q;
    }
    expect(sumiu).toBe(true);
    expect(Math.abs(some!.x - 9)).toBeLessThan(0.4 + NADO.dentroM + 0.1);
    expect(some!.y).toBeLessThan(cheio.y - 0.15);
  });
});

describe('R25 — os casos vizinhos da fuga', () => {
  const calmo = (x: number, z: number): JogadorMicro => ela(x, z, { movendo: false });

  it('vários cardumes assustados antes de a água estar lida: ninguém some em água aberta', () => {
    const casas = [[2, 0], [3, 14], [2, -15]], m = comJuncos((x) => (x < 0 ? 0 : 0.4), [...feixe(10, 1), ...feixe(10, 14), ...feixe(10, -14)]);
    const mf = new Microfauna(42);
    mf.chamar(2, 0, { ...m, prof: () => 0.3 });
    const modelo = mf.bichos.get('teste:peixe')!;
    mf.bichos.clear();
    const peixes = casas.map(([x, z], k) => ({ ...modelo, id: `teste:peixe${k}`, x, z, casaX: x, casaZ: z }) as Bicho);
    for (const p of peixes) mf.bichos.set(p.id, p);
    for (const p of peixes) mf.abalo({ tipo: 'cratera', x: p.x - 1, z: p.z }, calmo(-6, 0), ctx, m, []);
    for (let t = 0; t < 8; t += DT) {
      mf.passo(DT, calmo(-6, 0), ctx, m, null);
      for (const id of mf.bichos.keys()) if (!id.startsWith('teste:peixe')) mf.bichos.delete(id);
      for (const p of peixes) if (p.estado === 'escondido') expect(Math.min(...[1, 14, -14].map((z) => Math.hypot(p.x - 10, p.z - z))), p.id).toBeLessThan(0.5);
    }
    expect(peixes.every((p) => p.estado === 'escondido')).toBe(true);
  });

  it('ela entra no caminho: ele escolhe outro, sem passar por ela', () => {
    const { mf, b, so } = sozinho(1, 0), m = comJuncos((x) => (x < 0 ? 0 : 0.4), [...feixe(12, 0), ...feixe(5, 10)]);
    for (let t = 0; t < 2; t += DT) { mf.passo(DT, calmo(-8, 0), ctx, m, null); so(); }
    mf.abalo({ tipo: 'pouso', x: 0, z: -1 }, calmo(-8, 0), ctx, m, []);
    const alvo = { x: b.refX, z: b.refZ }, meio = { x: (1 + alvo.x) / 2, z: alvo.z / 2 };
    let perto = Infinity;
    for (let t = 0; t < 8 && b.estado !== 'escondido'; t += DT) {
      mf.passo(DT, calmo(meio.x, meio.z), ctx, m, null);
      so();
      perto = Math.min(perto, Math.hypot(b.x - meio.x, b.z - meio.z));
    }
    expect(b.estado).toBe('escondido');
    expect(perto).toBeGreaterThan(0.7);
    expect(Math.min(Math.hypot(b.x - 12, b.z), Math.hypot(b.x - 5, b.z - 10))).toBeLessThan(0.5);
  });

  it('a água seca no meio da fuga ou da volta: ele vai a outro esconderijo, e sempre acaba em casa', () => {
    let seco = false;
    const m = comJuncos((x) => (x < 0 || (seco && x > 5.5 && x < 7.5) ? 0 : 0.4), [...feixe(10, 0), ...feixe(3, 10)]);
    const { mf, b, so } = sozinho(2, 0), muda = mf as unknown as { aguaDaFugaMudou(x: number, z: number, m: MundoMicro): void };
    const rodar = (s: number, j: JogadorMicro, ate = ''): void => { for (let t = 0; t < s && b.estado !== ate; t += DT) { mf.passo(DT, j, ctx, m, null); so(); } };
    rodar(2, calmo(-8, 0));
    mf.abalo({ tipo: 'pouso', x: 1, z: -1 }, calmo(-8, 0), ctx, m, []);
    expect(b.refX).toBeGreaterThan(9);
    rodar(0.3, calmo(-8, 0));
    seco = true;
    muda.aguaDaFugaMudou(6.5, 0, m);
    expect(b.estado).toBe('fugindo');
    rodar(8, calmo(-8, 0), 'escondido');
    expect(Math.hypot(b.x - 3, b.z - 10)).toBeLessThan(0.5);
    // A volta cortada: mergulha ali e reaparece em casa.
    seco = false;
    muda.aguaDaFugaMudou(6.5, 0, m);
    b.x = 10;
    b.z = 0;
    b.estado = 'escondido';
    rodar(40, ela(-16, 0), 'livre');
    expect(b.rota).not.toBeNull();
    seco = true;
    muda.aguaDaFugaMudou(6.5, 0, m);
    expect(b.estado).toBe('escondido');
    rodar(40, ela(-16, 0), 'livre');
    rodar(20, ela(-16, 0));
    expect(Math.hypot(b.x - 2, b.z)).toBeLessThan(0.01);
  });
});

describe('R25 — no mundo, em qualquer semente', () => {
  it.each([42, 7, 1234, 5, 9001])('semente %i: o peixe com junco ao alcance some longe dela, dentro dele, sem sair da água', (semente) => {
    const [ox, oz] = origemDoSelo(semente), mapa = gerarJanela(ox, oz, semente), agua = campoAguaDaJanela(mapa, aguaJson);
    const m: MundoMicro = {
      prof: (x, z) => {
        const c = { x: Math.floor(x - ox), y: Math.floor(z - oz) };
        return agua.dentro(c) ? agua.agua[agua.indice(c)] : 0;
      },
      borda: (x, z) => aguaComBordaEm(x, z, semente).borda,
      junco: (x, z, r) => juncoMaisPerto(x, z, r, semente), bioma: (x, z) => biomaNoPonto(x, z, semente),
    };
    const mf = new Microfauna(semente), cel = DEFS_MICRO.populacao.celula_m;
    let n = 0, noJunco = 0, longe = 0;
    for (let i = Math.ceil((ox + 14) / cel); i * cel < ox + mapa.largura - 14; i++) for (let k = Math.ceil((oz + 14) / cel); k * cel < oz + mapa.altura - 14; k++) {
      const p = mf.daCelula(i, k, m, ctx).find((b) => b.esp === 'peixe');
      if (!p) continue;
      const mapaDele = lido(m, p.casaX, p.casaZ);
      for (const a of [0, 1.5, 3, 4.5]) {
        const j = { x: p.casaX + Math.cos(a) * 2.8, z: p.casaZ + Math.sin(a) * 2.8 };
        const f = escolherFuga(mapaDele, m, p, j, p.fase, D);
        expect(naAgua(m, p, f.rota)).toBe(true);
        n++;
        if (f.junco) noJunco++;
        if (Math.hypot(fim(f.rota).x - j.x, fim(f.rota).z - j.z) >= 5) longe++;
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(noJunco / n).toBeGreaterThan(0.7);
    expect(longe / n).toBeGreaterThan(0.7);
  });
});
