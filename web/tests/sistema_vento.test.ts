import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import ventoJson from '../../dados/vento.json';
import { ONDAS_FORTE_JOGO, SOPROS_BAIXOS_JOGO, criarUniformesPassagem } from '../src/flora_vento';
import type { VentoMicro } from '../src/sim/abalo';
import { UNIFORME_RAJADAS_ARVORE } from '../src/sim/dobra_arvore';
import { SOPRO_VIDA, SOPRO_VIDA_ARVORE, UNIFORME_BATIDA, frenteDoSopro } from '../src/sim/sopro';
import { type Vec2, v2 } from '../src/sim/vec';
import { Vento } from '../src/sim/vento';
import { CAMPO_LADO, TEXELS } from '../src/sim/vento_arvores';
import { criarVento } from '../src/sistemas/vento';
import type { FatosDoCorpo, Jogo } from '../src/sistemas/tipos';
import { CAMPO_ARVORES } from '../src/vento_arvores_view';

const PX = 32, DT = 1 / 60;

/** O vento com ela parada no meio da janela, em (200, -280) m. */
function montar(semente = 7, ativo = true) {
  const corpo = { animal: 'lobo', pos: v2(40 * PX, 40 * PX), olhar: v2(1, 0), _boteDe: v2(40 * PX, 40 * PX), _boteAte: v2(43 * PX, 40 * PX) };
  const abalos: unknown[][] = [], clima = { agora: { vento: 1 } as { vento: number } | null };
  const origem = { x: 160, y: -320 }, uniforms = criarUniformesPassagem(), wind = { time: { value: 0 }, dir: { value: new THREE.Vector2(0, 1) }, force: { value: 0 } };
  const local = (p: Vec2): Vec2 => ({ x: origem.x + p.x / PX, y: origem.y + p.y / PX });
  const vento = criarVento({
    janela: { origem, mapa: { semente } }, cena: { wind, grama: { uniforms } }, clima, criatura: { corpo }, elemento: { ativo: () => ativo },
    chao: { local, cena: (p: Vec2) => ({ x: local(p).x, z: local(p).y }) },
    fauna: { abalar: (...a: unknown[]) => void abalos.push(a) },
  } as unknown as Jogo);
  const passo = (n = 1, dt = DT): ReturnType<typeof vento.passo> => {
    let ar = vento.passo({ real: dt, dt, tempo: 0, calendario: 0, agora: 0 });
    for (let i = 1; i < n; i++) ar = vento.passo({ real: dt, dt, tempo: 0, calendario: 0, agora: 0 });
    return ar;
  };
  const fatos = (...eventos: string[]): FatosDoCorpo => ({ corpo: corpo as never, eventos, impactos: [], crateras: [] });
  return { vento, origem, corpo, abalos, clima, uniforms, wind, passo, fatos };
}
const AQUI = { x: 200, y: -280 };
const em = (v: VentoMicro, x: number, z: number) => ({ ...v(x, z) });

describe('o sopro do bote', () => {
  it('sai de todo bote, e só do bote', () => {
    const { vento, abalos, fatos } = montar();
    expect(vento.bote(fatos('pulo:on'))).toBeNull();
    expect(vento.sopro()).toBeNull();
    for (let n = 1; n <= 3; n++) {
      // O bicho só o sente no pouso: antes, ele escaparia do bote.
      expect(vento.bote(fatos('bote:on'))).not.toBeNull();
      expect(abalos).toHaveLength(n - 1);
      expect(vento.bote(fatos('bote:pouso'))).toBeNull();
      expect(abalos).toHaveLength(n);
    }
  });

  it('sem o elemento não sai: o pouso de quem derruba no bote só balança a árvore ali, e o dos outros, nada', () => {
    const { vento, corpo, abalos, fatos } = montar(7, false);
    corpo.pos = v2(41 * PX, 40 * PX);
    expect(vento.bote(fatos('bote:on'))).toBeNull();
    expect(vento.bote(fatos('bote:pouso'))).toEqual({ de: { x: 201, z: -280 }, ate: { x: 201, z: -280 } });
    corpo.animal = 'bisao';
    expect(vento.bote(fatos('bote:pouso'))).toBeNull();
    expect([vento.sopro(), abalos]).toEqual([null, []]);
  });

  it('nasce na linha do bote, em metros de mundo, e assusta os bichos de onde ela está', () => {
    const { vento, corpo, abalos, fatos } = montar();
    corpo.pos = v2(41 * PX, 40 * PX);
    expect(vento.bote(fatos('bote:on'))).toEqual({ de: { x: 200, z: -280 }, ate: { x: 203, z: -280 } });
    expect(vento.sopro()).toMatchObject({ a: { x: 200, y: -280 }, b: { x: 203, y: -280 }, idade: 0, forca: 2.2 });
    vento.bote(fatos('bote:pouso'));
    expect(abalos).toEqual([['vento', 201, -280]]);
  });

  it('empurra o fogo para longe da linha do pulo, com a onda que corre, e passa', () => {
    const { vento, passo, fatos } = montar(), antes = montar();
    vento.bote(fatos('bote:on'));
    /** O empurrão para fora, a `r` m de um lado e do outro do meio da linha. */
    const fora = (r: number): number => vento.em(201.5, -280 + r).y - antes.vento.em(201.5, -280 + r).y;
    passo(12);
    antes.passo(12);
    const r = frenteDoSopro(12 * DT);
    expect(fora(r)).toBeGreaterThan(1);
    expect(fora(-r)).toBeCloseTo(-fora(r));
    expect(fora(r + 2.5)).toBeCloseTo(0);
    passo(Math.ceil(SOPRO_VIDA / DT));
    antes.passo(Math.ceil(SOPRO_VIDA / DT));
    expect([fora(1), fora(r)]).toEqual([0, 0]);
  });

  it('fica no mesmo lugar do mundo quando a janela troca', () => {
    const { vento, origem, corpo, uniforms, passo, fatos } = montar();
    vento.bote(fatos('bote:on'));
    passo(3);
    const antes = [...uniforms.uSopro!.value.slice(0, 4)], fogo = vento.em(201.2, -280);
    origem.x += 16;
    corpo.pos.x -= 16 * PX;
    expect(vento.em(201.2, -280)).toEqual(fogo);
    passo(3);
    expect([...uniforms.uSopro!.value.slice(0, 4)]).toEqual(antes);
  });

  it('chega à grama, às plantas baixas e às árvores, e acaba', () => {
    const { vento, uniforms, passo, fatos } = montar();
    // As plantas e as árvores são as do jogo todo: que assentem do teste anterior.
    passo(60 * 10);
    const sopro = uniforms.uSopro!.value;
    /** O terceiro texel de cada célula do campo das árvores é o do sopro. */
    const nasArvores = (): number => Math.max(...CAMPO_ARVORES.dados.filter((_v, i) => i < CAMPO_LADO * CAMPO_LADO * TEXELS * 4 && Math.floor(i / 4) % TEXELS === 2).map(Math.abs));
    expect(nasArvores()).toBe(0);
    vento.bote(fatos('bote:on'));
    passo(40);
    expect([...sopro.slice(0, 4)]).toEqual([200, -280, 203, -280]);
    expect(sopro[4]).toBeCloseTo(40 * DT);
    expect(SOPROS_BAIXOS_JOGO.dados[5]).toBeCloseTo(2.2);
    passo(20);
    expect(nasArvores()).toBeGreaterThan(0.05);
    passo(Math.ceil(SOPRO_VIDA_ARVORE / DT));
    expect(vento.sopro()).toBeNull();
    expect(sopro[5]).toBe(0);
  });
});

describe('o esbarrão na árvore', () => {
  it('balança a árvore, sem sopro nem vento em volta', () => {
    const { vento, uniforms, passo } = montar(), calmo = montar();
    calmo.passo(30);
    vento.bater({ x: 200, z: -280 }, { x: 201, z: -280 });
    passo(30);
    expect([...UNIFORME_BATIDA.value.slice(0, 4)]).toEqual([201, -280, 1, 0]);
    expect(UNIFORME_BATIDA.value[4]).toBeCloseTo(0.5);
    expect(vento.sopro()).toBeNull();
    expect(uniforms.uSopro!.value[5]).toBe(0);
    expect(vento.em(201, -279)).toEqual(calmo.vento.em(201, -279));
  });
});

describe('o vento do clima no desenho', () => {
  it.each([0.5, 1, 2.2])('é o do campo, com a rajada nascendo atrás dela e escalada pelo clima (clima %d)', (vento) => {
    const { clima, uniforms, wind, passo } = montar(), gemeo = new Vento(ventoJson);
    clima.agora = { vento };
    gemeo.semente = 7;
    const bandas = new Float32Array(uniforms.uRajadas.value.length), brisas = new Float32Array(uniforms.uBrisas.value.length);
    for (let i = 0; i < 40 * 20; i++) {
      gemeo.avancar(1 / 20);
      gemeo.ambiente = vento;
      gemeo.centro = AQUI;
      passo(1, 1 / 20);
    }
    const u = gemeo.uniformizar(AQUI), escala = 1.2 * (0.7 + 0.5 * vento);
    gemeo.bandasDeRajada(bandas, bandas.length / 4, AQUI, escala);
    gemeo.brisasPerto(brisas, brisas.length / 4, AQUI);
    expect(Math.max(...bandas)).toBeGreaterThan(0.3);
    expect(uniforms.uRajadas.value).toEqual(bandas);
    expect(uniforms.uBrisas.value).toEqual(brisas);
    expect(uniforms.uVentoBase.value).toBe(u.forca);
    expect(wind.force.value).toBe(u.forca + u.frente_total * escala);
    expect(wind.time.value).toBe(u.tempo);
  });

  it('a rajada chega às árvores com a entrada mais longa que a da grama', () => {
    const { vento, uniforms, passo } = montar();
    passo(60);
    vento.testes.rajada();
    passo(75);
    const maior = (a: Float32Array): number => Math.max(...[1, 5, 9, 13].map((i) => a[i] ?? 0));
    expect(maior(UNIFORME_RAJADAS_ARVORE.value)).toBeLessThan(maior(uniforms.uRajadas.value));
  });

  it('as ondas do vento forte correm a partir de onde ela está', () => {
    const { corpo, passo } = montar();
    passo();
    const antes = [...ONDAS_FORTE_JOGO.fases];
    corpo.pos = v2(50 * PX, 44 * PX);
    passo(30);
    expect(ONDAS_FORTE_JOGO.ref).toEqual({ x: 210, y: -276 });
    expect([...ONDAS_FORTE_JOGO.fases]).not.toEqual(antes);
  });

  it('antes do primeiro clima, sopra como no dia limpo', () => {
    const { clima, uniforms, passo } = montar(), limpo = montar();
    clima.agora = null;
    passo(30);
    limpo.passo(30);
    expect(uniforms.uVentoBase.value).toBe(limpo.uniforms.uVentoBase.value);
  });

  it('o rumo vira aos poucos, e o ar do quadro ainda traz o de antes', () => {
    const { wind, passo } = montar();
    const ar = passo();
    expect([ar.dirX, ar.dirZ]).toEqual([0, 1]);
    const virou = Math.atan2(wind.dir.value.x, wind.dir.value.y);
    expect(virou).toBeGreaterThan(0);
    expect(virou).toBeLessThan(0.02);
    // Em 2,5 s anda 63 % do que falta, e continua unitário.
    const gemeo = new Vento(ventoJson), k = 1 - Math.exp(-DT / 2.5);
    gemeo.avancar(DT);
    const alvo = gemeo.uniformizar(AQUI).direcao, x = alvo.x * k, y = 1 + (alvo.y - 1) * k;
    expect(wind.dir.value.x).toBeCloseTo(x / Math.hypot(x, y), 9);
    expect(wind.dir.value.y).toBeCloseTo(y / Math.hypot(x, y), 9);
    passo(60 * 15);
    // A brisa sopra a 0,6 rad, com um vaivém de 0,25.
    expect(Math.abs(wind.dir.value.angle() - 0.6)).toBeLessThan(0.27);
  });

  it('o ar do quadro é o mesmo que a grama leu', () => {
    const { uniforms, passo, vento, fatos } = montar();
    vento.bote(fatos('bote:on'));
    const ar = passo(3);
    expect(ar.bandas).toBe(uniforms.uRajadas.value);
    expect(ar.sopro).toBe(uniforms.uSopro!.value);
    expect(ar.base).toBe(uniforms.uVentoBase.value);
  });
});

describe('quem voa', () => {
  it('na calma não é levado pela brisa; na rajada vai no rumo do vento', () => {
    const { vento, passo } = montar();
    passo(60 * 14);
    const calma = em(vento.quemVoa(), 200, -280);
    expect(Math.hypot(calma.x, calma.z)).toBeLessThan(0.3 * Math.hypot(vento.em(200, -280).x, vento.em(200, -280).y));
    vento.testes.rajada();
    passo(150);
    const l = em(vento.quemVoa(), 200, -280), e = vento.em(200, -280);
    expect(Math.hypot(l.x, l.z)).toBeGreaterThan(0.6);
    expect((l.x * e.x + l.z * e.y) / Math.hypot(l.x, l.z) / Math.hypot(e.x, e.y)).toBeGreaterThan(0.99);
  });

  it('é levado para fora pelo sopro, na frente dele, e não depois', () => {
    const { vento, passo, fatos } = montar(), calmo = montar();
    vento.bote(fatos('bote:on'));
    passo(15);
    calmo.passo(15);
    const a = em(vento.quemVoa(), 201, -278.4), b = em(calmo.vento.quemVoa(), 201, -278.4);
    expect(a.z - b.z).toBeGreaterThan(1);
    // Adiante do pouso, em (203, -280), sai na diagonal.
    const c = em(vento.quemVoa(), 204.1, -278.9), d = em(calmo.vento.quemVoa(), 204.1, -278.9);
    expect(c.x - d.x).toBeGreaterThan(0.7);
    expect(c.z - d.z).toBeCloseTo(c.x - d.x);
    passo(Math.ceil(SOPRO_VIDA_ARVORE / DT));
    calmo.passo(Math.ceil(SOPRO_VIDA_ARVORE / DT));
    expect(em(vento.quemVoa(), 201, -278.4)).toEqual(em(calmo.vento.quemVoa(), 201, -278.4));
  });
});

it('SOPRO DO PULO AGORA solta o anel do pulo para a frente do olhar, que o fogo sente, e sem assustar ninguém', () => {
  const { vento, corpo, abalos, passo } = montar(), calmo = montar();
  corpo.olhar = v2(0.6, -0.8);
  vento.testes.sopro();
  expect(vento.sopro()).toMatchObject({ a: { x: 200, y: -280 }, b: { x: 201.5, y: -282 }, forca: 2.2 });
  passo(12);
  calmo.passo(12);
  const r = frenteDoSopro(12 * DT), em = (v: typeof vento): number => v.em(200.75 + 0.8 * r, -281 + 0.6 * r).x;
  expect(em(vento) - em(calmo.vento)).toBeGreaterThan(0.8);
  expect(abalos).toEqual([]);
});
