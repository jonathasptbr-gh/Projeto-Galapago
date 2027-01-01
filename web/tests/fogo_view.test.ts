import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { MAX_CHAMAS, criarFogoView } from '../src/fogo_view';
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

describe('chamas na troca de janela', () => {
  it.each([[3, 0], [-2, 4], [0, -3]])('a janela anda (%i, %i): no mesmo quadro as chamas estão nas células que queimam', (dx, dz) => {
    const cena = new THREE.Scene();
    const view = criarFogoView(cena);
    const chamas = cena.getObjectByName('fogo:chamas') as THREE.InstancedMesh;
    /** As células de mundo com chama desenhada. */
    const acesas = (): string[] => {
      const m = new THREE.Matrix4();
      return Array.from({ length: chamas.count }, (_, i) => {
        chamas.getMatrixAt(i, m);
        return `${Math.floor(m.elements[12])},${Math.floor(m.elements[14])}`;
      }).sort();
    };
    const velho = new Fogo(12, 12, [100, 200], 5);
    const novo = new Fogo(12, 12, [100 + dx, 200 + dz], 5);
    const queimam = [[5, 5], [6, 5], [5, 7]];
    for (const [x, z] of queimam) {
      velho.definirCelula({ x, y: z }, { capim: 1, arbusto: 0, arvore: 0, umidade: 0 });
      novo.definirCelula({ x: x - dx, y: z - dz }, { capim: 1, arbusto: 0, arvore: 0, umidade: 0 });
      velho.acender({ x, y: z }, SECO);
    }
    view.atualizar(velho, 0, 1 / 60, { x: 105, z: 205 }, () => 0);
    const esperado = queimam.map(([x, z]) => `${100 + x},${200 + z}`).sort();
    expect(acesas()).toEqual(esperado);
    novo.copiarSobreposicaoDe(velho, dx, dz);
    view.atualizar(novo, 1 / 60, 1 / 60, { x: 105, z: 205 }, () => 0);
    expect(acesas()).toEqual(esperado);
  });
});

describe('o que o incêndio desenha', () => {
  const campo = (lado: number): Fogo => {
    const f = new Fogo(lado, lado, [100, 200], 5);
    for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) f.definirCelula({ x, y }, { capim: 1, arbusto: 0, arvore: 0, umidade: 0 });
    return f;
  };
  const vista = (): { chamas: THREE.InstancedMesh; facetada: (sim: boolean) => void; ver: (f: Fogo, foco?: { x: number; z: number }) => THREE.Vector3[] } => {
    const cena = new THREE.Scene(), view = criarFogoView(cena), chamas = cena.getObjectByName('fogo:chamas') as THREE.InstancedMesh, m = new THREE.Matrix4();
    return { chamas, facetada: view.facetada, ver: (f, foco = { x: 105, z: 205 }) => {
      view.atualizar(f, 0, 1 / 60, foco, () => 3);
      return Array.from({ length: chamas.count }, (_, i) => (chamas.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m)));
    } };
  };

  it('nunca passa do teto de chamas, e fica com as mais perto do foco', () => {
    const f = campo(20), { ver } = vista();
    for (let k = 0; k < 400; k++) f.acender({ x: k % 20, y: Math.floor(k / 20) }, SECO);
    // As brasas que o mato solta ficam mais altas que o pé das chamas.
    const p = ver(f).filter((c) => c.y < 3);
    expect(p).toHaveLength(MAX_CHAMAS);
    for (const c of p) expect(Math.hypot(c.x - 105, c.z - 205)).toBeLessThan(7);
  });

  it('a brasa no ar aparece onde está, acima do chão, e some quando cai', () => {
    const f = campo(12), { ver, chamas } = vista();
    f.acender({ x: 5, y: 5 }, SECO);
    const so = ver(f).length;
    f.brasas.soltar(109, 208, 0.5);
    f.brasas.passo(0.4, () => ({ x: 0, y: 0 }));
    const p = ver(f), brasa = p.find((c) => c.x === 109 && c.z === 208)!;
    expect(p).toHaveLength(so + 1);
    expect(brasa.y).toBeGreaterThan(3.5);
    f.brasas.passo(60, () => ({ x: 0, y: 0 }));
    expect(ver(f)).toHaveLength(so);
    expect(chamas.visible).toBe(true);
  });

  it('no Natural a chama facetada não se desenha, mas a brasa no ar sim; de volta ao Artístico, as duas', () => {
    const f = campo(12), { ver, facetada, chamas } = vista();
    f.acender({ x: 5, y: 5 }, SECO);
    const so = ver(f).length;
    expect(so).toBeGreaterThan(0);
    facetada(false);
    expect(ver(f)).toHaveLength(0);
    expect(chamas.visible).toBe(false);
    f.brasas.soltar(109, 208, 0.5);
    f.brasas.passo(0.4, () => ({ x: 0, y: 0 }));
    expect(ver(f).map((p) => [p.x, p.z])).toEqual([[109, 208]]);
    facetada(true);
    expect(ver(f)).toHaveLength(so + 1);
  });

  it('a esfera do recorte segue o fogo: contém todas as chamas e não chega longe delas', () => {
    const f = campo(20), { ver, chamas } = vista();
    for (const c of [{ x: 2, y: 2 }, { x: 16, y: 14 }]) {
      f.acender(c, SECO);
      const p = ver(f);
      for (const ponto of p) expect(chamas.boundingSphere!.containsPoint(ponto)).toBe(true);
      expect(chamas.boundingSphere!.containsPoint(new THREE.Vector3(160, 3, 260))).toBe(false);
    }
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
