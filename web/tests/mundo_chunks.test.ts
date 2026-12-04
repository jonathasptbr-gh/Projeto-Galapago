import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../src/data/terrenos.json';
import { campoAltura, alturaEm } from '../src/sim/vegetacao';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { Mundo, SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { Adversario } from '../src/sim/adversario';
import { Corpo } from '../src/sim/corpo';
import { construirMata, construirTerreno } from '../src/world_gen';
import {
  alvosDaJanela,
  arvoresDaCena,
  campoAguaDaJanela,
  celulaAdversario,
  celulaInicial,
  copasDaVegetacao,
  executarDescarte,
  mundoDaJanela,
  objetosDaVegetacao,
  origemDoSelo,
  superficieDaJanela,
  type JanelaEmDescarte,
} from '../src/mundo_chunks';

const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const MAPA = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);
const VEGETACAO = gerarVegetacao(MAPA);
const MUNDO = mundoDaJanela(MAPA, TERRENOS, VEGETACAO);

function vento(): {
  time: { value: number };
  dir: { value: THREE.Vector2 };
  force: { value: number };
} {
  return {
    time: { value: 0 },
    dir: { value: new THREE.Vector2(1, 0.18).normalize() },
    force: { value: 0.38 },
  };
}

describe('mundo em chunks — origem, início e colisão', () => {
  it('a origem do selo contém o início do mundo e anda de 16 em 16', () => {
    const [x, z] = inicioDoMundo(SEMENTE);
    const [ox, oz] = ORIGEM;
    expect(ox % 16 === 0).toBe(true);
    expect(oz % 16 === 0).toBe(true);
    expect(x - ox).toBeGreaterThanOrEqual(0);
    expect(x - ox).toBeLessThan(MAPA.largura);
    expect(z - oz).toBeGreaterThanOrEqual(0);
    expect(z - oz).toBeLessThan(MAPA.altura);
  });

  it('o início cai em célula andável dentro da janela', () => {
    const c = celulaInicial(MAPA, MUNDO, SEMENTE);
    expect(MUNDO.dentro(c)).toBe(true);
    expect(MUNDO.andavel(c, SUPERFICIE)).toBe(true);
  });

  it('cada árvore da vegetação bloqueia a sua célula local', () => {
    const objetos = objetosDaVegetacao(MAPA.origem, VEGETACAO, MAPA.largura, MAPA.altura);
    expect(objetos.length).toBeGreaterThan(0);
    for (const o of objetos) {
      expect(o.celula[0]).toBeGreaterThanOrEqual(0);
      expect(o.celula[0]).toBeLessThan(MAPA.largura);
      expect(o.celula[1]).toBeGreaterThanOrEqual(0);
      expect(o.celula[1]).toBeLessThan(MAPA.altura);
      expect(MUNDO.andavel({ x: o.celula[0], y: o.celula[1] }, SUPERFICIE)).toBe(false);
      expect(MUNDO.bloqueio({ x: o.celula[0], y: o.celula[1] }, SUPERFICIE)).toBe('objeto');
    }
    // A margem de 2 células entra no desenho, mas não na grade de colisão.
    let fora = 0;
    for (const a of VEGETACAO.arvores) {
      const cx = Math.floor(a.x - MAPA.origem[0]);
      const cz = Math.floor(a.z - MAPA.origem[1]);
      if (cx < 0 || cz < 0 || cx >= MAPA.largura || cz >= MAPA.altura) fora++;
    }
    expect(fora).toBeGreaterThan(0);
    expect(objetos.length).toBe(VEGETACAO.arvores.length - fora);
  });

  // Vau (operador, 2026-12-04): rio e lago do mundo procedural são andáveis;
  // fora da janela continua bloqueado.
  it('a água de rio e lago é andável (vau); fora da janela não', () => {
    let agua: { x: number; y: number } | null = null;
    for (let y = 0; y < MAPA.altura && !agua; y++) {
      const x = MAPA.celulas[y].indexOf('~');
      if (x >= 0) agua = { x, y };
    }
    expect(agua).not.toBeNull();
    expect(MUNDO.andavel(agua!, SUPERFICIE)).toBe(true);
    expect(MUNDO.andavel({ x: -1, y: agua!.y }, SUPERFICIE)).toBe(false);
  });

  it('os alvos incluem as árvores e os POIs da janela', () => {
    const alvos = alvosDaJanela(MAPA.origem, VEGETACAO, MAPA.largura, MAPA.altura);
    expect(alvos.length).toBe(
      objetosDaVegetacao(MAPA.origem, VEGETACAO, MAPA.largura, MAPA.altura).length +
        VEGETACAO.pois.length
    );
    expect(alvos.some((a) => a.tipo === 'arvore')).toBe(true);
  });

  it('o adversário nasce em célula andável, longe do início', () => {
    const inicio = celulaInicial(MAPA, MUNDO, SEMENTE);
    const c = celulaAdversario(MAPA, MUNDO, inicio, VEGETACAO);
    expect(MUNDO.dentro(c)).toBe(true);
    expect(MUNDO.andavel(c, SUPERFICIE)).toBe(true);
    expect(Math.hypot(c.x - inicio.x, c.y - inicio.y)).toBeGreaterThanOrEqual(3);
  });
});

describe('mundo em chunks — superfície, água e alturas', () => {
  it('a superfície nasce no canto da janela e cabe na resolução do splat', () => {
    const s = superficieDaJanela(MAPA, VEGETACAO);
    expect(s.larguraTex).toBe(MAPA.largura * 2);
    expect(s.alturaTex).toBe(MAPA.altura * 2);
    // Centro de texel do splat (2 texels/célula): o disco de 0,3 unidade não
    // alcança o canto da célula, que fica a 0,354 do texel mais próximo.
    const x = MAPA.origem[0] + 10.25;
    const z = MAPA.origem[1] + 10.25;
    expect(s.amostrar(x, z).pegada).toBe(0);
    expect(s.pisar(x, z)).toBe(true);
    expect(s.amostrar(x, z).pegada).toBeGreaterThan(0);
    // Fora da janela continua devolvendo zeros, sem NaN.
    expect(s.amostrar(MAPA.origem[0] - 1, MAPA.origem[1] - 1)).toEqual({
      neve: 0,
      umidade: 0,
      serapilheira: 0,
      pegada: 0,
    });
  });

  it('o campo de água da janela tem o mar como célula fixa', () => {
    const agua = campoAguaDaJanela(MAPA);
    expect(agua.largura).toBe(MAPA.largura);
    expect(agua.altura).toBe(MAPA.altura);
    let mar: { x: number; y: number } | null = null;
    for (let y = 0; y < MAPA.altura && !mar; y++) {
      const x = MAPA.celulas[y].indexOf('~');
      if (x >= 0) mar = { x, y };
    }
    expect(mar).not.toBeNull();
    expect(agua.campo(mar!).agua).toBeGreaterThan(0);
    expect(agua.rios.size).toBeGreaterThan(0);
  });

  it('a grama usa o nível POR CÉLULA da janela', () => {
    const uma = campoAltura([','], undefined, {
      origem: [0, 0],
      yNivel1: 0.4,
      niveis: [[3]],
    });
    expect(alturaEm(uma, 0.5, 0.5)).toBeCloseTo(1.2, 3);

    // Água (nível 0) não puxa a altura do barranco: a célula de terra ao lado
    // mantém o nível 4 (y = 0.4 + 3 × 0.4 = 1.6).
    const borda = campoAltura(['~,'], undefined, {
      origem: [0, 0],
      yNivel1: 0.4,
      niveis: [[0, 4]],
    });
    expect(alturaEm(borda, 1.5, 0.5)).toBeCloseTo(1.6, 3);
  });

  it('as copas da vegetação viram copas de superfície e de partículas', () => {
    const copas = copasDaVegetacao(VEGETACAO);
    expect(copas.length).toBe(VEGETACAO.arvores.length);
    for (const c of copas) {
      expect(Number.isFinite(c.x)).toBe(true);
      expect(Number.isFinite(c.z)).toBe(true);
      expect(c.raio).toBeGreaterThan(0);
    }
  });
});

describe('mundo em chunks — cena sem WebGL', () => {
  it('o terreno da janela não põe saia nem fundo: nada abaixo do mar', () => {
    const t = construirTerreno(MUNDO, {
      origem: MAPA.origem,
      saia: false,
      fundo: false,
    });
    expect(t.triangulos).toBeGreaterThanOrEqual(MAPA.largura * MAPA.altura * 2);
    const pos = t.mesh.geometry.getAttribute('position');
    expect(pos.count).toBe(t.triangulos * 3);
    let menor = Infinity;
    let maior = -Infinity;
    let invalidos = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (!Number.isFinite(y)) invalidos++;
      if (y < menor) menor = y;
      if (y > maior) maior = y;
    }
    expect(invalidos).toBe(0);
    expect(menor).toBeGreaterThanOrEqual(-1e-6);
    expect(maior).toBeLessThanOrEqual(3.2 + 1e-6);
    t.mesh.geometry.dispose();
    (t.mesh.material as THREE.Material).dispose();
  });

  it('a mata da janela usa a lista da vegetação e desliga pedras/troncos fixos', () => {
    const w = vento();
    const mata = construirMata(MUNDO, w, undefined, undefined, undefined, {
      arvores: arvoresDaCena(VEGETACAO),
      origem: MAPA.origem,
      rochas: false,
      troncosCaidos: false,
    });
    expect(mata.arvores).toBe(VEGETACAO.arvores.length);
    expect(mata.copas).toBeGreaterThan(mata.arvores);
    expect(mata.rochas).toBe(0);
    expect(mata.triangulos).toBeGreaterThan(0);
    expect(mata.grupo.children.length).toBeGreaterThanOrEqual(2);
  });
});

describe('descarte da janela antiga — fatiado por etapas', () => {
  /** Janela falsa: as etapas anotam a ordem em que rodaram. */
  const janelaFalsa = (nome: string, quantas: number, feitas: string[]): JanelaEmDescarte => ({
    passos: Array.from({ length: quantas }, (_, i) => () => feitas.push(`${nome}${i}`)),
    proximo: 0,
  });

  it('com orçamento 0 solta UMA etapa por chamada, não a janela inteira', () => {
    const feitas: string[] = [];
    const fila = [janelaFalsa('a', 6, feitas)];
    // A primeira chamada já executa uma etapa (progresso garantido) e para.
    expect(executarDescarte(fila, 0)).toEqual({ janelas: 0, etapas: 1 });
    expect(feitas).toEqual(['a0']);
    // A janela continua na fila, no passo seguinte.
    expect(fila).toHaveLength(1);
    expect(fila[0].proximo).toBe(1);
    // Seis chamadas no total: a janela inteira levou mais de um quadro.
    let janelas = 0;
    let chamadas = 1;
    while (fila.length) {
      janelas += executarDescarte(fila, 0).janelas;
      chamadas++;
    }
    expect(chamadas).toBe(6);
    expect(janelas).toBe(1);
    expect(feitas).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5']);
  });

  it('a fila respeita a ordem e o cursor de cada janela', () => {
    const feitas: string[] = [];
    const fila = [janelaFalsa('a', 2, feitas), janelaFalsa('b', 2, feitas)];
    expect(executarDescarte(fila, 0)).toEqual({ janelas: 0, etapas: 1 });
    expect(executarDescarte(fila, 0)).toEqual({ janelas: 1, etapas: 1 });
    expect(fila).toHaveLength(1);
    expect(executarDescarte(fila, 0)).toEqual({ janelas: 0, etapas: 1 });
    expect(executarDescarte(fila, 0)).toEqual({ janelas: 1, etapas: 1 });
    expect(feitas).toEqual(['a0', 'a1', 'b0', 'b1']);
    expect(fila).toHaveLength(0);
  });

  it('com orçamento de sobra solta tudo na mesma passada', () => {
    const feitas: string[] = [];
    const fila = [janelaFalsa('a', 6, feitas)];
    expect(executarDescarte(fila, Number.POSITIVE_INFINITY)).toEqual({
      janelas: 1,
      etapas: 6,
    });
    expect(feitas).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5']);
    expect(fila).toHaveLength(0);
  });

  it('o orçamento para a passada no meio das etapas (relógio injetado)', () => {
    const feitas: string[] = [];
    const fila = [janelaFalsa('a', 6, feitas)];
    // Relógio que anda 1 ms a cada leitura: com 2 ms de orçamento, a passada
    // executa duas etapas e para na terceira checagem.
    let relogio = 0;
    const agora = (): number => relogio++;
    expect(executarDescarte(fila, 2, agora)).toEqual({ janelas: 0, etapas: 2 });
    expect(feitas).toEqual(['a0', 'a1']);
    expect(fila[0].proximo).toBe(2);
  });
});

describe('mundo em chunks — rebase do streaming', () => {
  it('o corpo rebaseia posição, traço, rota, marcas, tiros, impactos e depósitos', () => {
    const corpo = new Corpo();
    corpo.pos = { x: 100, y: 200 };
    corpo.traco = [{ x: 1, y: 2 }];
    corpo.rota = [{ x: 3, y: 4 }];
    corpo.marcas = [{ tipo: 'batida', ponto: { x: 5, y: 6 }, dir: { x: 1, y: 0 }, chave: 'x' }];
    corpo.efeitos = [
      {
        tipo: 'tiro',
        pos: { x: 7, y: 8 },
        dir: { x: 1, y: 0 },
        elemento: 'agua',
        raio: 1,
        andado: 0,
        alcance: 10,
        empurrao: 0,
        velocidade: 1,
      },
    ];
    corpo.depositos = [{ pos: { x: 9, y: 10 }, volume: 1, raio: 1 }];
    corpo.impactos = [{ x: 11, y: 12 }];
    corpo.rebasear(320, 64);
    expect(corpo.pos).toEqual({ x: -220, y: 136 });
    expect(corpo.traco[0]).toEqual({ x: -319, y: -62 });
    expect(corpo.rota[0]).toEqual({ x: -317, y: -60 });
    expect(corpo.marcas[0].ponto).toEqual({ x: -315, y: -58 });
    expect(corpo.efeitos[0].pos).toEqual({ x: -313, y: -56 });
    expect(corpo.depositos[0].pos).toEqual({ x: -311, y: -54 });
    expect(corpo.impactos[0]).toEqual({ x: -309, y: -52 });
    // A posição de MUNDO é a mesma antes e depois.
    expect(corpo.pos.x + 320).toBe(100);
  });

  it('ponto compartilhado entre traço e rota anda UMA vez (2026-12-03)', () => {
    // A rota sai do traço por simplificação e reaproveita os mesmos objetos:
    // antes o rebase movia esse ponto duas vezes e o caminho saltava 16 células.
    const corpo = new Corpo();
    const a = { x: 10, y: 20 };
    const b = { x: 30, y: 40 };
    corpo.traco = [a, { x: 20, y: 30 }, b];
    corpo.rota = [a, b];
    corpo.marcas = [{ tipo: 'batida', ponto: b, dir: { x: 1, y: 0 }, chave: 'x' }];
    corpo.rebasear(512, 0);
    expect(corpo.traco).toEqual([
      { x: -502, y: 20 },
      { x: -492, y: 30 },
      { x: -482, y: 40 },
    ]);
    expect(corpo.rota).toEqual([
      { x: -502, y: 20 },
      { x: -482, y: 40 },
    ]);
    expect(corpo.marcas[0].ponto).toEqual({ x: -482, y: 40 });
  });

  it('uma rota feita pelo traçado sobrevive ao rebase com a mesma forma no mundo', () => {
    const corpo = new Corpo();
    corpo.pos = { x: 100, y: 100 };
    const mundo = Mundo.criar(
      { celula_px: 32, celulas: Array.from({ length: 20 }, () => ','.repeat(40)), objetos: [] },
      TERRENOS
    );
    const pts = [
      { x: 100, y: 100 },
      { x: 300, y: 120 },
      { x: 500, y: 300 },
      { x: 700, y: 320 },
      { x: 900, y: 500 },
    ];
    corpo.tracar(pts, mundo, true, []);
    const antes = corpo.rota.map((p) => ({ x: p.x, y: p.y }));
    corpo.rebasear(512, 64);
    expect(corpo.rota.map((p) => ({ x: p.x + 512, y: p.y + 64 }))).toEqual(antes);
  });

  it('o adversário rebaseia posição, destino, perigos e projéteis', () => {
    const adv = new Adversario(7);
    adv.pos = { x: 100, y: 200 };
    adv.perigos = [
      {
        tipo: 'golpe',
        forma: 'circulo',
        pos: { x: 5, y: 6 },
        dir: { x: 1, y: 0 },
        raio: 10,
        alcance: 10,
        largura: 10,
        t: 0,
        preparo: 1,
        ativo: false,
      },
    ];
    adv.efeitos = [
      {
        tipo: 'tiro',
        pos: { x: 7, y: 8 },
        dir: { x: 1, y: 0 },
        raio: 1,
        velocidade: 1,
        alcance: 10,
        andado: 0,
      },
    ];
    adv.rebasear(320, 64);
    expect(adv.pos).toEqual({ x: -220, y: 136 });
    expect(adv.perigos[0].pos).toEqual({ x: -315, y: -58 });
    expect(adv.efeitos[0].pos).toEqual({ x: -313, y: -56 });
  });
});
