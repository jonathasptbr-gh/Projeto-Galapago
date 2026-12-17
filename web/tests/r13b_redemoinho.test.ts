import { afterEach, describe, expect, it } from 'vitest';
import {
  FOLHA_REDEMOINHO, LINHAS, LINHAS_R13B, MAX_LINHAS, MAX_PARTICULAS, PONTOS_LINHA, TIPO_FOLHA_SOPRO,
  VENTO_PULO, VentoVisivel, estiloDasLinhas, trajetoDoRedemoinho, type AmostraChao, type QuadroVentoVisivel,
} from '../src/sim/vento_visivel';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { dadosDoSopro } from '../src/sim/sopro';
import { TESTES_LIGA_DESLIGA, rotuloLigaDesliga } from '../src/testes_versao';
import dados from '../src/data/vento_visivel.json';
import dadosRaiz from '../../dados/vento_visivel.json';

const campo = (): AmostraChao => ({
  agua: false, y: 0.3, terra: 0, rocha: 0, mata: 0, campo: 1, umidade: 0, neve: 0, copa: 0,
});

/** O sopro de um pulo de (−1, 0) a (1, 0): rumo do pulo +x. */
function soproDoPulo(idade: number): Float32Array {
  const d = new Float32Array(8);
  dadosDoSopro(d, { x: -1, y: 0 }, { x: 1, y: 0 }, idade, 2.2);
  return d;
}

function quadro(sopro: Float32Array): QuadroVentoVisivel {
  return {
    dt: 1 / 60, focoX: 0, focoZ: 0, posicaoEstacao: 1, ligado: true,
    vento: { bandas: new Float32Array(RAJADAS_MAX * 4), base: 0.2, dirX: 0, dirZ: 1, sopro },
  };
}

function folhas(s: VentoVisivel): Map<number, { x: number; y: number; giro: number }> {
  const pos = new Float32Array(MAX_PARTICULAS * 3);
  const forma = new Float32Array(MAX_PARTICULAS * 2);
  s.preencherParticulas(pos, new Float32Array(MAX_PARTICULAS * 4), new Float32Array(MAX_PARTICULAS), forma);
  const m = new Map<number, { x: number; y: number; giro: number }>();
  for (let i = 0; i < MAX_PARTICULAS; i++) {
    if (s.tipoDaParticula(i) === TIPO_FOLHA_SOPRO) m.set(i, { x: pos[i * 3], y: pos[i * 3 + 1], giro: forma[i * 2] });
  }
  return m;
}

afterEach(() => { VENTO_PULO.r13b = true; });

describe('R13b — folhas do sopro em redemoinho e linhas em véu', () => {
  it('o laço: sobe, inverte o sentido no topo, o centro do rolo avança e pousa à frente', () => {
    const vida = 2, raio = 0.3, deriva = 0.9;
    // Os dados garantem o laço: o topo anda para trás (2π·raio > deriva) em toda a faixa.
    expect(2 * Math.PI * FOLHA_REDEMOINHO.raio[0] * FOLHA_REDEMOINHO.voltas).toBeGreaterThan(FOLHA_REDEMOINHO.deriva[1]);
    expect(trajetoDoRedemoinho(0, vida, raio, deriva)).toEqual({ frente: 0, altura: 0, centro: 0, fase: 0 });
    const dt = 1 / 240;
    const voo = FOLHA_REDEMOINHO.pouso * vida;
    // Nasce parada: no primeiro quadro, mal saiu do lugar.
    const q1 = trajetoDoRedemoinho(1 / 60, vida, raio, deriva);
    expect(Math.hypot(q1.frente, q1.altura)).toBeLessThan(0.01);
    let ant = trajetoDoRedemoinho(0, vida, raio, deriva);
    let topo = { t: 0, altura: 0, vx: 0 };
    let maxVx = 0, minVx = 0, centroAnt = 0;
    for (let t = dt; t <= voo; t += dt) {
      const p = trajetoDoRedemoinho(t, vida, raio, deriva);
      const vx = (p.frente - ant.frente) / dt;
      if (p.altura > topo.altura) topo = { t, altura: p.altura, vx };
      maxVx = Math.max(maxVx, vx);
      minVx = Math.min(minVx, vx);
      // O centro do rolo só avança; a fase só cresce (a folha gira no sentido do rolo).
      expect(p.centro).toBeGreaterThanOrEqual(centroAnt - 1e-12);
      expect(p.fase).toBeGreaterThanOrEqual(ant.fase - 1e-12);
      centroAnt = p.centro;
      ant = p;
    }
    // Sobe até 2 × o raio.
    expect(topo.altura).toBeCloseTo(2 * raio, 3);
    // Na subida anda para a frente; no topo, para TRÁS (torce de volta).
    expect(maxVx).toBeGreaterThan(0.2);
    expect(topo.vx).toBeLessThan(-0.2);
    expect(minVx).toBeLessThan(-0.2);
    // O topo do laço fica à frente do ponto de subida (o rolo andou).
    expect(trajetoDoRedemoinho(topo.t, vida, raio, deriva).centro).toBeGreaterThan(0.2);
    // Pousa no chão, à frente de onde subiu, e fica.
    const fim = trajetoDoRedemoinho(voo + 0.05, vida, raio, deriva);
    expect(fim.altura).toBeCloseTo(0, 9);
    expect(fim.frente).toBeCloseTo(deriva, 9);
    expect(fim.centro).toBeCloseTo(deriva, 9);
  });

  it('no jogo: a folha nasce no chão, sobe, volta no topo, gira e pousa à frente no rumo do pulo', () => {
    const s = new VentoVisivel(31);
    const nasceu = new Map<number, { x: number; y: number; giro: number }>();
    const trilha = new Map<number, { x: number; y: number; giro: number }[]>();
    let idade = 0;
    for (let q = 0; q < 200; q++) {
      idade += 1 / 60;
      // Só os primeiros 0,3 s fazem nascer; depois o sopro já passou.
      s.atualizar(quadro(soproDoPulo(q < 18 ? idade : 5)), () => campo());
      for (const [i, f] of folhas(s)) {
        if (q < 18 && !nasceu.has(i)) nasceu.set(i, f);
        if (nasceu.has(i)) {
          const l = trilha.get(i) ?? [];
          l.push(f);
          trilha.set(i, l);
        }
      }
    }
    expect(nasceu.size).toBeGreaterThan(3);
    let vistas = 0;
    for (const [i, n] of nasceu) {
      expect(n.y - 0.3).toBeLessThan(0.08);
      const l = trilha.get(i)!;
      if (l.length < 100) continue;
      vistas++;
      let topo = 0;
      for (let j = 1; j < l.length; j++) if (l[j].y > l[topo].y) topo = j;
      expect(l[topo].y - n.y).toBeGreaterThan(2 * FOLHA_REDEMOINHO.raio[0] * 0.9);
      // No topo anda para trás (−x); ao pousar está à frente de onde subiu (+x).
      expect(l[Math.min(l.length - 1, topo + 1)].x - l[Math.max(0, topo - 1)].x).toBeLessThan(0);
      const ultimo = l[l.length - 1];
      expect(ultimo.x - n.x).toBeGreaterThan(FOLHA_REDEMOINHO.deriva[0] * 0.5);
      expect(ultimo.y - 0.3).toBeLessThan(0.08);
      // Girou, no sentido do rolo (o giro só cresce).
      expect(ultimo.giro - n.giro).toBeGreaterThan(Math.PI);
    }
    expect(vistas).toBeGreaterThan(2);
  });

  it('as linhas em véu: o estilo vem dos dados, mais translúcido e mais largo de borda suave', () => {
    expect(dados).toEqual(dadosRaiz);
    expect(LINHAS_R13B.opacidade).toBe(dados.linhas_r13b.opacidade);
    expect(estiloDasLinhas()).toEqual(LINHAS_R13B);
    expect(LINHAS_R13B.opacidade).toBeLessThan(LINHAS.opacidade / 2);
    expect(LINHAS_R13B.larguraCss).toBeGreaterThan(LINHAS.larguraCss);
    expect(LINHAS_R13B.suavidade).toBeGreaterThan(0.5);
    VENTO_PULO.r13b = false;
    expect(estiloDasLinhas()).toEqual({ opacidade: LINHAS.opacidade, larguraCss: LINHAS.larguraCss, suavidade: 0 });
    VENTO_PULO.r13b = true;
    // A cabeça da linha sai com a opacidade do véu; o pool é o mesmo.
    const s = new VentoVisivel(3);
    for (let q = 0; q < 30; q++) s.atualizar(quadro(soproDoPulo(0.1 + q / 60)), () => campo());
    const alfa = new Float32Array(MAX_LINHAS * PONTOS_LINHA);
    expect(s.preencherLinhas(new Float32Array(alfa.length * 3), new Float32Array(alfa.length * 3), alfa)).toBeGreaterThan(0);
    const maior = alfa.reduce((a, b) => Math.max(a, b), 0);
    expect(maior).toBeGreaterThan(0.05);
    expect(maior).toBeLessThanOrEqual(LINHAS_R13B.opacidade + 1e-6);
  });

  it('botão VENTO DO PULO: R13b / R13 troca a folha que nasce', () => {
    const t = TESTES_LIGA_DESLIGA.find((x) => x.botao === 'testeVentoPulo')!;
    expect(t).toBeDefined();
    const alvo = { nitidez: 1, fxaaForcado: false };
    expect(rotuloLigaDesliga(t, true)).toBe('VENTO DO PULO: R13b');
    expect(rotuloLigaDesliga(t, false)).toBe('VENTO DO PULO: R13');
    t.escrever(alvo, false);
    expect(VENTO_PULO.r13b).toBe(false);
    // No R13 a folha não volta no topo (a frente só cresce).
    const s = new VentoVisivel(31);
    const xs = new Map<number, number[]>();
    for (let q = 0; q < 120; q++) {
      s.atualizar(quadro(soproDoPulo(q < 18 ? (q + 1) / 60 : 5)), () => campo());
      for (const [i, f] of folhas(s)) xs.set(i, [...(xs.get(i) ?? []), f.x]);
    }
    for (const l of xs.values()) for (let j = 1; j < l.length; j++) expect(l[j]).toBeGreaterThanOrEqual(l[j - 1] - 1e-4);
    t.escrever(alvo, true);
    expect(t.ler(alvo)).toBe(true);
  });
});
