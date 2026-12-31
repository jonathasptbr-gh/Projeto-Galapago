import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import calendario from '../../dados/calendario.json';
import climaJson from '../../dados/clima.json';
import estiloJson from '../../dados/estilo.json';
import ventoJson from '../../dados/vento.json';
import { Ceu } from '../src/ceu_view';
import { lerEstilo } from '../src/estilo';
import { arvoresDeFrutoPerto, atualizarFrutos, balancarArvores, criarCamadasFruto } from '../src/frutos_view';
import { criarNuvens } from '../src/nuvens';
import { intensidadesDe } from '../src/particulas_view';
import { Clima } from '../src/sim/clima';
import { QUEDAS } from '../src/sim/derrubar';
import { desfolhaGradual } from '../src/sim/folhagem';
import { DIAS_POR_ANO, ESPECIES_FRUTO, PASSO_FRUTO, contagemVazia, novosBuffersFruto, pontosDoFruto, preencherFrutos } from '../src/sim/frutos';
import { Tempo } from '../src/sim/tempo';
import { Vento } from '../src/sim/vento';
import { FasesDoForte, ondasDoForteEm, ondasNaAltura } from '../src/sim/vento_forte';
import type { World } from '../src/world';

/** CB4 — o céu, o vento e as folhas não saltam: nem de um quadro para o outro, nem longe da origem, nem à meia-noite. */

const DIA = 86400;
beforeEach(() => { vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) }); });

describe('a luz da cena', () => {
  it.each([42, 7, 1234])('não salta de um quadro para o outro no pôr e no nascer do sol e da lua (semente %i do clima)', (semente) => {
    const world = { sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(), sunDir: new THREE.Vector3(), waterUniforms: { uLuz: { value: new THREE.Color() } } } as unknown as World;
    const E = lerEstilo(estiloJson);
    const ceu = new Ceu(new THREE.Scene(), world, calendario as never, criarNuvens(), E.luz, E.ceu);
    // Meia lunação, um quadro de 1× a 60 fps (3,73 s de jogo) nas horas em que os luminares cruzam o horizonte.
    const clima = new Clima({ ...climaJson, semente } as never);
    const foco = new THREE.Vector3();
    let pior = 1, quando = '';
    for (let dia = 9; dia < 37; dia += 3) {
      let ant = 0;
      for (let s = 0; s < DIA; s += 3.73) {
        const tempo = new Tempo(calendario as never, { segundos: dia * DIA + s });
        const e = tempo.estado(), c = clima.atualizar(e);
        if (Math.abs(e.elevacaoSol) > 12 && Math.abs(e.elevacaoLua) > 12) { ant = 0; continue; }
        ceu.atualizar(e, { ...c, chuva: 0 }, foco, 0); // chuva 0: sem o clarão do raio
        const L = ceu.luzCena, a = 0.2126 * L.r + 0.7152 * L.g + 0.0722 * L.b;
        if (ant) { const r = Math.max(a / ant, ant / a); if (r > pior) { pior = r; quando = `dia ${dia}, ${e.hora.toFixed(2)} h`; } }
        ant = a;
      }
    }
    expect(pior, quando).toBeLessThan(1.1);
  }, 60_000);
});

describe('o vento forte', () => {
  /** Quanto a planta parada a `R` u da origem mexe por segundo na tempestade, e o pior degrau num quadro (0..1). */
  function medir(R: number, rumo: number): { ritmo: number; pior: number } {
    const v = new Vento(ventoJson as never);
    v.ambiente = 2.2;
    const o = new FasesDoForte(), alt = ondasNaAltura(0.5), dir = { x: 0, y: 0 }, dt = 1 / 60;
    const px = Math.cos(rumo) * R, pz = Math.sin(rumo) * R;
    let ant = NaN, soma = 0, pior = 0, n = 0;
    for (let k = 0; k < 90 * 60; k++) {
      v.avancar(dt);
      // O animal anda em volta da planta: a referência se move com ele.
      const fx = px + 6 * Math.sin(k * dt * 0.7), fz = pz + 6 * Math.cos(k * dt * 0.5);
      const u = v.uniformizar({ x: fx, y: fz });
      const a = k ? 1 - Math.exp(-dt / 2.5) : 1;
      dir.x += (u.direcao.x - dir.x) * a;
      dir.y += (u.direcao.y - dir.y) * a;
      const l = Math.hypot(dir.x, dir.y);
      dir.x /= l;
      dir.y /= l;
      o.passo(u.tempo, dir, fx, fz);
      const x = px - o.ref.x, z = pz - o.ref.y;
      const g = ondasDoForteEm(alt, x * dir.x + z * dir.y, -x * dir.y + z * dir.x, o.fases);
      if (k > 600) { const d = Math.abs(g - ant); soma += d; pior = Math.max(pior, d); n++; }
      ant = g;
    }
    return { ritmo: soma / (n * dt), pior };
  }

  it('ondula no mesmo ritmo perto e longe da origem, em qualquer rumo', () => {
    const perto = medir(0, 0);
    for (const R of [500, 3000, 20000]) for (const rumo of [0.6, 2.2, 4.1]) {
      const m = medir(R, rumo);
      expect(m.ritmo / perto.ritmo, `${R} u, rumo ${rumo}`).toBeGreaterThan(0.8);
      expect(m.ritmo / perto.ritmo, `${R} u, rumo ${rumo}`).toBeLessThan(1.25);
      expect(m.pior, `${R} u, rumo ${rumo}`).toBeLessThan(1.5 * perto.pior);
    }
  });
});

describe('as folhas que caem', () => {
  it('nenhuma cai de copa nua, em nenhum dia do ano, e a virada da estação não dá salto', () => {
    const c = { tipo: 'limpo', rotulo: '', nuvens: 0, precipitacao: 0, chuva: 0, neve: 0, vento: 0.6, neblina: 0, temperatura: 10 };
    let ant = -1;
    for (let d = 0; d <= DIAS_POR_ANO; d += 0.05) {
      const e = new Tempo(calendario as never, { segundos: d * DIA }).estado();
      const caiu = desfolhaGradual((d % DIAS_POR_ANO) / DIAS_POR_ANO);
      const f = intensidadesDe(c, e.posicaoEstacao, caiu).folhas;
      if (caiu > 0.99) expect(f, `dia ${d}`).toBeLessThan(0.02);
      if (ant >= 0) expect(Math.abs(f - ant), `dia ${d}`).toBeLessThan(0.06);
      ant = f;
    }
  });
});

describe('o fruto derrubado entre dois passos do calendário', () => {
  it.each([0, 1, 2, 3])('segue desenhado, caindo ou no chão (espécie %i do registro)', (k) => {
    QUEDAS.limpar(); // os casos dividem os mesmos lugares
    const saida: number[] = [];
    const ancoras = Array.from({ length: 24 }, (_, i) => [Math.cos(i) * 1.2, 3 + (i % 5) * 0.2, Math.sin(i) * 1.2]);
    pontosDoFruto({ especie: ESPECIES_FRUTO[k], ancoras, x: 0, y: 0, z: 0, giro: 0, escala: [1, 1, 1] }, () => 0, null, saida);
    const p = Float32Array.from(saida), buf = novosBuffersFruto(p.length / PASSO_FRUTO);
    let base = 0, melhor = 0;
    for (let t = 0; t < 1; t += 1 / 400) { const c = contagemVazia(); preencherFrutos(p, t, buf, c); if (c.maduro > melhor) { melhor = c.maduro; base = t; } }
    const chunk = new THREE.Group();
    const [camada] = criarCamadasFruto(p, new THREE.MeshLambertMaterial(), null);
    chunk.add(camada.malha);
    chunk.updateMatrixWorld(true);
    atualizarFrutos(base);
    const antes = camada.visiveis, agora = base + 1 / DIAS_POR_ANO / 16;
    atualizarFrutos(agora);
    expect(balancarArvores(arvoresDeFrutoPerto(0, 0, 5), agora, 'corrida')).toBeGreaterThan(0);
    expect(camada.visiveis).toBe(antes);
    camada.malha.removeFromParent();
    camada.descartar();
  });
});
