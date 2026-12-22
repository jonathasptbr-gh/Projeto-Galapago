import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarFogoView } from '../src/fogo_view';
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
  return { cena, malhas, gpu, fogo, andar };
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

describe('chão queimado na GPU', () => {
  it('sobe só as células marcadas, a cada refresco da rebrota e com o fogo apagado', () => {
    const { cena, fogo, andar } = cenario();
    fogo.definirCelula({ x: 5, y: 4 }, { capim: 1, arbusto: 0, arvore: 0, umidade: 0 });
    const chao = cena.getObjectByName('fogo:chao') as THREE.InstancedMesh;
    const attrs = [chao.instanceMatrix, chao.instanceColor!];
    /** O que a GPU tem: o primeiro envio inteiro e, depois, só as faixas pedidas. */
    const gpu = attrs.map((a) => ({ versao: a.version, dados: [...a.array] }));
    fogo.acender({ x: 4, y: 4 }, SECO);
    let subidas = 0;
    for (let i = 0; i < 900; i++) {
      andar(1, { ...SECO, crescimento: 1, dias: i < 300 ? 0 : 0.15 });
      attrs.forEach((a, k) => {
        if (a.version !== gpu[k].versao) {
          expect(a.updateRanges).toEqual([{ start: 0, count: chao.count * a.itemSize }]);
          const { start, count } = a.updateRanges[0];
          for (let j = start; j < start + count; j++) gpu[k].dados[j] = a.array[j];
          gpu[k].versao = a.version;
          subidas++;
        }
        const usados = chao.count * a.itemSize;
        expect(gpu[k].dados.slice(0, usados)).toEqual([...a.array.slice(0, usados)]);
      });
    }
    expect(subidas).toBeGreaterThan(50);
    expect(chao.count).toBe(0);
  });
});

describe('flora queimada na GPU (sobe só o que mudou)', () => {
  it('célula parada não sobe de novo; a rebrota lenta sobe de tempo em tempo e devolve a original exata', () => {
    const { malhas, gpu, fogo, andar } = cenario();
    const originais = buffers(malhas);
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(120);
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

  it('B73: a árvore fora de cena na rebrota volta inteira, não queimada', () => {
    const { cena, malhas, fogo, andar } = cenario();
    const originais = buffers(malhas);
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(120);
    expect(buffers(malhas)).not.toEqual(originais);
    for (const m of malhas) m.removeFromParent();
    andar(3900, { ...SECO, crescimento: 1, dias: 0.1 });
    expect(fogo.nAtivos).toBe(0);
    for (const m of malhas) cena.add(m);
    andar(2);
    expect(buffers(malhas)).toEqual(originais);
  });

  it('malha remontada com o fogo parado recebe o estado da célula', () => {
    const { cena, malhas, fogo, andar } = cenario();
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(120);
    const queimada = buffers(malhas);
    for (const m of malhas) m.removeFromParent();
    const novas = plantar(cena);
    expect(buffers(novas)).not.toEqual(queimada);
    andar(2);
    expect(buffers(novas)).toEqual(queimada);
  });
});
