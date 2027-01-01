import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { LUZ_DOS_ELEMENTOS } from '../src/luz_dos_elementos';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula } from '../src/sim/fogo';
import { MAX_CAIXAS } from '../src/sim/chama_volume';
import { Queimada } from '../src/sim/queimada';
import { floraDaChama, fogoFalso, palcoDaChama } from './apoio/chama_palco';

const cordao = (n = 12): ReturnType<typeof fogoFalso> => {
  const f = fogoFalso();
  for (let x = 40 - n / 2; x < 40 + n / 2; x++) f.acender(x, 40);
  return f;
};

describe('a chama e a fumaça no quadro', () => {
  it('sem fogo não desenha nada, fora o primeiro quadro, que compila atrás da tela de carga', () => {
    const p = palcoDaChama(fogoFalso());
    p.anda(0, 1);
    expect(p.pintou.vezes).toBe(1);
    expect(p.cola.visible, 'a camada também compila ali').toBe(true);
    p.anda(1);
    expect(p.pintou.vezes).toBe(1);
    expect(p.cola.visible).toBe(false);
  });
  it('acende, pinta a cada quadro e, apagado o fogo, some depois da última fumaça', () => {
    const f = cordao(), p = palcoDaChama(f);
    p.anda(2);
    expect(p.pintou.vezes).toBeGreaterThan(100);
    expect(p.cola.visible).toBe(true);
    expect(p.conta().caixas).toBeGreaterThan(12);
    expect(p.conta().nuvens).toBeGreaterThan(0);
    f.apagar();
    p.anda(8);
    expect(p.conta().nuvens, 'a do alto fica').toBeGreaterThan(0);
    p.anda(17);
    expect(p.conta().nuvens).toBe(0);
    expect(p.cola.visible).toBe(false);
    const parou = p.pintou.vezes;
    p.anda(1);
    expect(p.pintou.vezes).toBe(parou);
  });
  it('a fumaça vai antes da chama, que a põe no fundo dela; sem fogo à vista, nenhuma caixa', () => {
    const p = palcoDaChama(cordao());
    p.anda(2);
    expect(p.pintou.ordem).toEqual(['chama-fumaca', 'chama-intervalo', 'chama-marcha', 'chama-clarao']);
  });
  it('do mapa do fogo sobe só o pedaço que arde, e só quando ele anda', () => {
    const f = fogoFalso();
    f.acender(40, 40);
    const p = palcoDaChama(f);
    p.anda(1);
    const inteiro = (80 * 2) ** 2, antes = p.pintou.subiu;
    p.anda(1);
    expect((p.pintou.subiu - antes) / 20).toBeLessThan(0.02 * inteiro);
    expect(p.pintou.subiu - antes).toBeGreaterThan(0);
  });
  it('a fumaça da regra se vê no lugar dela, mesmo longe do fogo e sem ele, e tão cheia quanto ela é', () => {
    const forcas = (quanta: number): number[] => {
      const p = palcoDaChama(fogoFalso(160, 80, [1000, -500]), { foco: [1040, 0, -460] }), onde = { x: 1043, z: -466 };
      p.anda(3);
      expect(p.cola.visible).toBe(false);
      // Ela ficou no chão, sem fogo, enquanto o Artístico estava na tela.
      p.chama.tela({ modo: 'artistico', largura: 1, altura: 1, toque: true });
      p.regra.em = (x, z) => (Math.hypot(x - onde.x, z - onde.z) < 3.5 ? quanta : 0);
      p.chama.tela({ modo: 'natural', largura: 1, altura: 1, toque: true });
      const olhar = (): number[][] => {
        p.anda(3);
        const nuvens = p.lista();
        expect(nuvens.length).toBeGreaterThan(1);
        for (const [x, y, z, , , , , bolas] of nuvens) {
          expect(bolas, 'duas bolas a menos que a comum').toBe(2);
          expect(y).toBeLessThan(2);
          expect(Math.hypot(x + Math.round(p.focus.x) - onde.x, z - 460 - onde.z)).toBeLessThan(3.5 + 3);
        }
        return nuvens;
      };
      olhar();
      // A câmera anda, e a fumaça de lá também aparece.
      for (const o of [onde, p.focus, p.camera.position]) o.x += 60;
      p.camera.updateMatrixWorld();
      return olhar().map((n) => n[6]);
    };
    const cheia = Math.max(...forcas(1)), fina = Math.max(...forcas(0.25));
    // A rasteira é mais rala que a do fogo: deixa ver a brasa e as chamas.
    expect(cheia).toBeGreaterThan(0.4);
    expect(fina).toBeLessThan(0.6 * cheia);
    expect(fina, 'a que espanta já se vê').toBeGreaterThan(0.12);
  });
  it('quem chega depois de o fogo apagar e das nuvens acabarem ainda vê a fumaça que ficou', () => {
    const f = cordao(), p = palcoDaChama(f);
    p.regra.em = (x) => (x > 68 ? 1 : 0);
    p.anda(2);
    f.apagar();
    p.anda(26);
    expect(p.conta().nuvens).toBe(0);
    for (const o of [p.focus, p.camera.position]) o.x += 32;
    p.camera.updateMatrixWorld();
    p.anda(1);
    expect(p.conta().nuvens).toBeGreaterThan(10);
    expect(p.cola.visible).toBe(true);
  });
  it('a rasteira cobre por igual os quatro lados do foco', () => {
    const nuvens = [[0, 20], [0, -20], [20, 0], [-20, 0]].map(([dx, dz]) => {
      const p = palcoDaChama(fogoFalso());
      p.regra.em = (x, z) => (Math.hypot(x - 40 - dx, z - 40 - dz) < 4 ? 1 : 0);
      p.anda(2);
      return p.conta().nuvens;
    });
    expect(Math.min(...nuvens)).toBeGreaterThan(2);
  });
  it('a lista leva cada nuvem com o que é dela, do mais longe ao mais perto, e só as que aparecem', () => {
    const p = palcoDaChama(cordao());
    // De lado: a ordem depende de x e de z.
    p.camera.position.x += 11;
    p.camera.lookAt(p.focus);
    p.camera.updateMatrixWorld();
    p.regra.em = () => 1;
    p.anda(8);
    const { nuvens, nuvensNaTela } = p.conta(), lista = p.lista(), feitios = new Map<number, number>();
    expect(nuvensNaTela).toBeLessThan(0.8 * nuvens);
    expect(lista).toHaveLength(nuvensNaTela);
    const fundos = lista.map(([x, y, z]) => new THREE.Vector3(x + 40, y, z + 40).applyMatrix4(p.camera.matrixWorldInverse).z), folga = (Math.max(...fundos) - Math.min(...fundos)) / 500;
    for (let i = 1; i < fundos.length; i++) expect(fundos[i]).toBeGreaterThan(fundos[i - 1] - folga);
    for (const [, y, , , , , , bolas, , vx, vy, vz] of lista) {
      feitios.set(bolas, (feitios.get(bolas) ?? 0) + 1);
      expect(y < 2.6 && vy < 0.3, `rente ao chão: ${y}, ${vy}`).toBe(bolas === 2 || y < 2.6 && vy < 0.3);
      if (bolas !== 2) continue;
      expect(vx, 'o vento é de oeste').toBeGreaterThan(2);
      expect(Math.abs(vz)).toBeLessThan(0.3);
    }
    expect([...feitios.keys()].sort()).toEqual([2, 3, 4]);
  });
  it('do fogo saem a comum, de quatro bolas, e a alta, de três', () => {
    const p = palcoDaChama(cordao());
    p.anda(12);
    expect([...new Set(p.lista().map((n) => n[7]))].sort()).toEqual([3, 4]);
  });
  it('no Artístico não aparece, nem com o fogo aceso, e volta com o Natural', () => {
    const p = palcoDaChama(cordao());
    p.anda(1);
    p.chama.tela({ modo: 'artistico', largura: 1, altura: 1, toque: true });
    const antes = p.pintou.vezes;
    p.anda(1);
    expect(p.pintou.vezes).toBe(antes);
    expect(p.cola.visible).toBe(false);
    p.chama.tela({ modo: 'natural', largura: 1, altura: 1, toque: true });
    p.anda(0.2);
    expect(p.cola.visible).toBe(true);
  });
  it('o que apagou enquanto o Artístico estava na tela não volta com o Natural', () => {
    const f = cordao(), p = palcoDaChama(f);
    p.anda(2);
    p.chama.tela({ modo: 'artistico', largura: 1, altura: 1, toque: true });
    p.anda(1);
    f.apagar();
    p.chama.tela({ modo: 'natural', largura: 1, altura: 1, toque: true });
    const antes = p.pintou.vezes;
    p.anda(0.5);
    expect(p.pintou.vezes).toBe(antes);
    expect(p.cola.visible).toBe(false);
  });
  it('devolve ao renderizador o alvo, a limpeza e a cor que ele tinha', () => {
    const p = palcoDaChama(cordao()), antes = { ...p.estado, cor: p.estado.cor.getHex() };
    p.anda(0.5);
    expect(p.pintou.vezes).toBeGreaterThan(20);
    expect({ ...p.estado, cor: p.estado.cor.getHex() }).toEqual(antes);
  });
  it('longe da origem, a textura do calor é lida na célula que arde, e sobe a cada passo do fogo', () => {
    const f = fogoFalso(80, 80, [1000, -500]);
    f.acender(52, 30);
    const p = palcoDaChama(f, { foco: [1050.3, 0, -468.2] });
    p.anda(0.5);
    const g = p.u.uGrade.value as THREE.Vector4, t = p.u.tC.value as THREE.DataTexture, base = [1050, -468];
    const i = Math.floor(((1052.5 - base[0]) * g.x + g.z) * 80) + 80 * Math.floor(((-469.5 - base[1]) * g.y + g.w) * 80);
    expect(i).toBe(30 * 80 + 52);
    const d = t.image.data as Uint8Array;
    expect(d[i * 4]).toBeGreaterThan(60);
    expect(d[i * 4]).toBe(Math.max(...d.filter((_, k) => k % 4 === 0)));
    const v = t.version;
    p.anda(1);
    expect(t.version - v).toBeGreaterThan(15);
  });
  it('fogo fora da vista não custa caixa, e a camada só cobre o pedaço da tela onde ele está', () => {
    const f = fogoFalso();
    f.acender(4, 4);
    const longe = palcoDaChama(f, { foco: [60, 0, 60] });
    longe.anda(0.2);
    expect(longe.conta().caixas).toBe(0);
    const perto = palcoDaChama(cordao(2));
    perto.anda(0.5);
    const [x0, y0, x1, y1] = perto.conta().caixa;
    expect((x1 - x0) * (y1 - y0)).toBeLessThan(4);
    // Cabem a língua alta e o clarão em volta das duas células.
    for (const [x, y, z] of [[37.2, 0, 40.5], [42.8, 0, 40.5], [40, 3, 40.5], [40, 0, 44]]) {
      const q = new THREE.Vector3(x, y, z).project(perto.camera);
      expect(q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1, `${x},${y},${z}`).toBe(true);
    }
  });
  it('de noite a camada vai até onde a luz do fogo chega no chão; de dia, só em volta dele', () => {
    const na = (noite: number): boolean => {
      LUZ_DOS_ELEMENTOS.uElNoite.value = noite;
      const p = palcoDaChama(cordao(2), { altura: 45 });
      p.anda(0.5);
      LUZ_DOS_ELEMENTOS.uElNoite.value = 0;
      const [, y0, , y1] = p.conta().caixa, em = (z: number): number => new THREE.Vector3(40, 0, z).project(p.camera).y;
      return y0 < em(48.5) && y1 > em(32.5);
    };
    expect([na(0), na(1)]).toEqual([false, true]);
  });
  it('de noite o fogo logo fora da tela ainda clareia o chão à vista, e só a fumaça não abre a camada inteira', () => {
    LUZ_DOS_ELEMENTOS.uElNoite.value = 1;
    try {
      const f = fogoFalso();
      f.acender(49, 40);
      const p = palcoDaChama(f);
      p.anda(0.2);
      expect(p.conta().caixas, 'só a fumaça').toBe(0);
      expect(p.cola.visible).toBe(true);
      const g = cordao(2), so = palcoDaChama(g, { altura: 45 });
      so.anda(2);
      g.apagar();
      so.anda(2);
      expect(so.conta().nuvens).toBeGreaterThan(0);
      const [x0, y0, x1, y1] = so.conta().caixa;
      expect((x1 - x0) * (y1 - y0)).toBeLessThan(2);
    } finally {
      LUZ_DOS_ELEMENTOS.uElNoite.value = 0;
    }
  });
  it('a queimada que volta do save ou de longe não traz chama nem fumaça do que já apagou', () => {
    const L = 48, VERAO = { ...AMBIENTE_NEUTRO, secura: 0.9 }, campo = (x: number, z: number): Fogo => {
      const f = new Fogo(L, L, [x, z], 7, fogoJson);
      for (let i = 0; i < L * L; i++) f.definirCelula({ x: i % L, y: Math.floor(i / L) }, fichaDaCelula('campo', null, false, fogoJson));
      return f;
    };
    let f = campo(0, 0);
    const q = new Queimada(fogoJson), p = palcoDaChama(f, { foco: [24, 0, 24], altura: 40 });
    const corre = (s: number, amb = VERAO): void => { for (let t = 0; t < s; t += 0.1) { f.passo(0.1, amb); q.passo(f, amb); p.anda(0.1); } };
    const ir = (x: number): void => { const antes = f; f = campo(x, 0); f.copiarSobreposicaoDe(antes, x - antes.origem[0], 0); q.sair(antes, f); q.entrar(f, antes); p.trocar(f); };
    /** Todo o calor desenhado, de onde nasce também a fumaça, está a uma célula do que arde agora. */
    const soOndeArde = (): void => {
      const d = (p.u.tC.value as THREE.DataTexture).image.data as Uint8Array;
      for (let i = 0; i < L * L; i++) if (d[i * 4] > 0) expect([-1, 0, 1].some((b) => [-1, 0, 1].some((a) => f.calor[i + b * L + a] > 0)), `célula ${i}`).toBe(true);
    };
    f.acender({ x: 24, y: 24 }, VERAO);
    corre(60);
    expect(p.conta().caixas).toBeGreaterThan(10);
    // Longe, só a fumaça alta que estava no ar ainda dura; na volta, o fogo andou: o que ainda arde aparece, o que queimou, não.
    ir(640);
    corre(80);
    expect(p.conta().caixas, 'nenhuma chama').toBe(0);
    ir(0);
    expect(f.queimado.filter((v) => v > 0).length).toBeGreaterThan(100);
    p.anda(0.3); // A chama cresce em instantes, e não aparece pronta.
    expect(f.temQuentes).toBe(true);
    expect(p.conta().caixas).toBeGreaterThan(10);
    soOndeArde();
    // Apagado longe, pela chuva: volta só a marca. O mesmo pelo save, numa partida nova.
    ir(640);
    corre(20, { ...VERAO, chuva: 1, secura: 0.2 });
    ir(0);
    expect(f.temQuentes).toBe(false);
    const pintou = p.pintou.vezes;
    corre(1, { ...VERAO, secura: 0.2 });
    expect(p.pintou.vezes).toBe(pintou);
    const nova = campo(0, 0), lida = new Queimada(fogoJson);
    lida.ler(q.texto(f), nova);
    lida.entrar(nova, null);
    expect(nova.queimado.filter((v) => v > 0).length).toBeGreaterThan(100);
    const outra = palcoDaChama(nova, { foco: [24, 0, 24] });
    outra.anda(1);
    expect(outra.pintou.vezes, 'só o quadro que compila').toBe(1);
    expect(outra.cola.visible).toBe(false);
  });
  it('a caixa de cada fogo cabe na camada, com a língua do arbusto alto', () => {
    for (const plantas of [[], [{ x: 40.5, z: 40.5, raio: 0.9, especie: 'azevinho' }]]) {
      const f = cordao(2), i = 40 * 80 + 40;
      f.carga.arbusto[i] = f.resta.arbusto[i] = plantas.length;
      const p = palcoDaChama(f, { altura: 40, pitch: -0.6, plantas: plantas as never });
      p.anda(3);
      const [x0, y0, x1, y1] = p.conta().caixa, caixas = p.caixas();
      expect(Math.max(...caixas.map((c) => c[4])) > 2, 'o arbusto de mais de 2 m').toBe(plantas.length > 0);
      for (const [x, z, meia, de, ate] of caixas) for (const a of [-meia, meia]) for (const b of [-meia, meia]) for (const y of [de, ate]) {
        const q = new THREE.Vector3(40 + x + a, y, 40 + z + b).project(p.camera);
        expect(q.x >= x0 && q.x <= x1 && q.y >= y0 && q.y <= y1, `${q.x}, ${q.y} em ${[x0, y0, x1, y1]}`).toBe(true);
      }
    }
  });
  it('a árvore da cena arde como é desenhada: a caixa dela vai do pé ao alto da copa', async () => {
    const arvores = [{ x: 40.5, z: 40.5, especie: 'mata', altura: 1.15, raio: 1.4, largura: 1.1, giro: 0.4 }] as never, f = fogoFalso(), i = 40 * 80 + 40;
    f.acender(40, 40);
    f.carga.arvore[i] = 1; f.resta.arvore[i] = 0.7;
    const p = palcoDaChama(f, { arvores, altura: 30, pitch: -0.5, flora: floraDaChama() });
    p.anda(0.2);
    await new Promise((r) => setTimeout(r, 0));
    p.anda(4);
    const [de, ate] = p.caixas().map((c) => [c[3], c[4]]).sort((a, b) => b[1] - a[1])[0];
    expect(ate).toBeGreaterThan(4);
    expect(de).toBeLessThan(0.1);
  });
  it('a altura da chama é a da planta da cena: o capim desenhado e o arbusto', () => {
    /** O mais alto a que o fogo chega. */
    const alta = (de: Parameters<typeof palcoDaChama>[1], arma: (f: ReturnType<typeof fogoFalso>) => void = () => {}): number => {
      const f = cordao(4);
      arma(f);
      const p = palcoDaChama(f, de);
      p.anda(6);
      return Math.max(...p.caixas().map((c) => c[4]));
    };
    const baixa = alta({ capim: () => 0.25 }), media = alta({ capim: () => 0.9 }), moita = alta({ plantas: [{ x: 40.5, z: 40.5, raio: 0.6, especie: 'azevinho' } as never] }, (f) => { f.carga.arbusto.fill(1); f.resta.arbusto.fill(1); });
    expect(baixa, 'rente').toBeLessThan(0.8);
    expect(media).toBeGreaterThan(1.3);
    expect(moita).toBeGreaterThan(media);
  });
  it('a nuvem que ficou atrás do olho não abre a camada para a tela inteira', () => {
    const f = cordao(2), p = palcoDaChama(f);
    p.anda(2);
    f.apagar();
    p.anda(1.5);
    expect(p.conta().nuvens).toBeGreaterThan(0);
    p.camera.position.set(40, 3, 0);
    p.camera.lookAt(40, 0, -40);
    p.camera.updateMatrixWorld();
    p.anda(0, 1);
    expect(p.conta().nuvens).toBeGreaterThan(0);
    expect(p.cola.visible).toBe(false);
  });
  it('a camada leva a névoa da cena', () => {
    const p = palcoDaChama(cordao());
    p.anda(0.1);
    expect((p.u.uAr.value as THREE.Vector2).toArray()).toEqual([30, 90]);
    const cor = p.u.uArCor.value as THREE.Color, antes = cor.r;
    (p.palco.fog as THREE.Fog).color.set(0xffffff);
    p.anda(0.1);
    expect(cor.r).toBeGreaterThan(antes);
  });
  it('incêndio na janela inteira: cabe na lista e em nenhum quadro passa do teto', () => {
    const f = fogoFalso(), p = palcoDaChama(f, { altura: 45, pitch: -1.5 });
    for (let x = 0; x < 80; x++) for (let z = 0; z < 80; z++) f.acender(x, z);
    p.anda(1.5);
    const caixas = p.caixas(), dentro = (x: number, z: number): boolean => caixas.some(([cx, cz, meia, y0, y1]) => Math.abs(x - cx) < meia && Math.abs(z - cz) < meia && y0 < 0 && y1 > 0.4);
    expect(caixas.length).toBeLessThan(MAX_CAIXAS);
    // Nenhum canto do fogo fica sem caixa; as de fora da tela não entram.
    for (let x = -6; x <= 6; x += 0.9) for (let z = -12; z <= 12; z += 0.9) expect(dentro(x, z), `${x}, ${z}`).toBe(true);
  });
  it('a janela que troca não apaga a chama, e a cratera refaz a altura dela', () => {
    const f = cordao();
    let fundo = 0;
    const p = palcoDaChama(f, { chao: () => fundo });
    p.anda(1);
    const cheia = p.conta().caixas, pes = (): Set<number> => new Set(p.caixas().map((c) => Math.round(c[3])));
    Object.assign(f, { origem: [16, 0] });
    p.janela.mapa.origem = [16, 0];
    f.apagar();
    for (let x = 34; x < 46; x++) f.acender(x - 16, 40);
    const calor = (): number => Math.max(...(p.u.tC.value as THREE.DataTexture).image.data!.filter((_, k) => k % 4 === 0)), antes = calor();
    p.chama.mudou.janela();
    p.anda(0, 1);
    expect(p.conta().caixas).toBeGreaterThan(0.7 * cheia);
    expect(calor(), 'o calor passa inteiro, não reacende').toBeGreaterThan(0.95 * antes);
    expect(pes()).toEqual(new Set([-0]));
    fundo = -3;
    p.anda(0, 1);
    expect(pes()).toEqual(new Set([-0]));
    p.chama.mudou.relevo();
    p.anda(0, 1);
    expect(pes()).toEqual(new Set([-3]));
  });
});
