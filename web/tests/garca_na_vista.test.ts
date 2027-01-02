import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import DADOS from '../../dados/corpos.json';
import { CameraRig, aproximacao } from '../src/controls';
import { AtorDeForma } from '../src/corpos/ator_forma';
import { GARCA } from '../src/corpos/garca';
import { criarSilhueta } from '../src/silhueta_lobo';
import { AlturaNaVista, NO_TETO, alturaNaVista, cresceNoTeto, quantoNoAlto } from '../src/sim/altura_na_vista';
import { LADO, SAIDA, VooNaCamera } from './apoio/voo_na_camera';

const VOO = DADOS.garca.medidas.voo as never as { cruza_m: [number, number]; teto_m: number };
const ALTO = { corre: true };

describe('a altura da garça se vê na tela', () => {
  for (const [nome, zoom] of [['de longe', 18.75], ['de perto', 6]] as const) for (const joystick of [true, false]) {
    it(`${nome}, no ${joystick ? 'joystick' : 'caminho'}: cresce até o teto, a vista abre, e ela sai do lugar na hora e volta com calma`, () => {
      const v = new VooNaCamera({ zoom, joystick }).rodar(1.2), chao = v.tamanho(), { rig } = v.camera, noTeto = cresceNoTeto(aproximacao(zoom), v.ator.comprimento() / (zoom * rig.aspect));
      v.rodar(3);
      const comum = v.ndc().y, vista = rig.alturaNaTela;
      const ys: number[] = [], tam: number[] = [];
      v.rodar(6, ALTO, () => { ys.push(v.ndc().y); tam.push(v.tamanho()); });
      expect(tam.at(-1)! / chao).toBeGreaterThan(noTeto * 0.97);
      expect(tam.at(-1)! / chao).toBeLessThan(noTeto * 1.05);
      for (let i = 30; i < tam.length; i++) expect(tam[i]! - tam[i - 1]!).toBeGreaterThan(-1e-3 * chao);
      expect(rig.alturaNaTela / vista).toBeCloseTo(NO_TETO.abre, 2);
      expect(rig.height).toBeCloseTo(zoom, 6);
      expect(Math.max(...ys.slice(0, 120))).toBeGreaterThan(comum + 0.12);
      // No rasante do alto, desce na tela e volta ao tamanho de verdade; na subida, cresce de novo.
      const noAlto = v.ndc().y;
      let menor = Infinity, fundo = Infinity;
      v.rasante().rodar(3, {}, () => { menor = Math.min(menor, v.tamanho()); fundo = Math.min(fundo, v.ndc().y); });
      expect(menor / chao).toBeLessThan(1.06);
      expect(fundo).toBeLessThan(noAlto - 0.12);
      expect(fundo).toBeGreaterThan(-0.9);
    });
  }
  it('no voo comum, quase nada: o planeio sobe e desce sem a mudar', () => {
    for (const zoom of [18.75, 6]) {
      const v = new VooNaCamera({ zoom }).rodar(1.2), chao = v.tamanho();
      v.rodar(3);
      const tam: number[] = [];
      v.rodar(10, {}, () => { tam.push(v.tamanho() / chao); });
      expect(Math.max(...tam) - Math.min(...tam)).toBeLessThan(0.03);
      expect(Math.max(...tam)).toBeLessThan(1.08);
    }
  });
  it('o morro e a vala que passam lá embaixo não a fazem pulsar', () => {
    const relevo = (x: number): number => 5 + 1.5 * Math.sin(x / 2.2);
    const v = new VooNaCamera({ relevo }).rodar(7, ALTO), tam: number[] = [], chaos: number[] = [];
    v.rodar(5, ALTO, () => { tam.push(v.tamanho()); chaos.push(v.vista.chao); });
    expect(Math.max(...chaos) - Math.min(...chaos)).toBeGreaterThan(2.5);
    expect(Math.max(...tam) / Math.min(...tam)).toBeLessThan(1.03);
  });
  it('em pé, a asa aberta cabe na largura da tela em toda a pinça, no teto também', () => {
    for (const zoom of [6, 7, 9, 12, 18.75]) {
      const v = new VooNaCamera({ zoom }).rodar(8, ALTO), asa = (v.tamanho() * v.ator.comprimento()) / v.camera.rig.aspect;
      expect(asa, `pinça ${zoom}`).toBeLessThan(1);
      // E cresce sempre: mesmo na pinça mais perto, mais que no chão.
      expect(v.tamanho() * zoom, `pinça ${zoom}`).toBeGreaterThan(1.1);
    }
    expect([cresceNoTeto(0, 0.1), cresceNoTeto(1, 0.1)]).toEqual([NO_TETO.longe, NO_TETO.perto]);
  });
  it('não sai da tela, o corpo aumentado incluído', () => {
    for (const tela of [{ largura: 390, altura: 844 }, { largura: 1280, altura: 720 }]) for (const zoom of [18.75, 6]) {
      const v = new VooNaCamera({ tela, zoom }).rodar(2);
      let fora = 0;
      const olha = (): void => { const p = v.ndc(), meia = v.tamanho() * DADOS.garca.medidas.toque_m; fora = Math.max(fora, Math.abs(p.y) + 2 * meia); };
      v.rodar(6, ALTO, olha).rasante().rodar(3, {}, olha);
      expect(fora).toBeLessThan(1);
    }
  });
});

describe('só na imagem', () => {
  it('a sombra usa outro material, que não cresce, e o corpo e o esqueleto ficam do tamanho de verdade', () => {
    const ator = new AtorDeForma('garca', GARCA, DADOS.garca), malhas: THREE.Mesh[] = [];
    const caixa = (): number[] => { ator.root.updateMatrixWorld(true); return malhas.flatMap((m) => [...m.matrixWorld.elements]); };
    ator.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) malhas.push(o as THREE.Mesh); });
    const antes = caixa(), longo = ator.comprimento();
    ator.crescer!(1.6);
    expect(caixa()).toEqual(antes);
    expect(ator.comprimento()).toBe(longo);
    const fonte = (m: THREE.Material): string => { const s = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '' }; m.onBeforeCompile(s as never, null as never); return s.vertexShader; };
    let projetam = 0;
    for (const m of malhas) {
      expect(fonte(m.material as THREE.Material)).toContain('uCresce');
      if (!m.castShadow) continue;
      projetam++;
      if (m.customDepthMaterial) expect(fonte(m.customDepthMaterial)).not.toContain('uCresce');
    }
    expect(projetam).toBeGreaterThan(0);
  });
  it('só cresce quem tem a medida do voo', () => {
    const { voo, ...semVoo } = DADOS.garca.medidas;
    expect(voo).toBeTruthy();
    expect(new AtorDeForma('garca', GARCA, { ...DADOS.garca, medidas: semVoo } as never).corpo.cresce).toBeNull();
  });
});

describe('a regra da altura', () => {
  it('nada no voo mais baixo, tudo no teto, sem degrau', () => {
    expect(quantoNoAlto(0, VOO)).toBe(0);
    expect(quantoNoAlto(VOO.cruza_m[0], VOO)).toBe(0);
    expect(quantoNoAlto(VOO.cruza_m[1], VOO)).toBeLessThan(0.05);
    expect(quantoNoAlto(VOO.teto_m, VOO)).toBeCloseTo(1, 9);
    for (let a = 0, antes = 0; a < 10; a += 0.05) { const q = quantoNoAlto(a, VOO); expect(q - antes).toBeGreaterThanOrEqual(0); expect(q - antes).toBeLessThan(0.02); antes = q; }
  });
  it('no alto vale a região; rente, o chão logo embaixo', () => {
    expect(alturaNaVista(14, 8, () => 5, VOO)).toBeCloseTo(9, 6);
    expect(alturaNaVista(14, 2, () => 5, VOO)).toBeCloseTo(9, 6);
    expect(alturaNaVista(6, 5, () => { throw new Error('não precisa'); }, VOO)).toBe(1);
  });
});

it('no alto, a borda vazia não aparece: o foco recua com o chão lá embaixo', () => {
  const ALTO_M = 9;
  let recuou = 0;
  for (const abre of [1, NO_TETO.abre, 1.25]) for (const [w, h] of [[390, 844], [844, 390]] as const) for (let g = 0; g < 360; g += 15) {
    const rig = new CameraRig();
    rig.setViewport(w, h, true); rig.setHeight(18.75); rig.abrir(abre); rig.yaw = (g * Math.PI) / 180;
    rig.focusOn(20, ALTO_M, 60);
    rig.manterNaJanela({ x: 0, y: 0 }, LADO, ALTO_M);
    rig.updatePosition(); rig.camera.updateMatrixWorld();
    recuou = Math.max(recuou, Math.hypot(rig.focus.x - 20, rig.focus.z - 60));
    for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]] as const) {
      const p = rig.screenToGround(cx, cy, { left: 0, top: 0, width: w, height: h } as DOMRect, 0)!;
      expect(Math.min(p.x, p.z, LADO - p.x, LADO - p.z)).toBeGreaterThan(0);
    }
  }
  expect(recuou).toBeGreaterThan(1);
});

describe('a janela do mapa anda, e ela no alto', () => {
  const TELAS = [{ largura: 390, altura: 844 }, { largura: 844, altura: 390 }, { largura: 1920, altura: 1080 }, { largura: 2560, altura: 1080 }];
  /** O canto do chão dela mais fora da janela (m): negativo, dentro. */
  const fora = (v: VooNaCamera): number => {
    const { rig } = v.camera, { origem } = v, [w, h] = [rig.aspect * 1000, 1000];
    rig.camera.updateMatrixWorld();
    return Math.max(...([[0, 0], [w, 0], [0, h], [w, h]] as const).map(([x, y]) => {
      const p = rig.screenToGround(x, y, { left: 0, top: 0, width: w, height: h } as DOMRect, v.vista.chao)!;
      return Math.max(origem.x - p.x, origem.y - p.z, p.x - origem.x - LADO, p.z - origem.y - LADO);
    }));
  };
  for (const tela of TELAS) for (const joystick of [true, false]) it(`${tela.largura} × ${tela.altura}, no ${joystick ? 'joystick' : 'caminho'}, com a câmera girando: sem borda vazia, sem a janela ir e voltar e sem tranco`, () => {
    const dir = { x: Math.SQRT1_2, y: Math.SQRT1_2 / 4 };
    /** Sobe, fica, faz o rasante e torna a subir: o pior de cada coisa no caminho. */
    const voar = (relevo?: (x: number) => number): { vazio: number; voltou: number; salto: number; longe: number } => {
      const v = new VooNaCamera({ tela, joystick, janela: true, relevo }), { rig } = v.camera, saida = { vazio: -Infinity, voltou: 0, salto: 0, longe: 0 };
      let antes = { o: v.origem.x, x: NaN, z: NaN };
      const olha = (): void => {
        const { x, z } = v.ator.root.position, agora = { o: v.origem.x, x: rig.focus.x - x, z: rig.focus.z - z };
        saida.vazio = Math.max(saida.vazio, fora(v));
        saida.voltou = Math.max(saida.voltou, antes.o - agora.o);
        if (!Number.isNaN(antes.x)) saida.salto = Math.max(saida.salto, Math.hypot(agora.x - antes.x, agora.z - antes.z));
        antes = agora;
        v.camera.olharPara(rig.yaw + 0.01);
      };
      v.rodar(2, { dir }).rodar(5, { dir, corre: true }, olha).rasante().rodar(2.5, { dir }, olha).rodar(4, { dir, corre: true }, olha);
      saida.longe = v.origem.x - (SAIDA.x - LADO / 2);
      return saida;
    };
    // Degraus de 6 m a cada 8 m: no alto, o chão logo embaixo salta e a vista, não.
    const plano = voar(), degraus = voar((x) => 5 + (x > SAIDA.x + 24 && Math.floor(x / 8) % 2 ? 6 : 0));
    expect(plano.longe).toBeGreaterThan(16);
    expect(plano.vazio).toBeLessThan(0);
    expect(plano.voltou + degraus.voltou).toBe(0);
    expect(Math.max(plano.salto, degraus.salto)).toBeLessThan(0.4);
  });
  it('a vista só abre o que cabe na janela: na tela larga demais, nada', () => {
    for (const [w, h, abre] of [[390, 844, 1.25], [4800, 1080, 1]] as const) {
      const rig = new CameraRig();
      rig.setViewport(w, h, false);
      rig.setHeight(18.75);
      rig.abrir(1.25);
      expect(rig.aberta).toBeCloseTo(abre, 6);
    }
  });
});

it('o corpo aumentado também cabe: o limite da tela aperta com ele', () => {
  const borda = (corpo: number): number => {
    const rig = new CameraRig();
    rig.setViewport(390, 844, true);
    rig.setHeight(6);
    rig.corpo = corpo;
    rig.focusOn(0, 0, 0);
    rig.manterNaVista(20, 0, 0);
    rig.updatePosition();
    rig.camera.updateMatrixWorld();
    return new THREE.Vector3(20, 0, 0).project(rig.camera).x;
  };
  expect(borda(1)).toBeGreaterThan(borda(1.6) + 0.1);
});

it('rente ao chão, o do tamanho de verdade: pousa de perto sem salto', () => {
  const v = new VooNaCamera({ zoom: 6 }).rodar(4), { uCresce } = v.ator.corpo.cresce!;
  let antes = uCresce.value, salto = 0;
  v.rodar(5, { dir: null }, () => { salto = Math.max(salto, Math.abs(uCresce.value - antes)); antes = uCresce.value; });
  expect(v.corpo.voando()).toBe(false);
  expect(uCresce.value).toBe(1);
  expect(salto).toBeLessThan(0.03);
  // O alto da encosta chega a ela antes de a região o sentir: encostando, já é a de verdade.
  const d = new VooNaCamera().rodar(8, ALTO), no = (solta: number): number => {
    d.camera.passo({ real: 1 / 60, dt: 1 / 60, tempo: 0, calendario: 0, agora: 0 }, { ...d.vista, voo: { ...d.vista.voo!, solta } });
    return d.ator.corpo.cresce!.uCresce.value;
  };
  const inteiro = no(1);
  expect(inteiro).toBeGreaterThan(1.5);
  expect(no(0.5)).toBeCloseTo(1 + (inteiro - 1) / 2, 2);
  expect(no(0)).toBe(1);
});

it('surgindo no alto, já está do tamanho e no lugar; no tempo parado, nada muda', () => {
  const a = new AlturaNaVista(), meia = { metros: 12, aproxima: 0 }, alto = { sobe: 7, noAlto: 1, solta: 1 };
  a.quadro(1 / 60, alto, meia, true);
  expect([a.noAlto, a.acima, a.sai]).toEqual([1, 7, 0]);
  a.quadro(0, { sobe: 6.5, noAlto: 0.9, solta: 1 }, meia);
  expect([a.noAlto, a.acima, a.sai]).toEqual([1, 7, 0]);
});

it('a silhueta atrás do relevo tem o tamanho em que ela aparece, e a folga também', () => {
  const ator = new AtorDeForma('garca', GARCA, DADOS.garca);
  criarSilhueta(ator.root);
  let copia: THREE.Mesh | undefined;
  ator.root.traverse((o) => { if (o.name === 'silhueta_lobo') copia = o as THREE.Mesh; });
  const s = { uniforms: {} as Record<string, unknown>, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '' };
  (copia!.material as THREE.Material).onBeforeCompile(s as never, null as never);
  expect(s.uniforms.uCresce).toBe(ator.corpo.cresce!.uCresce);
  expect(s.vertexShader).toContain('* uParaACamera * uCresce');
});
