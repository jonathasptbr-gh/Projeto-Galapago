import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import acoesJson from '../../dados/acoes.json';
import gestosJson from '../../dados/gestos.json';
import necessidadesJson from '../../dados/necessidades.json';
import terrenosJson from '../../dados/terrenos.json';
import { criarSobrevivencia } from '../src/sobrevivencia';
import { segueBebendo } from '../src/sim/comer';
import { Corpo, type Defs } from '../src/sim/corpo';
import { BarraGiro } from '../src/sim/dois_dedos';
import { CHAVE_DIETA } from '../src/sim/dieta';
import { decidirDormir } from '../src/sim/frio_sono';
import { Gestos } from '../src/sim/gestos';
import { pontoVisto, resolverToque } from '../src/sim/marca';
import { Mundo, type Terrenos } from '../src/sim/mundo';
import { acaoDoCorpo, CHAVE_SOBREVIVENCIA, Necessidades } from '../src/sim/necessidades';
import { Rng } from '../src/sim/rng';
import { lerVida, serializarVida } from '../src/sim/salvar_vida';
import { tracarDoDedo } from '../src/sim/traco_dedo';
import { ControleTeclado } from '../src/sim/teclado';
import { distance, v2 } from '../src/sim/vec';

/** O toque e quem manda nela: a barra do topo, o duplo toque, o engasgo, o Shift, o toque no bicho e a obediência. */

const DT = 1 / 60;
const LIM = gestosJson.limiares;
const mundo = Mundo.criar({ celula_px: 32, celulas: Array.from({ length: 40 }, () => ','.repeat(40)) } as never, terrenosJson as unknown as Terrenos);

describe('a barra do topo com mais de um dedo', () => {
  it('o giro é o do ponto do meio, sem salto quando um dedo entra ou sai (40 sementes)', () => {
    for (let s = 1; s <= 40; s++) {
      const r = new Rng(s), b = new BarraGiro(), x = new Map<number, number>();
      for (let k = 0; k < 200; k++) {
        const id = 1 + Math.trunc(r.range(0, 3));
        if (!x.has(id)) { x.set(id, r.range(0, 400)); b.baixar(id, x.get(id)!); continue; }
        if (r.next() < 0.1) { x.delete(id); b.soltar(id); expect(b.mover(id, 10)).toBe(0); continue; }
        const d = r.range(-9, 9), n = x.size;
        x.set(id, x.get(id)! + d);
        expect(b.mover(id, x.get(id)!)).toBeCloseTo(d / n, 9);
      }
    }
  });
  it('limpar esquece os dedos', () => {
    const b = new BarraGiro();
    b.baixar(1, 10);
    b.limpar();
    expect(b.mover(1, 50)).toBe(0);
  });
});

describe('o duplo toque e o engasgo', () => {
  /** Dois toques: `d1`/`d2` a duração de cada um e `vao` o tempo entre levantar e baixar; quadros de 16 ms. */
  function dois(d1: number, vao: number, d2: number): string[] {
    const g = new Gestos(LIM as never), p = { x: 200, y: 300 }, saiu: string[] = [];
    const desce2 = d1 + vao, sobe2 = desce2 + d2;
    let fase = 0;
    g.iniciar(1, p, 0);
    for (let t = 0; t <= sobe2 + 800; t += 1) {
      if (fase === 0 && t >= d1) { saiu.push(...g.soltar(1, p, t).map((e) => e.gesto)); fase = 1; }
      if (fase === 1 && t >= desce2) { g.iniciar(2, p, t); fase = 2; }
      if (fase === 2 && t >= sobe2) { saiu.push(...g.soltar(2, p, t).map((e) => e.gesto)); fase = 3; }
      if (t % 16 === 0) saiu.push(...g.tick(t).map((e) => e.gesto));
    }
    return saiu;
  }
  it('vale a hora em que o segundo dedo desce, não quanto ele fica', () => {
    for (const d1 of [40, 90, 200]) for (const d2 of [40, 90, 150, 240]) {
      for (const vao of [60, 150, 190, 230, 270]) expect({ d1, d2, vao, g: dois(d1, vao, d2) }).toEqual({ d1, d2, vao, g: ['toque_duplo'] });
      expect(dois(d1, LIM.toque_duplo_janela_ms + 40, d2)).toEqual(['toque', 'toque']);
    }
  });
  it('o segundo dedo que segura não faz duplo, e o primeiro toque sai uma vez só', () => {
    expect(dois(80, 100, 600)).toEqual(['toque', 'segurar_inicio', 'segurar_fim']);
  });
  it('num engasgo, o quadro que chega antes da subida não vira segurar', () => {
    const p = { x: 200, y: 300 };
    for (const atraso of [380, 600, 900]) {
      const g = new Gestos(LIM as never);
      g.iniciar(1, p, 0);
      expect(g.tick(atraso, true)).toEqual([]);
      // a subida estava na fila, com a hora em que aconteceu
      expect(g.soltar(1, p, 130)).toEqual([]);
      expect(g.tick(atraso + 300).map((e) => e.gesto)).toEqual(['toque']);
      // com o dedo ainda na tela, o quadro seguinte decide
      const h = new Gestos(LIM as never);
      h.iniciar(1, p, 0);
      h.tick(atraso, true);
      expect(h.tick(atraso + 16).map((e) => e.gesto)).toEqual(['segurar_inicio']);
    }
  });
});

describe('teclado: Shift segurado', () => {
  it('corre um minuto sem parar; a sede zerada a corta, e com sede de novo a corrida volta', () => {
    const c = new Corpo(acoesJson as unknown as Defs), t = new ControleTeclado();
    c.pos = v2(640, 640);
    c.rng = new Rng(3);
    t.pressionar('KeyD');
    t.pressionar('ShiftLeft');
    const rodar = (s: number): Set<boolean> => {
      const correu = new Set<boolean>();
      for (let k = 0; k < s * 60; k++) {
        c.pos = v2(640, 640); // esteira: o mapa é pequeno
        t.aplicar(c, mundo, [], 0);
        c.passo(DT, mundo, []);
        correu.add(c.correndo());
      }
      return correu;
    };
    expect([...rodar(60)]).toEqual([true]);
    c.bloqueio.correr = true;
    expect([...rodar(1)]).toEqual([false]);
    c.bloqueio.correr = false;
    expect([...rodar(1)]).toEqual([true]);
  });
  it('sem obedecer, larga a direção e o pulo; depois, as teclas apertadas valem de novo', () => {
    const c = new Corpo(acoesJson as unknown as Defs), t = new ControleTeclado();
    c.pos = v2(640, 640);
    c._autoEspera = 1e9;
    t.pressionar('KeyD');
    t.aplicar(c, mundo, [], 0);
    c.passo(DT, mundo, []);
    expect(c.emDeslocamento()).toBe(true);
    t.ignorar(c);
    for (let k = 0; k < 180; k++) { t.ignorar(c); c.passo(DT, mundo, []); } // o embalo da parada
    const p = { ...c.pos };
    for (let k = 0; k < 30; k++) { t.ignorar(c); c.passo(DT, mundo, []); }
    expect(c.pos).toEqual(p);
    t.aplicar(c, mundo, [], 0);
    c.passo(DT, mundo, []);
    expect(c.emDeslocamento()).toBe(true);
  });
});

describe('o toque no desenho do bicho', () => {
  it('marca do pé ao meio do corpo, em qualquer inclinação e altura do chão', () => {
    for (let s = 1; s <= 200; s++) {
      const r = new Rng(s), yaw = r.range(0, 6.283), incl = (r.range(23, 60) * Math.PI) / 180;
      const olhar = { x: Math.cos(yaw) * Math.cos(incl), y: -Math.sin(incl), z: Math.sin(yaw) * Math.cos(incl) };
      const pos = v2(r.range(300, 900), r.range(300, 900)), chao = r.range(-1, 1.5), meio = chao + 0.45;
      const t = { id: 'b', tipo: 'inimigo' as const, pos, raio: 14, visto: pontoVisto(pos, meio, olhar, 32) };
      // o dedo sobre um ponto do corpo a `h` m do plano dela é lido onde o raio corta o plano
      const dedo = pontoVisto(pos, chao + r.range(0, 0.6), olhar, 32);
      expect(resolverToque(dedo, [t], '', 26)).toEqual({ acao: 'marcar', id: 'b', tipo: 'inimigo' });
      // para o lado, longe do corpo, não
      const lado = v2(dedo.x - Math.sin(yaw) * 60, dedo.y + Math.cos(yaw) * 60);
      expect(resolverToque(lado, [t], '', 26).acao).toBe('nada');
    }
  });
  it('sem inclinação ou com número inválido, vale o pé', () => {
    expect(pontoVisto(v2(5, 6), 1, { x: 1, y: 0, z: 0 }, 32)).toEqual({ x: 5, y: 6 });
    expect(pontoVisto(v2(5, 6), Number.NaN, { x: 0, y: -1, z: 0 }, 32)).toEqual({ x: 5, y: 6 });
  });
});

describe('ferida: cheio é o que cabe', () => {
  const FS = necessidadesJson.frio_sono as never;
  it('de dia, com o sono no que cabe, acorda; de noite, segue', () => {
    expect(decidirDormir({ dormindo: true, parada: true, sono: 0.999, luzSolar: 1 }, FS)).toBe(false);
    expect(decidirDormir({ dormindo: true, parada: true, sono: 0.9, luzSolar: 1 }, FS)).toBe(true);
    expect(decidirDormir({ dormindo: true, parada: true, sono: 1, luzSolar: 0 }, FS)).toBe(true);
  });
  it('para de beber quando enche', () => {
    expect(segueBebendo(0.59, 0.6)).toBe(true);
    expect(segueBebendo(0.6, 0.6)).toBe(false);
  });
});

describe('ela só segue quem manda quando pode', () => {
  let guardado: Record<string, string> = {};
  beforeAll(() => {
    vi.stubGlobal('document', { getElementById: () => null });
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => guardado[k] ?? null,
      setItem: (k: string, v: string) => { guardado[k] = v; },
      removeItem: (k: string) => { delete guardado[k]; },
    });
  });
  afterAll(() => vi.unstubAllGlobals());

  function cena(o: { luz?: number; copa?: { x: number; z: number }; beira?: boolean; nada?: boolean; comida?: { x: number; z: number }; nec?: Record<string, number | boolean>; idadeDias?: number } = {}) {
    guardado = { [CHAVE_SOBREVIVENCIA]: '1', [CHAVE_DIETA]: 'herbivora' };
    const corpo = new Corpo(acoesJson as unknown as Defs), luz = { v: o.luz ?? 1 };
    corpo.rng = new Rng(9);
    corpo.pos = v2(640, 640);
    corpo._autoEspera = 1e9;
    let mordidas = 0;
    const andar = (x: number, z: number): boolean =>
      corpo.comandar({ acao: 'mover', alvo: v2(x * 32, z * 32), pontos: [{ ...corpo.pos }, v2(x * 32, z * 32)] } as never, mundo, []).startsWith('ok');
    const vida = criarSobrevivencia({
      sPorDia: 1200,
      antesDoRecomeco: () => true,
      aoCancelarRecomeco: () => undefined,
      voltarAVidaGuardada: () => false,
      procurarComida: (alcance) => (o.comida && Math.hypot(o.comida.x - corpo.pos.x / 32, o.comida.z - corpo.pos.y / 32) <= alcance ? { especie: 'amora', ...o.comida, comer: () => undefined } : null),
      comidaMarcada: () => null,
      posicao: () => ({ x: corpo.pos.x / 32, z: corpo.pos.y / 32 }),
      procurarAbrigo: () => o.copa ?? null,
      irPara: andar,
      cancelarRota: () => { corpo.cancelarRota(); },
      emRota: () => corpo.emRota(),
      naBeira: () => !!o.beira,
      noSeco: () => true,
      aoDesligar: () => undefined,
      ambiente: () => ({ arC: 20, lugarC: 20, chuva: 0, copa: 0, aguaProf: 0, toca: false, luzSolar: luz.v, mata: 0 }),
    });
    const v = vida.exportarVida()!;
    vida.restaurarVida({ ...v, necessidades: { ...v.necessidades, ...o.nec }, ciclo: { ...v.ciclo, idadeDias: o.idadeDias ?? v.ciclo.idadeDias } });
    const quadros = (s: number, ate: () => boolean = () => false): void => {
      for (let t = 0; t < s && !ate(); t += 1 / 30) {
        corpo._autoEspera = 1e9;
        if (!vida.pausado()) corpo.passo(1 / 30, mundo, []);
        vida.quadro(1 / 30, acaoDoCorpo({ nadando: !!o.nada, correndo: corpo.correndo(), andando: corpo.emDeslocamento(), trotando: corpo.trotando() }), !corpo.emDeslocamento());
        vida.aplicarCorpo(corpo);
        mordidas = (vida.sinaisSom()?.mordidas ?? 0);
      }
    };
    return { corpo, vida, luz, quadros, andar, mordidas: () => mordidas };
  }

  it.each([1, 2, 3, 4, 5, 6])('o dedo que volta a desenhar no meio da ida à comida manda: ela segue até o fim do pedaço novo (semente %i)', (s) => {
    const r = new Rng(s), a = r.range(0, Math.PI * 2), fim = { x: 23, z: 20 };
    const comida = { x: fim.x + Math.cos(a) * 5, z: fim.z + Math.sin(a) * 5 };
    const c = cena({ comida, nec: { fome: 0.05 } });
    const pts = Array.from({ length: 31 }, (_, i) => v2(640 + i * 0.1 * 32, 640));
    let inicio = true;
    const desenhar = (seg: number, ate?: () => boolean): void => {
      for (let t = 0; t < seg && !ate?.(); t += 1 / 30) { tracarDoDedo(c.corpo, c.vida, pts, mundo, inicio, []); inicio = false; c.quadros(1 / 60); }
    };
    const falta = (p: { x: number; z: number }): number => Math.hypot(c.corpo.pos.x / 32 - p.x, c.corpo.pos.y / 32 - p.z);
    // Chega ao fim com o dedo parado e parte sozinha à comida.
    desenhar(20, () => c.corpo.tracoFeito());
    desenhar(6, () => c.corpo.emRota() && falta(fim) > 1);
    expect(c.corpo.emRota()).toBe(true);
    // O dedo segue desenhando, passa rente à comida e vai 9 m além dela.
    const de = { x: fim.x, z: fim.z }, alem = { x: fim.x + Math.cos(a) * 14, z: fim.z + Math.sin(a) * 14 };
    for (let k = 1; k <= 70; k++) pts.push(v2((de.x + (alem.x - de.x) * k / 70) * 32, (de.z + (alem.z - de.z) * k / 70) * 32));
    desenhar(25, () => falta(alem) < 1);
    expect(falta(alem)).toBeLessThan(1);
  });

  it('morta: para onde está, e nenhum comando vale nem custa', () => {
    const c = cena();
    expect(c.vida.obedece()).toBe(true);
    c.andar(30, 20);
    c.quadros(0.5);
    c.vida.ferir(2, 'predador');
    expect(c.vida.morta()).toBe(true);
    c.quadros(0.1);
    const p = { ...c.corpo.pos };
    expect(c.vida.obedece()).toBe(false);
    for (const a of [undefined, 'animal', 'tiro', 'segurar']) expect(c.vida.comando(a)).toBe(false);
    c.andar(30, 20);
    c.quadros(0.4);
    expect(c.corpo.pos).toEqual(p);
    expect(c.corpo.emRota()).toBe(false);
  });

  it('exausta, a caminho da copa: não obedece, chega, deita, e só então o relatório da noite abre', () => {
    for (const copa of [{ x: 25, z: 20 }, { x: 13, z: 24 }, { x: 20, z: 28 }]) {
      const c = cena({ copa, nec: { sono: 0.0001 } });
      c.quadros(0.5, () => c.vida.estado().abrigo !== null); // de dia: a noite que se segue é a do relatório
      c.luz.v = 0;
      c.quadros(20, () => c.vida.estado().abrigo !== null);
      expect(c.vida.estado().abrigo).not.toBeNull();
      expect(c.vida.obedece()).toBe(false);
      expect(c.vida.comando()).toBe(false);
      c.quadros(30, () => c.vida.pausado());
      expect(c.vida.pausado()).toBe(true);
      expect(distance(v2(c.corpo.pos.x / 32, c.corpo.pos.y / 32), v2(copa.x, copa.z))).toBeLessThan(1);
      expect(c.corpo.emRota()).toBe(false);
    }
  });

  it('com o relatório aberto (pausa), comando nenhum vale nem custa, e soltar o segurar ainda vale', () => {
    const c = cena({ nec: { sono: 0.2 } });
    c.quadros(0.5);
    c.vida.toqueNoAnimal();
    c.luz.v = 0;
    c.quadros(5, () => c.vida.pausado());
    expect(c.vida.pausado()).toBe(true);
    const antes = c.vida.exportarVida()!.necessidades;
    expect(c.vida.obedece()).toBe(false);
    for (const a of [undefined, 'animal', 'segurar', 'pular']) expect(c.vida.comando(a)).toBe(false);
    expect(c.vida.comando('soltar_segurar')).toBe(true);
    expect(c.vida.exportarVida()!.necessidades).toEqual(antes);
  });

  it('na beira e com fome: bebe até encher e passa a comer', () => {
    const c = cena({ beira: true, nec: { sede: 0.6, fome: 0.3 } });
    c.quadros(8);
    expect(c.mordidas()).toBeGreaterThan(0);
    expect(c.vida.estado().sede as number).toBeGreaterThan(0.95);
  });

  it('com fome e comida à vista: na beira bebe antes de ir, com pé ou nadando', () => {
    for (const [dx, dz] of [[4, 0], [0, 4], [-3, 3]]) {
      const comida = { x: 20 + dx, z: 20 + dz }, nec = { sede: 0.7, fome: 0.15 };
      for (const nada of [false, true]) {
        const c = cena({ beira: true, nada, comida, nec });
        c.quadros(60, () => c.corpo.emRota());
        expect(c.corpo.emRota()).toBe(true);
        expect(c.vida.estado().sede as number).toBeGreaterThan(0.95);
      }
    }
  });

  it('nadando parada ela bebe, não come e não se deita', () => {
    const c = cena({ beira: true, nada: true, nec: { sede: 0.6, fome: 0.3, sono: 0.3 } });
    c.vida.toqueNoAnimal();
    c.quadros(0.5);
    c.vida.toqueNoAnimal();
    expect(c.vida.dormindo()).toBe(false);
    c.quadros(10);
    expect(c.vida.dormindo()).toBe(false);
    expect(c.mordidas()).toBe(0);
    expect(c.vida.estado().sede as number).toBeGreaterThan(0.95);
  });

  it('nadando de um lado a outro ela não bebe', () => {
    const c = cena({ beira: true, nada: true, nec: { sede: 0.6, fome: 0.9 } });
    c.andar(32, 20);
    c.quadros(3, () => !c.corpo.emDeslocamento());
    expect(c.vida.estado().sede as number).toBeLessThan(0.6);
  });

  it('dormindo, o golpe e o fogo a acordam no lugar', () => {
    for (const causa of ['predador', 'fogo'] as const) {
      const c = cena({ nec: { sono: 0.3 } });
      c.vida.toqueNoAnimal();
      c.quadros(1);
      expect(c.vida.dormindo()).toBe(true);
      const p = { ...c.corpo.pos };
      c.vida.ferir(0.05, causa);
      c.quadros(1);
      expect(c.vida.dormindo()).toBe(false);
      expect(c.vida.obedece()).toBe(true);
      expect(c.corpo.emRota()).toBe(false);
      expect(distance(c.corpo.pos, p)).toBeLessThan(0.01);
    }
  });

  const D = necessidadesJson.barra;
  /** Apagada de exaustão, com este sono (fração da vida). */
  const apagada = (fracao: number, vida = 1, idadeDias = 0) => {
    const c = cena({ idadeDias, nec: { vida, fome: vida, sede: vida, sono: fracao * vida, apagada: true } });
    c.quadros(0.1);
    expect(c.vida.dormindo()).toBe(true);
    return c;
  };

  it('apagada com 5 % de sono ou mais, o golpe a acorda e nada a apaga de novo; o toque segue nos 25 %', () => {
    for (const idade of [0, 30]) for (const vida of [1, 0.6]) for (const f of [D.golpe_desmaia_abaixo + 0.002, 0.15, 0.24]) {
      const c = apagada(f, vida, idade);
      c.vida.toqueNoAnimal();
      expect(c.vida.dormindo()).toBe(true);
      c.vida.ferir(0.001, 'predador');
      for (let i = 0; i < 80; i++) {
        c.quadros(0.05);
        expect(c.vida.dormindo()).toBe(false);
        expect(c.vida.obedece()).toBe(true);
      }
    }
  });

  it('abaixo de 5 %, obedece por 3 s e desmaia no lugar; cada golpe recomeça a conta', () => {
    for (const idade of [0, 30]) for (const vida of [1, 0.6]) for (const f of [0, 0.02, D.golpe_desmaia_abaixo - 0.005]) {
      const c = apagada(f, vida, idade);
      c.vida.ferir(0.001, 'predador');
      c.quadros(D.golpe_desmaia_s - 0.5);
      expect(c.vida.obedece()).toBe(true);
      c.vida.ferir(0.001, 'predador');
      expect(c.andar(24, 20)).toBe(true);
      c.quadros(D.golpe_desmaia_s - 0.2);
      expect(c.vida.obedece()).toBe(true);
      expect(c.corpo.pos.x).toBeGreaterThan(640);
      c.quadros(0.4);
      expect(c.vida.estado().apagada).toBe(true);
      expect(c.vida.estado().abrigo).toBeNull();
      expect(c.corpo.emRota()).toBe(false);
      c.vida.ferir(0.001, 'predador');
      expect(c.vida.obedece()).toBe(true);
    }
  });

  it('a mordida que tira vida não cancela o desmaio, nem a segunda', () => {
    for (const [vida, f] of [[1, 0.045], [0.4, 0.03], [0.3, 0.02]]) {
      const c = apagada(f, vida);
      c.vida.ferir(0.1, 'predador');
      c.quadros(2);
      c.vida.ferir(0.1, 'predador');
      c.quadros(D.golpe_desmaia_s - 0.2);
      expect(c.vida.obedece()).toBe(true);
      c.quadros(0.4);
      expect(c.vida.estado().apagada).toBe(true);
    }
    const g = apagada(0.045);
    g.vida.ferir(0.05, 'fogo');
    g.quadros(D.queimadura_dura_s + D.golpe_desmaia_s + 0.3);
    expect(g.vida.estado().apagada).toBe(true);
  });

  it('deitar no meio dos 3 s não a livra do desmaio, nem sob copa cheia', () => {
    for (const f of [0.005, 0.03, 0.045]) for (const ritmoSono of [1, 2]) {
      const n = new Necessidades(necessidadesJson as never, 386);
      n.sono = f;
      n.apagada = true;
      n.acordarPorGolpe(true);
      for (let i = 0; i < 31; i++) n.passo(0.1, 'parado', { sentidaC: 20, calorC: 20, dormindo: true, ritmoSono });
      expect(n.apagada).toBe(true);
    }
  });

  it('o prazo é em segundos reais, com qualquer RELÓGIO DE TESTE', () => {
    const n = new Necessidades(necessidadesJson as never, 1200);
    n.sono = 0.02;
    n.apagada = true;
    n.acordarPorGolpe(true);
    for (let i = 0; i < 28; i++) n.passo(6, 'parado', undefined, 0.1);
    expect(n.apagada).toBe(false);
    for (let i = 0; i < 4; i++) n.passo(6, 'parado', undefined, 0.1);
    expect(n.apagada).toBe(true);
  });

  it('o sono que zera no fogo não a apaga ali: só depois das chamas', () => {
    const c = cena({ copa: { x: 30, z: 20 }, nec: { sono: 0.0001 } });
    c.vida.ferir(0.05, 'fogo');
    c.quadros(D.queimadura_dura_s);
    expect(c.vida.obedece()).toBe(true);
    c.quadros(D.golpe_desmaia_s + 0.3);
    expect(c.vida.dormindo()).toBe(true);
    expect(c.corpo.emRota()).toBe(false);
  });

  it('recarregada depois do desmaio, segue deitada onde está', () => {
    const c = cena({ copa: { x: 30, z: 20 }, nec: { sono: 0.02, apagada: true } });
    c.quadros(1.5);
    expect(c.vida.estado().apagada).toBe(true);
    expect(c.vida.estado().abrigo).toBeNull();
    expect(c.corpo.emRota()).toBe(false);
  });

  it('a caminho da copa, o golpe a acorda e ela para; o desmaio não a manda à copa', () => {
    const c = cena({ copa: { x: 30, z: 20 }, nec: { sono: 0.0001 } });
    c.quadros(1);
    expect(c.vida.estado().abrigo).not.toBeNull();
    c.vida.ferir(0.05, 'predador');
    expect(c.corpo.emRota()).toBe(false);
    c.quadros(D.golpe_desmaia_s + 0.2);
    expect(c.vida.dormindo()).toBe(true);
    expect(c.vida.estado().abrigo).toBeNull();
    expect(c.corpo.emRota()).toBe(false);
  });

  it('no fogo ela não pisca: acordada enquanto queima e mais 3 s', () => {
    for (const f of [0, 0.03]) {
      const c = apagada(f);
      for (let i = 0; i < 60; i++) {
        c.vida.ferir(0.05, 'fogo');
        c.quadros(0.1);
        expect(c.vida.dormindo()).toBe(false);
      }
      c.quadros(D.queimadura_dura_s + D.golpe_desmaia_s - 0.3);
      expect(c.vida.dormindo()).toBe(false);
      c.quadros(0.6);
      expect(c.vida.dormindo()).toBe(true);
      expect(c.vida.estado().icones).not.toContain('queimadura');
    }
  });

  it('salvar e recarregar no meio dos 3 s não muda o desmaio', () => {
    const c = apagada(0.03);
    c.vida.ferir(0.001, 'predador');
    c.quadros(1);
    const salvo = c.vida.exportarVida()!;
    const lida = lerVida(serializarVida({ versao: 1, sobrevivencia: salvo, relogioS: 0, posicao: null } as never)).vida!;
    const d = cena();
    d.vida.restaurarVida(lida.sobrevivencia);
    d.quadros(D.golpe_desmaia_s - 1.3);
    expect(d.vida.obedece()).toBe(true);
    d.quadros(0.6);
    expect(d.vida.dormindo()).toBe(true);
  });

  it('dormindo ou em pausa, o som não a ouve beber', () => {
    const c = cena({ beira: true, nec: { sede: 0.1, sono: 0.3 } });
    c.quadros(3, () => !!c.vida.sinaisSom()?.bebendo);
    expect(c.vida.sinaisSom()?.bebendo).toBe(true);
    c.vida.toqueNoAnimal();
    expect(c.vida.sinaisSom()).toMatchObject({ bebendo: false, dormindo: true });
    c.quadros(2);
    expect(c.vida.sinaisSom()).toMatchObject({ bebendo: false, dormindo: true });
  });

  it('ferida e dormindo de dia, acorda com o sono no que a vida deixa', () => {
    for (const vida of [0.5, 0.7]) {
      const c = cena({ nec: { vida, sono: vida * 0.4, fome: vida, sede: vida } });
      c.vida.toqueNoAnimal();
      expect(c.vida.dormindo()).toBe(true);
      c.quadros(600, () => !c.vida.dormindo());
      expect(c.vida.dormindo()).toBe(false);
      expect(c.vida.vida()).toBeLessThan(0.99);
    }
  });
});
