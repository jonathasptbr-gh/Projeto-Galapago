import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { NADO, criarMicrofaunaView, type MundoMicroView } from '../src/microfauna_view';
import { campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { biomaNoPonto } from '../src/sim/flora_f2';
import { FUNDO_QUE_ESCONDE, escolherFuga, mapaDeFuga, mapearFuga, rotaPelaAgua, temperamentoDoPeixe, trechoMolhado, type AguaDaFuga, type MapaDeFuga } from '../src/sim/fuga_peixe';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { gerarJanela } from '../src/sim/mapa/janela';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { DEFS_MICRO, Microfauna, defsPeixeRio, temFeixe, type Bicho, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { distAoSegmento } from '../src/sim/rng';

const D = defsPeixeRio();
const DT = 1 / 30;
/** Todo peixe vai até onde o mapa da fuga alcança: só o caminho está em prova. */
const LONGE = { ...DEFS_MICRO, peixe_rio: { ...D, temperamento: { grupos: [{ parte: 1, m: [12, 12] as [number, number] }], susto_varia: 0, susto_x: [1, 1] as [number, number], velocidade_x: [1, 1] as [number, number], reacao_s: [0, 0] as [number, number] } } };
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
      const f = escolherFuga(mapa, m, { x: 4, z: 3 }, { x: 6.5, z: 1 }, fase, D, D.esconde_m);
      expect(f.onde).toBe('junco');
      expect(Math.hypot(fim(f.rota).x - 5, fim(f.rota).z - 11)).toBeLessThan(0.5);
      fins.add(`${fim(f.rota).x},${fim(f.rota).z}`);
    }
    expect(fins.size).toBeGreaterThan(1);
  });

  it('entre dois feixes igualmente longe, o da água mais funda', () => {
    const m = comJuncos((x, z) => (x < 0 ? 0 : z > 0 ? 0.8 : 0.2), [...feixe(5, 8), ...feixe(5, -8)]);
    expect(fim(escolherFuga(lido(m, 5, 0), m, { x: 5, z: 0 }, { x: 3, z: 0 }, 0.5, D, D.esconde_m).rota).z).toBeGreaterThan(7);
  });

  it('segue a água: contorna a língua de terra e não alcança o junco do outro lado do seco', () => {
    // Uma parede de terra em x 4–5, aberta só em z > 5; e uma poça isolada em x > 14.
    const prof = (x: number, z: number): number => (x < 0 || x > 12 && x < 14 || (x >= 4 && x < 5 && z < 5) ? 0 : 0.3);
    const m = comJuncos(prof, [...feixe(7, 1), ...feixe(15, 3)]), de = { x: 2, z: 2 };
    const f = escolherFuga(lido(m, 2, 2), m, de, { x: 1, z: -1 }, 0.2, D, D.esconde_m);
    expect(Math.hypot(fim(f.rota).x - 7, fim(f.rota).z - 1)).toBeLessThan(0.5);
    expect(f.rota.length).toBeGreaterThan(1);
    expect(naAgua(m, de, f.rota)).toBe(true);
  });

  it('o caminho não passa por ela; cercado, dispara por um lado, à vista', () => {
    const corrego = comJuncos((_x, z) => (Math.abs(z) < 1 ? 0.3 : 0), [...feixe(9, 0), ...feixe(-6, 0)]), de = { x: 0, z: 0 };
    // Ela no meio do córrego, entre ele e o feixe da direita: vai para o da esquerda.
    expect(fim(escolherFuga(lido(corrego, 0, 0), corrego, de, { x: 2, z: 0 }, 0, D, D.esconde_m).rota).x).toBeLessThan(-5);
    const poca = comJuncos((x, z) => (Math.hypot(x, z) < 2.5 ? 0.2 : 0), []);
    const f = escolherFuga(lido(poca, 0, 0), poca, de, { x: 1, z: 0 }, 0, D, D.esconde_m);
    expect(f.onde).toBeNull();
    expect(fim(f.rota).x).toBeLessThan(0);
    // Sem um metro e meio de água para onde ir, fica onde está.
    const pocinha = comJuncos((x, z) => (Math.hypot(x, z) < 0.8 ? 0.2 : 0), []);
    expect(escolherFuga(lido(pocinha, 0, 0), pocinha, de, { x: 1, z: 0 }, 0, D, D.esconde_m).rota).toEqual([de]);
  });

  it('no lago, sem junco ao alcance: some só onde a água é funda, longe dela', () => {
    const m = { ...comJuncos((x) => (x < 0 ? 0 : Math.min(1.4, 0.1 + x * 0.12)), []), lago: () => true }, de = { x: 2, z: 0 };
    const f = escolherFuga(lido(m, 2, 0), m, de, { x: 0, z: 0 }, 0.4, D, D.esconde_m);
    expect(f.onde).toBe('fundo');
    expect(m.prof(fim(f.rota).x, 0)).toBeGreaterThanOrEqual(FUNDO_QUE_ESCONDE);
    // A mesma água num rio, ou o lago raso: não some, vai para longe dela.
    for (const outra of [{ ...m, lago: () => false }, { ...m, prof: (x: number) => Math.min(0.9, m.prof(x, 0)) }]) {
      const g = escolherFuga(lido(outra, 2, 0), outra, de, { x: 0, z: 0 }, 0.4, D, D.esconde_m);
      expect(g.onde).toBeNull();
      expect(Math.hypot(fim(g.rota).x, fim(g.rota).z)).toBeGreaterThan(8);
    }
    expect(temFeixe(m, 2, 0)).toBe(false);
    // O cardume se espalha também ali.
    expect(new Set([0, 0.3, 0.6, 0.9].map((fase) => JSON.stringify(fim(escolherFuga(lido(m, 2, 0), m, de, { x: 0, z: 0 }, fase, D, D.esconde_m).rota)))).size).toBeGreaterThan(1);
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
  const mf = new Microfauna(42, LONGE);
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
    const mf = new Microfauna(42, LONGE);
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
    const m = comJuncos((x) => (x < 0 || (seco && x > 5.5 && x < 7.5) ? 0 : 0.4), [...feixe(10, 0), ...feixe(3, 7)]);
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
    expect(Math.hypot(b.x - 3, b.z - 7)).toBeLessThan(0.5);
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
    expect(b.estado).toBe('fugindo');
    rodar(10, ela(-16, 0), 'escondido');
    expect(Math.min(Math.hypot(b.x - 10, b.z), Math.hypot(b.x - 3, b.z - 7))).toBeLessThan(0.5);
    seco = false;
    muda.aguaDaFugaMudou(6.5, 0, m);
    rodar(40, ela(-16, 0), 'livre');
    rodar(20, ela(-16, 0));
    expect(Math.hypot(b.x - 2, b.z)).toBeLessThan(0.01);
  });
});

describe('CB7 — o temperamento de cada peixe', () => {
  const peixes = Array.from({ length: 2000 }, (_, k) => (k + 0.5) / 2000);

  it('é sempre o mesmo, muda pouco de um susto a outro e separa a maioria perto, uns no meio e poucos longe', () => {
    const ate = peixes.map((f) => temperamentoDoPeixe(f, 1, D).alcance);
    expect(peixes.map((f) => temperamentoDoPeixe(f, 1, D).alcance)).toEqual(ate);
    const parte = (a: number, b: number): number => ate.filter((m) => m >= a && m < b).length / ate.length;
    expect(parte(0, 4)).toBeGreaterThan(0.5);
    expect(parte(4, 6.5)).toBeGreaterThan(0.1);
    expect(parte(6.5, 13)).toBeGreaterThan(0.05);
    expect(parte(6.5, 13)).toBeLessThan(0.2);
    for (const f of peixes.slice(0, 200)) {
      const sustos = [1, 2, 3, 4, 5, 6].map((n) => temperamentoDoPeixe(f, n, D));
      const m = sustos.map((t) => t.alcance);
      expect(new Set(m).size).toBeGreaterThan(1);
      expect(Math.max(...m) / Math.min(...m)).toBeLessThan(1.51);
      expect(new Set(sustos.map((t) => `${t.velocidade},${t.reacao},${t.susto}`)).size).toBe(1);
    }
    expect(new Set(peixes.map((f) => temperamentoDoPeixe(f, 1, D).velocidade)).size).toBeGreaterThan(1900);
  });

  it('com fundo de lago no alcance ele fica perto, em vez de atravessar até o junco longe; a sombra da copa não esconde', () => {
    const de = { x: 3, z: 0 }, dela = { x: 0.5, z: 0 };
    const m = { ...comJuncos((x) => (x < 0 ? 0 : x > 4 ? 1.2 : 0.3), feixe(12, 0)), lago: () => true }, mapa = lido(m, 3, 0);
    expect(escolherFuga(mapa, m, de, dela, 0.5, D, 11).onde).toBe('junco');
    const perto = escolherFuga(mapa, m, de, dela, 0.5, D, 2.5);
    expect(perto.onde).toBe('fundo');
    expect(Math.hypot(fim(perto.rota).x - 3, fim(perto.rota).z)).toBeLessThan(3.2);
    const sombra = { ...comJuncos((x) => (x < 0 ? 0 : 0.3), []), lago: () => true, copa: () => ({ x: 3, z: -3, raio: 2, topo: 3 }) };
    expect(escolherFuga(lido(sombra, 3, 0), sombra, de, dela, 0, D, 2.5).onde).toBeNull();
  });

  it('no rio, some no vão entre duas pedras grandes; pedra miúda, sozinha ou longe da outra não esconde', () => {
    const rio = (pedras: { x: number; z: number; raio: number }[]) => ({ ...comJuncos((_x, z) => (Math.abs(z) < 2 ? 0.4 : 0), []), pedras: () => pedras });
    const de = { x: 0, z: 0 }, dela = { x: -2.5, z: 0 };
    const vai = (pedras: { x: number; z: number; raio: number }[]) => { const m = rio(pedras); return escolherFuga(lido(m, 0, 0), m, de, dela, 0, D, D.esconde_m); };
    const f = vai([{ x: 6, z: -0.8, raio: 0.6 }, { x: 6, z: 0.8, raio: 0.6 }]);
    expect(f.onde).toBe('pedras');
    expect(fim(f.rota)).toMatchObject({ x: 6, z: 0 });
    // Pedras em fila com ele: entra de lado, sem passar por dentro de nenhuma.
    const par = [{ x: 4.15, z: 0, raio: 0.6 }, { x: 5.85, z: 0, raio: 0.6 }], g = vai(par);
    expect(g.onde).toBe('pedras');
    [de, ...g.rota].slice(1).forEach((q, k) => { const p = k ? g.rota[k - 1] : de; for (const s of par) expect(distAoSegmento(s.x, s.z, p.x, p.z, q.x, q.z)).toBeGreaterThanOrEqual(0.599); });
    for (const nao of [[{ x: 6, z: 0, raio: 0.9 }], [{ x: 6, z: -0.4, raio: 0.2 }, { x: 6, z: 0.4, raio: 0.2 }], [{ x: 6, z: -1.5, raio: 0.6 }, { x: 6, z: 1.5, raio: 0.6 }]]) expect(vai(nao).onde).toBeNull();
  });

  it('sem nada no alcance, vai longe; dois peixes assustados juntos não saem iguais', () => {
    // Uma língua estreita de água: ela perto demais de tudo o que há a 2 m.
    const canal = comJuncos((_x, z) => (Math.abs(z) < 1 ? 0.3 : 0), []), de = { x: 0, z: 0 };
    const f = fim(escolherFuga(lido(canal, 0, 0), canal, de, { x: -0.9, z: 0 }, 0, D, 1.5).rota);
    expect(f.x).toBeGreaterThan(1.9);
    const mf = new Microfauna(42), m = comJuncos((x) => (x < 0 ? 0 : 0.4), feixe(9, 0));
    mf.chamar(2, 0, { ...m, prof: () => 0.3 });
    const modelo = mf.bichos.get('teste:peixe')!;
    mf.bichos.clear();
    const dois = [0.13, 0.71].map((fase, k) => ({ ...modelo, id: `teste:peixe${k}`, fase, x: 3, z: 0, casaX: 3, casaZ: 0 }) as Bicho);
    for (const p of dois) mf.bichos.set(p.id, p);
    const parada = ela(0.5, 0, { movendo: false });
    mf.abalo({ tipo: 'pouso', x: 1, z: 0 }, parada, ctx, m, []);
    for (let t = 0; t < 0.5; t += DT) mf.passo(DT, parada, ctx, m, null);
    expect(dois.map((p) => p.sustos)).toEqual([1, 1]);
    const andou = dois.map((p) => Math.hypot(p.x - 3, p.z));
    expect(Math.abs(andou[0] - andou[1])).toBeGreaterThan(0.05);
    // O segundo abalo no meio da fuga não é outro susto.
    mf.abalo({ tipo: 'pouso', x: 1, z: 0 }, parada, ctx, m, []);
    expect(dois.map((p) => p.sustos)).toEqual([1, 1]);
  });
});

describe('CB7 — o temperamento no jogo (`passo`, `abalo`, a mira do bote)', () => {
  const PE = DEFS_MICRO.especies.peixe, fases = Array.from({ length: 200 }, (_, k) => (k + 0.5) / 200), tem = (f: number, n = 1) => temperamentoDoPeixe(f, n, D);
  const lago = (x: number): number => (x < 0 ? 0 : 0.4), longe = ela(-6, 0, { movendo: false });
  /** O peixe da `fase` em (3, 0), com os dados do jogo e o mapa da fuga já lido. */
  const peixe = (fase: number, m: MundoMicro): { mf: Microfauna; b: Bicho; passo(j?: JogadorMicro): void } => {
    const mf = new Microfauna(42);
    mf.chamar(3, 0, { prof: () => 0.3, bioma: () => 'planicie', junco: () => null });
    const b = mf.bichos.get('teste:peixe')!;
    Object.assign(b, { x: 3, casaX: 3, z: 0, casaZ: 0, fase });
    const passo = (j = longe): void => { mf.passo(DT, j, ctx, m, null); for (const id of mf.bichos.keys()) if (id !== b.id) mf.bichos.delete(id); };
    for (let t = 0; t < 2; t += DT) passo();
    Object.assign(b, { x: 3, z: 0 });
    return { mf, b, passo };
  };
  const susto = (mf: Microfauna, m: MundoMicro): void => mf.abalo({ tipo: 'pouso', x: 1, z: 0 }, longe, ctx, m, []);

  it('com juncos a 2, 5 e 9 m, cada um vai até onde o temperamento manda', () => {
    const m = comJuncos(lago, [...feixe(5, 0), ...feixe(8, 0), ...feixe(12, 0)]);
    const nadou = (f: number): number => { const { mf, b } = peixe(f, m); susto(mf, m); return Math.hypot(b.refX - 3, b.refZ); };
    for (const f of fases.filter((q) => tem(q).alcance > 2.5 && tem(q).alcance < 4).slice(0, 6)) expect(nadou(f)).toBeLessThan(2.6);
    const vaoLonge = fases.filter((q) => tem(q).alcance > 9.5).slice(0, 4);
    expect(vaoLonge.length).toBeGreaterThan(1);
    for (const f of vaoLonge) expect(nadou(f)).toBeGreaterThan(8);
  });

  it('a volta comprida não cabe no alcance curto: com esconderijo ali ele não contorna a terra; sem, o alcance alarga e ele contorna', () => {
    const terra = (x: number, z: number): number => (x < 0 || (x >= 4 && x < 4.6 && z < 5 && z > -9) ? 0 : 0.4);
    const f = (pes: P[]) => { const m = comJuncos(terra, pes); return fim(escolherFuga(lido(m, 3, 0), m, { x: 3, z: 0 }, longe, 0.5, D, 3).rota); };
    expect(f([...feixe(5.2, 0), ...feixe(2, 2.2)]).x).toBeLessThan(3);
    expect(f(feixe(5.2, 0)).x).toBeGreaterThan(4.6);
  });

  it('a demora e a velocidade são as dele, e a mira do bote acerta onde ele vai estar', () => {
    const m = comJuncos(lago, feixe(12, 0));
    for (const f of fases.filter((q) => tem(q).alcance > 9.5).slice(0, 5)) {
      const { mf, b, passo } = peixe(f, m), t = tem(f), de = { x: 3, z: 0 };
      susto(mf, m);
      let espera = 0, x = b.x, z = b.z, veloz = 0;
      const mira = mf.alvoDoBote({ x: 1, z: 0 }, { x: 1, z: 0 }, 9, 0.6, { ...ctx, come: () => true })!;
      for (let k = 0; k < Math.round(0.6 / DT); k++) {
        passo();
        const d = Math.hypot(b.x - x, b.z - z);
        if (Math.hypot(b.x - de.x, b.z - de.z) < 1e-6) espera += DT;
        veloz = Math.max(veloz, d / DT);
        ({ x, z } = b);
      }
      expect(Math.abs(espera - t.reacao)).toBeLessThan(DT + 1e-6);
      expect(veloz).toBeCloseTo(PE.fuga_ms * t.velocidade, 2);
      expect(Math.hypot(mira.x - b.x, mira.z - b.z)).toBeLessThan(0.2);
    }
  });

  it('uns se assustam de mais longe que outros', () => {
    const m = comJuncos(lago, feixe(12, 0));
    for (const f of [0.03, 0.31, 0.62, 0.9]) for (const [x, foge] of [[1.06, false], [0.94, true]] as const) {
      const { b, passo } = peixe(f, m), d = PE.susto_m * tem(f).susto * x;
      passo(ela(b.x - d, b.z));
      expect(b.estado === 'fugindo', `fase ${f} a ${x}`).toBe(foge);
    }
  });

  it('o mesmo peixe, assustado de novo, vai um pouco mais ou um pouco menos longe', () => {
    const m = { ...comJuncos((x) => (x < 0 ? 0 : x < 4 ? 0.4 : 1.2), []), lago: () => true }, f = fases.find((q) => tem(q).alcance > 4 && tem(q).alcance < 5)!, { mf, b } = peixe(f, m), foi: number[] = [];
    for (let n = 1; n <= 6; n++) {
      Object.assign(b, { estado: 'livre', x: 3, z: 0, rota: null });
      susto(mf, m);
      expect(b.sustos).toBe(n);
      foi.push(Math.hypot(b.refX - 3, b.refZ));
    }
    expect(Math.max(...foi) - Math.min(...foi)).toBeGreaterThan(0.2);
    expect(Math.max(...foi) - Math.min(...foi)).toBeLessThan(4);
  });
});

describe('R25 — no mundo, em qualquer semente', () => {
  /** Quanto cada peixe nada (m), em todas as sementes. */
  const nadou: number[] = [];
  it.each([42, 7, 1234, 5, 9001])('semente %i: o peixe com junco ao alcance some dentro dele, sem sair da água', (semente) => {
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
        const f = escolherFuga(mapaDele, m, p, j, p.fase, D, D.esconde_m);
        expect(naAgua(m, p, f.rota)).toBe(true);
        n++;
        if (f.onde === 'junco') noJunco++;
        if (Math.hypot(fim(f.rota).x - j.x, fim(f.rota).z - j.z) >= 5) longe++;
        const dele = temperamentoDoPeixe(p.fase, 1, D).alcance, g = escolherFuga(mapaDele, m, p, j, p.fase, D, dele);
        expect(naAgua(m, p, g.rota)).toBe(true);
        nadou.push(g.rota.reduce((s, q, k) => s + Math.hypot(q.x - (g.rota[k - 1] ?? p).x, q.z - (g.rota[k - 1] ?? p).z), 0));
      }
    }
    expect(n).toBeGreaterThan(0);
    expect(noJunco / n).toBeGreaterThan(0.7);
    expect(longe / n).toBeGreaterThan(0.7);
  });

  it('nas sementes juntas, a maioria se esconde perto, uns no meio e poucos longe', () => {
    const parte = (a: number, b: number): number => nadou.filter((m) => m >= a && m < b).length / nadou.length;
    expect(nadou.length).toBeGreaterThan(40);
    expect(parte(0, 4)).toBeGreaterThan(0.5);
    expect(parte(4, 7)).toBeGreaterThan(0.1);
    expect(parte(7, 99)).toBeGreaterThan(0.01);
    expect(parte(7, 99)).toBeLessThan(0.2);
  });
});
