import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { alturaProcedural } from '../src/sim/mapa/relevo';
import { ORCAMENTO } from '../src/sim/ritmo_quadros';
import { CELULA_ALTURA, GradeDoChao, adiantarMedida, alturaDaMalha, comecarAlturas, quedaAteOChao, quedaDaCaixa } from '../src/sombra_altura';

/** Um chão de `n × n` u a cada 1 u, com o canto em (x0, z0). */
function chaoDe(x0: number, z0: number, n: number, y: (x: number, z: number) => number, nome = 'terreno_gerado'): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(n, n, n, n).rotateX(-Math.PI / 2).translate(x0 + n / 2, 0, z0 + n / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, y(p.getX(i), p.getZ(i)));
  const m = new THREE.Mesh(geo);
  m.name = nome;
  m.updateMatrixWorld();
  return m;
}
const grade = (...m: THREE.Mesh[]): GradeDoChao => {
  const g = new GradeDoChao();
  g.refazer(m);
  return g;
};
const luz = (elevacao: number, azimute: number): THREE.Vector3 => {
  const e = (elevacao * Math.PI) / 180, a = (azimute * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(a) * Math.cos(e), -Math.sin(e), Math.sin(a) * Math.cos(e));
};

describe('quanto a sombra cai (DO1)', () => {
  beforeEach(() => comecarAlturas());
  afterEach(() => comecarAlturas());

  it('no chão plano, a altura do topo ao chão; fora do chão montado o raio acaba', () => {
    const g = grade(chaoDe(-32, -32, 64, () => 0));
    for (const d of [luz(80, 0), luz(50, 130), luz(35, 260)]) {
      const h = quedaAteOChao(g, -1, -1, 1, 1, 10, d);
      expect(h).toBeGreaterThanOrEqual(10);
      expect(h).toBeLessThanOrEqual(10 + CELULA_ALTURA + 0.31);
    }
    expect(quedaAteOChao(g, 28, -1, 30, 1, 40, luz(45, 0))).toBeLessThan(15);
    expect(quedaAteOChao(g, 100, 100, 101, 101, 40, luz(45, 0))).toBe(0);
  });

  it('o que está fora do chão montado mas cuja sombra entra nele conta (o chunk que sai)', () => {
    const g = grade(chaoDe(0, 0, 32, () => 0));
    // A 6 u da borda, topo a 12 u, sol a 35°: a sombra chega a ~11 u para dentro.
    expect(quedaAteOChao(g, -10, 14, -6, 18, 12, luz(35, 0))).toBeGreaterThanOrEqual(12);
    // Andando para longe, ou ao lado sem nunca entrar: nada.
    expect(quedaAteOChao(g, -10, 14, -6, 18, 12, luz(35, 180))).toBe(0);
    expect(quedaAteOChao(g, -10, -20, -6, -16, 12, luz(35, 270))).toBe(0);
    // Sobre a borda, com o chão de dentro mais baixo que o da beira.
    const degrau = grade(chaoDe(0, 0, 32, (x) => (x < 3 ? 8 : 0)));
    expect(quedaAteOChao(degrau, -8, 10, 0, 12, 12, luz(35, 0))).toBeGreaterThanOrEqual(12);
  });

  it('num buraco do chão montado não há conta: vale o teto', () => {
    const g = grade(chaoDe(0, 0, 16, () => 0), chaoDe(32, 0, 16, () => 0));
    expect(quedaAteOChao(g, 12, 6, 14, 8, 20, luz(45, 0))).toBe(Infinity);
    const pedra = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(13, 20, 7));
    pedra.updateMatrixWorld();
    expect(alturaDaMalha(pedra, g, luz(45, 0), 25)).toBe(25);
  });

  it('nunca é menos do que a sombra cai de verdade no relevo do jogo, em várias sementes', () => {
    let apertou = 0, total = 0;
    for (const [semente, cx, cz] of [[42, 0, 0], [20261130, -535, 365], [7, 300, -200]] as const) {
      const n = 48, x0 = Math.floor(cx / 16) * 16 - 16, z0 = Math.floor(cz / 16) * 16 - 16;
      const chao = chaoDe(x0, z0, n, (x, z) => alturaProcedural(x, z, semente));
      const g = grade(chao);
      const p = chao.geometry.attributes.position, y = (i: number, j: number): number => p.getY(j * (n + 1) + i);
      /** O chão no ponto, por baixo: o canto mais baixo da célula. */
      const chaoEm = (x: number, z: number): number => {
        const i = Math.floor(x - x0), j = Math.floor(z - z0);
        return i < 0 || j < 0 || i >= n || j >= n ? NaN : Math.min(y(i, j), y(i + 1, j), y(i, j + 1), y(i + 1, j + 1));
      };
      for (const d of [luz(70, 200), luz(50, 120), luz(35, 20)]) {
        const kx = d.x / -d.y, kz = d.z / -d.y;
        let deVerdade = 0;
        for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
          const topo = y(i, j) + 0.5;
          for (let q = 0.05; q < 60; q += 0.25) {
            const c = chaoEm(x0 + i + kx * q, z0 + j + kz * q);
            if (Number.isNaN(c) || topo - q < c) break;
            deVerdade = Math.max(deVerdade, q);
          }
        }
        const h = alturaDaMalha(chao, g, d, 999);
        expect(h).toBeGreaterThanOrEqual(deVerdade);
        const caixa = new THREE.Box3().setFromObject(chao);
        total++;
        if (h < caixa.max.y - caixa.min.y) apertou++;
      }
    }
    expect(total).toBe(9);
    // Na montanha a conta por pedaço é menor que a da caixa.
    expect(apertou).toBeGreaterThan(0);
  });

  it('na ladeira, a pedra grande instanciada conta pelo lugar dela, não pela ladeira inteira', () => {
    const g = grade(chaoDe(-32, -32, 64, (x) => x * 0.6));
    const pedras = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), undefined, 2);
    pedras.name = 'flora:Pedras_da_agua';
    // Unitária na malha, 8 u de largura na instância: uma no alto, outra embaixo.
    for (const [i, x] of [-16, 16].entries()) pedras.setMatrixAt(i, new THREE.Matrix4().makeScale(4, 4, 4).setPosition(x, x * 0.6, 0));
    pedras.updateMatrixWorld();
    // A luz desce contra a ladeira: a sombra entra logo no chão que sobe.
    const h = alturaDaMalha(pedras, g, luz(60, 0), 99);
    expect(h).toBeGreaterThan(4);
    expect(h).toBeLessThan(14);
  });

  it('guarda a altura até o chão, a malha ou a luz mudar, e nunca passa do teto', () => {
    const plano = chaoDe(-32, -32, 64, () => 0), g = grade(plano), d = luz(60, 0);
    const caixa = new THREE.Mesh(new THREE.BoxGeometry(1, 6, 1).translate(0, 3, 0));
    caixa.updateMatrixWorld();
    const h = alturaDaMalha(caixa, g, d, 99);
    expect(h).toBeGreaterThanOrEqual(8);
    expect(alturaDaMalha(caixa, g, d, 5)).toBe(5);
    caixa.position.y = 10;
    caixa.updateMatrixWorld();
    expect(alturaDaMalha(caixa, g, d, 99)).toBeGreaterThanOrEqual(18);
    g.refazer([chaoDe(-32, -32, 64, () => -5)]);
    expect(alturaDaMalha(caixa, g, d, 99)).toBeGreaterThanOrEqual(23);
    expect(quedaDaCaixa(g, new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 1)), d)).toBeGreaterThanOrEqual(6);
  });

  it('com o sol quase paralelo à borda, o pedaço encostado nela não cai até o fundo da grade', () => {
    // A ladeira desce em z; a luz vai quase toda em x e um tico para dentro em z.
    const g = grade(chaoDe(0, 0, 64, (_x, z) => 40 - z * 0.6)), y = 40;
    const h = quedaAteOChao(g, 30, 0, 32, 2, y, luz(50, 2));
    expect(h).toBeLessThan(10);
  });

  it('o arbusto medido enquanto esmaece abre a sombra igual', () => {
    const g = grade(chaoDe(-32, -32, 64, (x) => (x < 6 ? 10 : 0))), d = luz(89, 90);
    const arbusto = (nome: string): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 4).translate(0, 11, 0));
      m.customDepthMaterial = new THREE.MeshDepthMaterial({ name: nome });
      m.updateMatrixWorld();
      return m;
    };
    const normal = alturaDaMalha(arbusto('sombra-arbusto'), g, d, 99);
    expect(normal).toBeGreaterThanOrEqual(12);
    expect(alturaDaMalha(arbusto('sombra-arbusto+esmaecer'), g, d, 99)).toBe(normal);
    expect(alturaDaMalha(arbusto('outro'), g, d, 99)).toBeLessThan(normal);
  });

  it('a copa que chega depois na mesma geometria é medida de novo', () => {
    const g = grade(chaoDe(-32, -32, 64, () => 0)), d = luz(60, 0);
    const geo = new THREE.BoxGeometry(1, 6, 1).translate(0, 3, 0);
    const copa = new THREE.InstancedMesh(geo, undefined, 1);
    copa.setMatrixAt(0, new THREE.Matrix4());
    copa.updateMatrixWorld();
    expect(alturaDaMalha(copa, g, d, 99)).toBeLessThan(12);
    geo.setAttribute('position', new THREE.BoxGeometry(1, 14, 1).translate(0, 7, 0).attributes.position);
    geo.boundingBox = null;
    expect(alturaDaMalha(copa, g, d, 99)).toBeGreaterThanOrEqual(16);
  });

  it('a árvore que pende (aCurva) conta onde o shader a põe', () => {
    // Um degrau de 10 u a 6 u do pé: a reta fica no alto, a que pende passa da beira.
    const g = grade(chaoDe(-32, -32, 64, (x) => (x < 6 ? 10 : 0))), d = luz(89, 90);
    const arvore = (angulo: number): THREE.InstancedMesh => {
      const geo = new THREE.BoxGeometry(1, 16, 1).translate(0, 8, 0);
      geo.setAttribute('aCurva', new THREE.InstancedBufferAttribute(new Float32Array([1, 0, angulo, 16]), 4));
      const m = new THREE.InstancedMesh(geo, undefined, 1);
      m.setMatrixAt(0, new THREE.Matrix4().setPosition(0.5, 10, 0));
      m.updateMatrixWorld();
      return m;
    };
    expect(alturaDaMalha(arvore(0), g, d, 99)).toBeLessThan(22);
    expect(alturaDaMalha(arvore(0.21), g, d, 99)).toBeGreaterThanOrEqual(26);
  });

  it('o que não cabe no orçamento do quadro espera com o teto e é medido depois', () => {
    const g = grade(chaoDe(-32, -32, 64, () => 0)), d = luz(60, 0);
    const largas = [0, 1, 2].map(() => chaoDe(-16, -16, 60, () => 1));
    comecarAlturas();
    // 7.200 triângulos cada: a segunda já não cabe nos 12 mil do quadro.
    const h = largas.map((m) => alturaDaMalha(m, g, d, 99));
    expect(h[0]).toBeLessThan(10);
    expect(h[1]).toBe(99);
    comecarAlturas();
    expect(alturaDaMalha(largas[1], g, d, 99)).toBeLessThan(10);
    // No limite de 30 quadros o orçamento é o de dois.
    ORCAMENTO.vezes = 2;
    comecarAlturas();
    ORCAMENTO.vezes = 1;
    expect([0, 1].map(() => alturaDaMalha(chaoDe(-16, -16, 60, () => 1), g, d, 99) < 10)).toEqual([true, true]);
  });

  it('a altura não depende da ordem dos vértices nem de como a posição está guardada (DS37)', () => {
    const chao = grade(chaoDe(-32, -32, 64, () => 0));
    // Uma chapa baixa de 20 × 20 u com a ponta alta num canto: o canto em cada um dos quatro lados, no começo e no fim da lista.
    const altura = (sx: number, sz: number, inverte: boolean, solta: boolean): number => {
      const v = [[10 * sx, 9, 10 * sz], [9 * sx, 9, 10 * sz], [10 * sx, 9, 9 * sz], [-10 * sx, 1, -10 * sz], [-9 * sx, 1, -10 * sz], [-10 * sx, 1, -9 * sz]];
      if (inverte) v.reverse();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', solta ? new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array(v.flatMap((p) => [0, ...p])), 4), 3, 1) : new THREE.BufferAttribute(new Float32Array(v.flat()), 3));
      const m = new THREE.Mesh(geo);
      m.updateMatrixWorld();
      comecarAlturas();
      return alturaDaMalha(m, chao, luz(80, 0), 40);
    };
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (const inverte of [false, true]) {
      const h = altura(sx, sz, inverte, false);
      expect(h).toBeGreaterThanOrEqual(9);
      expect(h).toBeLessThan(15);
      expect(altura(sx, sz, inverte, true)).toBe(h);
    }
  });

  it('a malha adiantada (DS37) não gasta o orçamento do quadro e dá a mesma altura; a que muda depois é medida de novo', () => {
    const g = grade(chaoDe(-32, -32, 64, () => 0)), d = luz(60, 0);
    const larga = (): THREE.Mesh => chaoDe(-16, -16, 60, (x, z) => 1 + Math.sin(x) + Math.cos(z), 'pedra');
    const direta = alturaDaMalha(larga(), g, d, 99);
    expect(direta).toBeLessThan(10);
    const gasta = larga(), pronta = larga(), crua = larga();
    adiantarMedida(pronta);
    comecarAlturas();
    // A primeira esgota o quadro: a crua espera com o teto, a adiantada não.
    alturaDaMalha(gasta, g, d, 99);
    expect(alturaDaMalha(crua, g, d, 99)).toBe(99);
    expect(alturaDaMalha(pronta, g, d, 99)).toBe(direta);
    // Sobe 5 u: a medida adiantada não vale mais.
    pronta.position.y = 5;
    pronta.updateMatrixWorld();
    comecarAlturas();
    expect(alturaDaMalha(pronta, g, d, 99)).toBeGreaterThan(direta + 4);
  });
});
