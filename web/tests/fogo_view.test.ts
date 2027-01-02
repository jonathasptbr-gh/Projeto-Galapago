import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { criarFogoView } from '../src/fogo_view';
import { UNIFORMES_QUEIMA_CHAO } from '../src/queima_chao';
import { AMBIENTE_NEUTRO, Fogo } from '../src/sim/fogo';

const SECO = { ...AMBIENTE_NEUTRO, secura: 1, crescimento: 0 };
const TIPOS = ['copa', 'tronco', 'arbusto'] as const;

/** Uma malha por tipo, com uma instância na célula que queima (4,4) e outra longe do fogo. */
function plantar(cena: THREE.Scene): THREE.InstancedMesh[] {
  return TIPOS.map((tipo) => {
    const m = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 2);
    m.name = `flora:${tipo}`;
    m.userData = { tipo };
    const giro = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
    m.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(4.3, 0.2, 4.6), giro, new THREE.Vector3(1.3, 1.3, 1.3)));
    m.setMatrixAt(1, new THREE.Matrix4().setPosition(40, 0, 40));
    m.setColorAt(0, new THREE.Color(0.3, 0.6, 0.2));
    m.setColorAt(1, new THREE.Color(0.3, 0.6, 0.2));
    cena.add(m);
    return m;
  });
}
const buffers = (ms: THREE.InstancedMesh[]): number[] =>
  ms.flatMap((m) => [...m.instanceMatrix.array, ...m.instanceColor!.array]);
/** O que a GPU tem: a cópia de cada buffer, renovada só quando a versão dele sobe. */
function criarGpu(ms: THREE.InstancedMesh[]) {
  const copias = ms.flatMap((m) => [m.instanceMatrix, m.instanceColor!]).map((attr) => ({ attr, versao: -1, dados: [] as number[] }));
  const enviar = (): void => {
    for (const c of copias) {
      if (c.versao === c.attr.version) continue;
      c.versao = c.attr.version;
      c.dados = [...c.attr.array];
    }
  };
  enviar();
  return { enviar, dados: (): number[] => copias.flatMap((c) => c.dados) };
}
const versoes = (ms: THREE.InstancedMesh[]): number[] => ms.flatMap((m) => [m.instanceMatrix.version, m.instanceColor!.version]);

function cenario() {
  const cena = new THREE.Scene();
  const malhas = plantar(cena);
  const gpu = criarGpu(malhas);
  const fogo = new Fogo(9, 9, [0, 0], 5);
  fogo.definirCelula({ x: 4, y: 4 }, { capim: 1, arbusto: 0.5, arvore: 1, umidade: 0 });
  const view = criarFogoView(cena);
  let t = 0;
  const andar = (n: number, amb = SECO, dt = 1 / 3): void => {
    for (let i = 0; i < n; i++) {
      fogo.passo(dt, amb);
      view.atualizar(fogo, (t += dt), dt, { x: 4, z: 4 }, () => 0);
      gpu.enviar();
    }
  };
  return { cena, malhas, gpu, fogo, view, andar };
}

/** A sombra de uma moita de cartões na célula que queima. */
function sombraDeMoita(): { sombra: THREE.Mesh; lida: () => number[] } {
  const sombra = new THREE.Mesh(new THREE.BufferGeometry());
  sombra.name = 'sombra-moita-beira';
  sombra.geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from([4, 0, 4, 5, 0, 4, 5, 0, 5, 4, 0, 5]), 3));
  return { sombra, lida: () => [...sombra.geometry.getAttribute('position').array] };
}

describe('as brasas no ar', () => {
  it('cada uma aparece onde está, acima do chão, nos dois MODOS, no máximo 24, e some quando cai', () => {
    const cena = new THREE.Scene(), view = criarFogoView(cena), brasas = cena.getObjectByName('fogo:brasas') as THREE.InstancedMesh, m = new THREE.Matrix4(), f = new Fogo(20, 20, [100, 200], 5), parado = (): { x: number; y: number } => ({ x: 0, y: 0 });
    f.definirCelula({ x: 5, y: 5 }, { capim: 1, arbusto: 0, arvore: 0, umidade: 0 });
    f.acender({ x: 5, y: 5 }, SECO);
    const ver = (): THREE.Vector3[] => {
      view.atualizar(f, 0, 1 / 60, { x: 105, z: 205 }, () => 3);
      expect(brasas.visible).toBe(brasas.count > 0);
      return Array.from({ length: brasas.count }, (_, i) => (brasas.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m)));
    };
    expect(ver(), 'a chama é de outro desenho').toHaveLength(0);
    f.brasas.soltar(109, 208, 0.5);
    f.brasas.passo(0.4, parado);
    for (const modo of [true, false]) {
      view.facetada(modo);
      const p = ver();
      expect(p.map((b) => [b.x, b.z])).toEqual([[109, 208]]);
      expect(p[0].y).toBeGreaterThan(3.5);
      expect(brasas.boundingSphere!.containsPoint(p[0])).toBe(true);
      expect(brasas.boundingSphere!.containsPoint(new THREE.Vector3(160, 3, 260))).toBe(false);
    }
    for (let k = 0; k < 60; k++) f.brasas.soltar(105, 205, 0.5);
    f.brasas.passo(0.1, parado);
    expect(ver().length).toBeLessThanOrEqual(24);
    f.brasas.passo(60, parado);
    expect(ver()).toHaveLength(0);
  });
});

describe('chão queimado na GPU', () => {
  it('a textura da marca segue as células a cada refresco da rebrota, com menos subidas que refrescos, e se apaga com o fogo', () => {
    const { fogo, andar } = cenario();
    fogo.definirCelula({ x: 5, y: 4 }, { capim: 1, arbusto: 0, arvore: 0, umidade: 0 });
    const { tQueimaChao, uQueimaChaoCaixa } = UNIFORMES_QUEIMA_CHAO;
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(1);
    const v0 = tQueimaChao.value.version;
    let marcadas = 0;
    for (let i = 0; i < 1200; i++) {
      andar(1, { ...SECO, crescimento: 1, dias: i < 600 ? 0 : 0.15 });
      const marca = fogo.queimado.findIndex((m) => m > 0) >= 0;
      expect(uQueimaChaoCaixa.value.z > 0).toBe(marca);
      if (!marca) continue;
      const dados = tQueimaChao.value.image.data as Uint8Array;
      // (a marca quase no fim já não chega a um degrau do byte)
      fogo.queimado.forEach((m, c) => { if (m === 0 || m > 0.01) expect(dados[c * 4 + 3] > 0, `célula ${c}`).toBe(m > 0); });
      marcadas++;
    }
    expect(marcadas).toBeGreaterThan(300);
    expect(fogo.nAtivos).toBe(0);
    expect(tQueimaChao.value.version - v0).toBeGreaterThan(20);
    expect(tQueimaChao.value.version - v0).toBeLessThan(marcadas);
  });
});

describe('flora cortada', () => {
  const cortado = { versao: 1, derrubadas: new Set<string>(), entalhadas: new Set<string>(), mato: new Set<string>() };
  it('do tronco entalhado aparece só o do corte, com a copa; o fogo escurece um como os outros, e cortado por inteiro somem os dois', () => {
    const cena = new THREE.Scene(), [copa, tronco] = plantar(cena), entalhado = tronco.clone(), fogo = new Fogo(9, 9, [0, 0], 5);
    entalhado.userData = { ...tronco.userData, entalhada: true };
    cena.add(entalhado);
    const corte = { ...cortado, derrubadas: new Set<string>(), entalhadas: new Set(['4,4']) }, view = criarFogoView(cena, () => corte), quadro = (t: number): void => view.atualizar(fogo, t, 1, { x: 4, z: 4 }, () => 0);
    const escala = (m: THREE.InstancedMesh): number => new THREE.Vector3().setFromMatrixColumn(new THREE.Matrix4().fromArray(m.instanceMatrix.array), 0).length();
    quadro(0);
    expect([copa, tronco, entalhado].map((m) => escala(m) > 0)).toEqual([true, false, true]);
    corte.derrubadas.add('4,4');
    corte.versao++;
    quadro(1);
    expect([copa, tronco, entalhado].map(escala)).toEqual([0, 0, 0]);
  });
  it.each([['Artístico', true], ['Natural', false]] as const)('no %s, a derrubada some inteira e o mato cortado também, no quadro em que o corte muda, sem fogo; o resto fica, e o fogo não os traz de volta', (_modo, facetada) => {
    const cena = new THREE.Scene(), malhas = plantar(cena), antes = malhas.map((m) => [...m.instanceMatrix.array]), fogo = new Fogo(9, 9, [0, 0], 5);
    fogo.definirCelula({ x: 4, y: 4 }, { capim: 1, arbusto: 0.5, arvore: 0, umidade: 0 });
    const corte = { ...cortado, derrubadas: new Set<string>(), mato: new Set<string>() }, view = criarFogoView(cena, () => corte);
    view.facetada(facetada);
    const quadro = (t: number, dt = 1 / 60): void => view.atualizar(fogo, t, dt, { x: 4, z: 4 }, () => 0);
    const escala = (k: number): number => new THREE.Vector3().setFromMatrixColumn(new THREE.Matrix4().fromArray(malhas[k].instanceMatrix.array), 0).length();
    for (let i = 0; i < 40; i++) quadro(i / 60);
    expect(malhas.map((m) => [...m.instanceMatrix.array])).toEqual(antes);
    corte.derrubadas.add('4,4');
    corte.versao++;
    quadro(1);
    expect(TIPOS.map((_, k) => escala(k) > 0)).toEqual([false, false, true]);
    corte.mato.add('4,4');
    corte.versao++;
    quadro(1.1);
    expect(TIPOS.map((_, k) => escala(k))).toEqual([0, 0, 0]);
    malhas.forEach((m, k) => expect([...m.instanceMatrix.array].slice(16)).toEqual(antes[k].slice(16)));
    // Parado, ninguém procura na cena o que esconder.
    quadro(1.5);
    const procura = vi.spyOn(cena, 'traverse');
    for (let i = 0; i < 300; i++) quadro(2 + i / 30, 1 / 30);
    expect(procura).not.toHaveBeenCalled();
    // Parado, nada volta a subir; a malha que entra depois já nasce sem elas.
    const v = versoes(malhas);
    for (let i = 0; i < 60; i++) quadro(2 + i / 60);
    expect(versoes(malhas)).toEqual(v);
    const novas = plantar(cena);
    view.floraMudou();
    quadro(4);
    expect(new THREE.Vector3().setFromMatrixColumn(new THREE.Matrix4().fromArray(novas[0].instanceMatrix.array), 0).length()).toBe(0);
    fogo.acender({ x: 4, y: 4 }, SECO);
    for (let i = 0; i < 200; i++) { fogo.passo(1 / 3, { ...SECO, crescimento: 1, dias: 1 }); quadro(5 + i, 1 / 3); expect(TIPOS.map((_, k) => escala(k))).toEqual([0, 0, 0]); }
  });
});

describe('o tronco levado', () => {
  it.each([['Artístico', true], ['Natural', false]] as const)('no %s, o do mapa some da célula de onde saiu e volta inteiro quando ele volta, sem fogo nem malha nova', (_modo, facetada) => {
    const cena = new THREE.Scene(), malhas = plantar(cena), fogo = new Fogo(9, 9, [0, 0], 5), levados = { versao: 0, celulas: new Map<string, boolean>(), copas: new Set<string>() };
    for (const m of malhas) m.userData.tipo = 'tronco_caido';
    const view = criarFogoView(cena, undefined, () => levados), antes = malhas.map((m) => [...m.instanceMatrix.array]);
    view.facetada(facetada);
    let t = 0;
    const quadros = (n: number): void => { for (let i = 0; i < n; i++) view.atualizar(fogo, (t += 1 / 60), 1 / 60, { x: 4, z: 4 }, () => 0); };
    quadros(30);
    for (const deVez of [false, true]) {
      levados.celulas.set('4,4', deVez);
      levados.versao++;
      quadros(1);
      for (const [k, m] of malhas.entries()) {
        expect(Math.hypot(...[...m.instanceMatrix.array].slice(0, 3))).toBe(0);
        expect([...m.instanceMatrix.array].slice(16)).toEqual(antes[k].slice(16));
      }
      quadros(30);
      levados.celulas.clear();
      levados.versao++;
      quadros(1);
      expect(malhas.map((m) => [...m.instanceMatrix.array])).toEqual(antes);
      const v = versoes(malhas);
      quadros(60);
      expect(versoes(malhas)).toEqual(v);
    }
  });
});

describe('flora queimada na GPU (sobe só o que mudou)', () => {
  it('célula parada não sobe de novo; a rebrota lenta sobe de tempo em tempo e devolve a original exata', () => {
    const { malhas, gpu, fogo, andar } = cenario();
    const originais = buffers(malhas);
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(600);
    expect(fogo.queimando()).toBe(0);
    expect(buffers(malhas)).not.toEqual(originais);
    // Tudo o que a queima escreveu chegou à GPU, o escuro do tronco também.
    expect(gpu.dados()).toEqual(buffers(malhas));
    // O tronco só muda de cor: a matriz dele não sobe.
    const tronco = malhas[TIPOS.indexOf('tronco')];
    expect([...tronco.instanceMatrix.array]).toEqual(originais.slice(38, 70));

    // Carbonizada, sem rebrota: o cache da sombra (que lê as versões) segue valendo.
    const paradas = versoes(malhas);
    andar(300);
    expect(versoes(malhas)).toEqual(paradas);

    // Rebrota no ritmo do jogo: bem menos subidas que refrescos (3 por segundo).
    const quadros = 3000;
    andar(quadros, { ...SECO, crescimento: 1, dias: 1 / 3 / 386 });
    const subidas = versoes(malhas).map((v, i) => v - paradas[i]);
    expect(Math.max(...subidas)).toBeGreaterThan(0);
    expect(Math.max(...subidas)).toBeLessThan(quadros / 4);

    andar(900, { ...SECO, crescimento: 1, dias: 0.1 });
    expect(fogo.nAtivos).toBe(0);
    expect(buffers(malhas)).toEqual(originais);
    expect(gpu.dados()).toEqual(originais);
  });

  it('a árvore fora de cena na rebrota volta inteira, não queimada', () => {
    const { cena, malhas, fogo, view, andar } = cenario();
    const originais = buffers(malhas);
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(600);
    expect(buffers(malhas)).not.toEqual(originais);
    for (const m of malhas) m.removeFromParent();
    andar(3900, { ...SECO, crescimento: 1, dias: 0.1 });
    expect(fogo.nAtivos).toBe(0);
    for (const m of malhas) cena.add(m);
    view.floraMudou();
    andar(1, SECO, 1 / 60);
    expect(buffers(malhas)).toEqual(originais);
  });

  it('malha remontada com o fogo parado recebe o estado da célula', () => {
    const { cena, malhas, fogo, andar } = cenario();
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(600);
    const queimada = buffers(malhas);
    for (const m of malhas) m.removeFromParent();
    const novas = plantar(cena);
    expect(buffers(novas)).not.toEqual(queimada);
    andar(2);
    expect(buffers(novas)).toEqual(queimada);
  });

  it('a cena só é percorrida enquanto há marca: nunca sem fogo, uma vez por chunk que entra depois da rebrota, e de novo no fogo seguinte', () => {
    const { cena, malhas, fogo, view, andar } = cenario();
    const passadas = vi.spyOn(cena, 'traverse'), contar = (f: () => void): number => { const n = passadas.mock.calls.length; f(); return passadas.mock.calls.length - n; };
    const crescendo = { ...SECO, crescimento: 1, dias: 0.1 };
    expect(contar(() => { andar(9); view.floraMudou(); andar(9); })).toBe(0);
    fogo.acender({ x: 4, y: 4 }, SECO);
    expect(contar(() => andar(600))).toBe(600);
    // Carbonizada e fria, a marca segue lá.
    expect(contar(() => andar(30))).toBe(30);
    while (fogo.nAtivos) andar(1, crescendo);
    andar(3, crescendo);
    expect(contar(() => andar(60))).toBe(0);
    // O chunk que entra é olhado uma vez, e o que nunca queimou nem ganha índice.
    cena.add(sombraDeMoita().sombra);
    const nova = plantar(cena), indexou = nova.map((m) => vi.spyOn(m, 'getMatrixAt'));
    expect(contar(() => { view.floraMudou(); andar(60); })).toBe(1);
    for (const f of indexou) expect(f).not.toHaveBeenCalled();
    fogo.definirCelula({ x: 4, y: 4 }, { capim: 1, arbusto: 0.5, arvore: 1, umidade: 0 });
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(600);
    expect(buffers(nova)).toEqual(buffers(malhas));
    expect(contar(() => andar(30))).toBe(30);
  });

  it('a sombra da moita recolhida fora de cena volta com o chunk, numa passada só', () => {
    const { cena, fogo, view, andar } = cenario();
    const { sombra, lida } = sombraDeMoita(), inteira = lida();
    cena.add(sombra);
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(600);
    expect(lida()).not.toEqual(inteira);
    sombra.removeFromParent();
    while (fogo.nAtivos) andar(1, { ...SECO, crescimento: 1, dias: 0.1 });
    andar(3);
    cena.add(sombra);
    const passadas = vi.spyOn(cena, 'traverse');
    view.floraMudou();
    andar(1, SECO, 1 / 60);
    expect(lida()).toEqual(inteira);
    andar(30);
    expect(passadas).toHaveBeenCalledTimes(1);
  });
});

describe('a folha que arde', () => {
  /** A escala da copa e do arbusto da célula e o vermelho da cor deles, sobre os originais, a cada refresco. */
  const correr = (natural: boolean, prepara: (f: Fogo) => void, passos: (c: ReturnType<typeof cenario>, le: () => void) => void): number[][] => {
    const c = cenario(), lidos: number[][] = [], m = new THREE.Matrix4(), cor = new THREE.Color();
    c.view.facetada(!natural);
    prepara(c.fogo);
    passos(c, () => lidos.push([c.malhas[0], c.malhas[2]].flatMap((i) => { i.getMatrixAt(0, m); i.getColorAt(0, cor); return [m.getMaxScaleOnAxis() / 1.3, cor.r / 0.3, cor.g / 0.6]; })));
    return lidos;
  };
  const resta = (f: Fogo): [number, number] => { const i = f.indice({ x: 4, y: 4 }); return [f.resta.arvore[i], f.resta.arbusto[i] / 0.5]; };

  it('no Artístico segue como era: encolhe com o que resta e só escurece', () => {
    const vistos: [number, number][] = [];
    const lidos = correr(false, (f) => void f.acender({ x: 4, y: 4 }, SECO), (c, le) => { for (let k = 0; k < 20; k++) { c.andar(3); le(); vistos.push(resta(c.fogo)); } });
    lidos.forEach(([s, r, g], k) => { expect(s).toBeCloseTo(vistos[k][0], 1); expect(r).toBeCloseTo(0.35 + 0.4 * s, 1); expect(g).toBeCloseTo(r, 3); });
  });

  it('no Natural amarela inteira antes de sumir', () => {
    const lidos = correr(true, (f) => void f.acender({ x: 4, y: 4 }, SECO), (c, le) => { for (let k = 0; k < 150; k++) { c.andar(3); le(); } });
    expect(lidos.some(([s, r, g]) => s > 0.99 && r > 2 && g < r / 2)).toBe(true);
    expect(lidos.at(-1)![0]).toBeLessThan(0.05);
  });

  it('apagada no meio, a folha volta ao verde cedo e por inteiro, e a cor sobe aos buffers poucas vezes', () => {
    for (const quando of [6, 30, 60]) {
      const c = cenario(), cor = new THREE.Color(), i = c.fogo.indice({ x: 4, y: 4 });
      c.view.facetada(false);
      c.fogo.acender({ x: 4, y: 4 }, SECO);
      c.andar(quando);
      c.andar(60, { ...SECO, chuva: 1 });
      expect(c.fogo.calor[i]).toBe(0);
      const antes = versoes(c.malhas)[4];
      while (c.fogo.resta.arbusto[i] < 0.5 - 1e-6) c.andar(1, { ...SECO, crescimento: 1, dias: 0.001 });
      c.andar(3);
      c.malhas[2].getColorAt(0, cor);
      expect([cor.r, cor.g, cor.b].map((v) => Number(v.toFixed(4))), `apagada em ${quando}`).toEqual([0.3, 0.6, 0.2]);
      expect(versoes(c.malhas)[5] - antes).toBeLessThan(150);
    }
  });

  it('o que some sem arder encolhe na hora', () => {
    const c = cenario(), i = c.fogo.indice({ x: 4, y: 4 }), m = new THREE.Matrix4();
    c.view.facetada(false);
    c.fogo.restaurar(i, 1, 0.43, 0.11);
    c.andar(3);
    c.fogo.restaurar(i, 0, 0, 0);
    c.andar(3);
    for (const k of [0, 2]) { c.malhas[k].getMatrixAt(0, m); expect(m.getMaxScaleOnAxis()).toBeLessThan(0.02); }
  });

  it('pegar fogo na rebrota e apagar no meio não mudam o tamanho de uma vez', () => {
    for (const quanto of [0.25, 0.5, 0.8]) {
      const lidos = correr(true, (f) => f.restaurar(f.indice({ x: 4, y: 4 }), 1, quanto, quanto), (c, le) => {
        c.andar(3); le();
        c.fogo.acender({ x: 4, y: 4 }, SECO);
        for (let k = 0; k < 60; k++) { c.andar(1); le(); }
        // A tempestade apaga.
        for (let k = 0; k < 60; k++) { c.andar(1, { ...SECO, chuva: 1 }); le(); }
        expect(c.fogo.calor[c.fogo.indice({ x: 4, y: 4 })]).toBe(0);
      });
      for (let k = 1; k < lidos.length; k++) for (const camada of [0, 3]) expect(Math.abs(lidos[k][camada] - lidos[k - 1][camada]), `${quanto} ${k}`).toBeLessThan(0.08);
    }
  });
});
