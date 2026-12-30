import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { FAIXA_TRECHO_GRAMA, TRECHOS_GRAMA } from '../src/sim/mapa/repartir_grama';
import { repartir } from './apoio/de_uma_vez';
import { LADO_BALDE_GRAMA, type LoteGrama } from '../src/sim/grama_lote';
import {
  EXTENSAO_POR_BALDE,
  esbeltezDaBeira,
  pontosBeira,
  pontosCartao,
  pontosCerdas,
  pontosDaBeira,
  pontosFlor,
} from '../src/sim/grama_caixas';
import {
  caixaRealDaGrama,
  criarSistemaGrama,
  FOLGA_DINAMICA,
  geometriaBeira,
  geometriaCartao,
  geometriaCerdas,
  geometriaFlor,
  MOITA_ALTURA,
  SOBE_BEIRA,
} from '../src/grama_view';
import { volumeDeRecorte } from '../src/recorte_chunks';
import { soproBaixoNaPonta } from '../src/sim/sopro_baixo';
import { lerGrama } from '../src/sim/vegetacao';
import { planoDoPar } from '../src/sim/mapa/beira_plantas';
import superficieJson from '../../dados/superficie.json';

/** O uniforme dos sopros das plantas baixas (o MESMO de todos os sistemas) com um sopro vivo ou nenhum. */
function ligarSopro(sis: ReturnType<typeof criarSistemaGrama>, vivo: boolean): void {
  (sis.uniforms.uSoproBaixo.value as Float32Array).fill(0);
  if (vivo) (sis.uniforms.uSoproBaixo.value as Float32Array).set([0, 0, 1, 0, 0.2, 2.2, 5.5, 0]);
}
afterEach(() => ligarSopro(criarSistemaGrama({}, superficieJson), false));

/** Um lote sintético: instâncias numeradas (`m[0]` = ordem de chegada) nas posições dadas. */
function loteSintetico(pos: Array<[number, number, number]>): LoteGrama {
  const m = new Float32Array(pos.length * 16);
  pos.forEach(([x, y, z], i) => {
    m[i * 16] = i;
    m[i * 16 + 5] = 1;
    m[i * 16 + 10] = 1;
    m[i * 16 + 12] = x;
    m[i * 16 + 13] = y;
    m[i * 16 + 14] = z;
    m[i * 16 + 15] = 1;
  });
  const vazio = new Float32Array(0);
  return {
    matrizesCartoes: m, cartoes: pos.length,
    matrizesTufos: vazio, tufos: 0, matrizesFlores: vazio, flores: 0,
    matrizesBeira: vazio, tonsBeira: vazio, beira: 0,
    baldes: { colunas: 1, linhas: 1, lado: 16, cortesCartoes: Uint32Array.of(0, pos.length), cortesTufos: Uint32Array.of(0, 0),
      cortesFlores: Uint32Array.of(0, 0), cortesBeira: Uint32Array.of(0, 0), yMin: Float32Array.of(0), yMax: Float32Array.of(0) },
  };
}


/**
 * Um lote como o de `instanciarGrama` numa região que começa 4 u antes do
 * chunk (1, −1): semeio célula a célula, linha a linha (com franja), depois
 * ordenado (estável) por balde de 16 u da região. `m[0]` = posição na ordem do
 * lote (a ordem de antes do L2.1).
 */
function loteDaRegiao(): LoteGrama {
  const ox = 12, oz = -20, lado = 16, colunas = 2, linhas = 2;
  let s = 12345;
  const rnd = (): number => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const semeio: Array<[number, number, number]> = [];
  for (let z = oz; z < oz + 24; z++) {
    for (let x = ox; x < ox + 24; x++) {
      const n = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) semeio.push([x - 0.1 + rnd() * 1.2, rnd() * 3, z - 0.1 + rnd() * 1.2]);
    }
  }
  // Bordas exatas (célula, trecho, chunk).
  semeio.push([24, 9, -8], [23.999, -2, -8.0001], [16, 1, -16], [31.9999, 1, -0.0001], [28, 2, -4]);
  const balde = ([x, , z]: [number, number, number]): number =>
    Math.min(linhas - 1, Math.max(0, Math.floor((z - oz) / lado))) * colunas +
    Math.min(colunas - 1, Math.max(0, Math.floor((x - ox) / lado)));
  const ordem = semeio.map((p, i) => [balde(p), i] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cortes = new Uint32Array(colunas * linhas + 1);
  for (const [b] of ordem) cortes[b + 1]++;
  for (let b = 0; b < colunas * linhas; b++) cortes[b + 1] += cortes[b];
  const lote = loteSintetico(ordem.map(([, i]) => semeio[i]));
  Object.assign(lote.baldes, { colunas, linhas, lado, cortesCartoes: cortes });
  return lote;
}

describe('L2.1 — trechos do chunk na ordem de antes', () => {
  it('os trechos, em sequência, são a ordem do lote filtrada pelo chunk (a de antes); y e retângulo por trecho', () => {
    const fonte = loteDaRegiao();
    const [g] = repartir(fonte, [[1, -1]]);
    const { lote } = g;
    const { baldes } = lote;
    expect([baldes.colunas, baldes.linhas, baldes.lado]).toEqual([1, 1, 16]);
    expect(LADO_BALDE_GRAMA).toBe(16);
    expect(baldes.cortesCartoes.length).toBe(TRECHOS_GRAMA + 1);
    expect(baldes.yMin.length).toBe(TRECHOS_GRAMA);
    expect(baldes.trechos!.length).toBe(TRECHOS_GRAMA * 4);
    // A ordem de antes: o lote filtrado pelo chunk (a regra floor(floor(x))).
    const antes: number[] = [];
    for (let i = 0; i < fonte.cartoes; i++) {
      const x = fonte.matrizesCartoes[i * 16 + 12], z = fonte.matrizesCartoes[i * 16 + 14];
      if (Math.floor(Math.floor(x) / 16) === 1 && Math.floor(Math.floor(z) / 16) === -1) antes.push(fonte.matrizesCartoes[i * 16]);
    }
    const agora = Array.from({ length: lote.cartoes }, (_, i) => lote.matrizesCartoes[i * 16]);
    expect(agora).toEqual(antes);
    expect(baldes.cortesCartoes[TRECHOS_GRAMA]).toBe(lote.cartoes);
    // Trechos: um balde do lote cada; a faixa 1 começa na 1ª instância da
    // peça que passa da linha 8 do chunk; y e retângulo cobrem o trecho.
    const baldeDaFonte = (ordem: number): number => {
      let b = 0;
      while (fonte.baldes.cortesCartoes[b + 1] <= ordem) b++;
      return b;
    };
    let usados = 0;
    for (let t = 0; t < TRECHOS_GRAMA; t++) {
      const [i0, i1] = [baldes.cortesCartoes[t], baldes.cortesCartoes[t + 1]];
      if (i1 === i0) continue;
      usados++;
      let y0 = Infinity, y1 = -Infinity;
      const bs = new Set<number>();
      for (let i = i0; i < i1; i++) {
        const x = lote.matrizesCartoes[i * 16 + 12], y = lote.matrizesCartoes[i * 16 + 13], z = lote.matrizesCartoes[i * 16 + 14];
        bs.add(baldeDaFonte(lote.matrizesCartoes[i * 16]));
        const zl = Math.floor(z) + 16;
        if (t % 2 === 0) expect(zl).toBeLessThan(FAIXA_TRECHO_GRAMA);
        else if (i === i0) expect(zl).toBeGreaterThanOrEqual(FAIXA_TRECHO_GRAMA);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
        const r = baldes.trechos!.subarray(t * 4, t * 4 + 4);
        expect(Math.floor(x)).toBeGreaterThanOrEqual(r[0]);
        expect(Math.floor(z)).toBeGreaterThanOrEqual(r[1]);
        expect(Math.floor(x) + 1).toBeLessThanOrEqual(r[2]);
        expect(Math.floor(z) + 1).toBeLessThanOrEqual(r[3]);
      }
      expect(bs.size).toBe(1);
      // A peça do trecho é o balde do lote, contado a partir do 1º do chunk.
      const b = [...bs][0];
      expect(Math.floor(t / 2)).toBe(Math.floor(b / 2) * 2 + (b % 2));
      expect(baldes.yMin[t]).toBe(Math.fround(y0));
      expect(baldes.yMax[t]).toBe(Math.fround(y1));
    }
    // O chunk (1, −1) cai nos 2×2 baldes da região: as 4 peças, e a peça de
    // cima (z local 0..12) cortada em duas faixas.
    expect(usados).toBe(6);
    // Cada typed array com o seu buffer (o Worker transfere todos).
    expect(new Set([baldes.yMin.buffer, baldes.yMax.buffer, baldes.extensao!.buffer, baldes.trechos!.buffer, baldes.cortesCartoes.buffer]).size).toBe(5);
  });
});

describe('L2.1/C7 — formas e caixa real', () => {
  const vertices = (g: THREE.BufferGeometry): string[] => {
    const p = g.getAttribute('position');
    const out = new Set<string>();
    for (let i = 0; i < p.count; i++) out.add([p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.fround(v)).join(','));
    return [...out].sort();
  };
  const conjunto = (pts: readonly number[]): string[] => {
    const out = new Set<string>();
    for (let i = 0; i < pts.length; i += 3) out.add([pts[i], pts[i + 1], pts[i + 2]].map((v) => Math.fround(v)).join(','));
    return [...out].sort();
  };

  it('os pontos do Worker são os vértices das geometrias da vista', () => {
    // AC7: os 8 primeiros vértices são o quadrado; os do contorno ficam dentro dele.
    const quadrado = geometriaCartao().clone();
    quadrado.setAttribute('position', new THREE.Float32BufferAttribute(Array.from(quadrado.getAttribute('position').array).slice(0, 24), 3));
    expect(conjunto(pontosCartao())).toEqual(vertices(quadrado));
    const larg = lerGrama(superficieJson).largura;
    expect(conjunto(pontosCerdas(larg))).toEqual(vertices(geometriaCerdas(larg)));
    expect(conjunto(pontosFlor())).toEqual(vertices(geometriaFlor()));
    expect(conjunto(pontosBeira())).toEqual(vertices(geometriaBeira()));
  });

  /** O quanto o sopro do pulo pode levar a ponta da instância `i` (o teto da `soproPonta`, com a altura que o shader usa). */
  const alcanceDoSopro = (nome: string, m: Float32Array, tons: Float32Array, i: number, alto: number): number => {
    const h = Math.hypot(m[i * 16 + 4], m[i * 16 + 5], m[i * 16 + 6]);
    // Um sopro bem mais forte que o do pulo: a ponta encosta no teto (sem passar dele).
    const ponta = (altura: number): number => {
      const s = soproBaixoNaPonta([1, 0, 1, 0, 0.5, 40, 5.5, 0], 0, 0, altura);
      return Math.hypot(s.x, s.z);
    };
    if (nome === 'flores') return ponta(1.5 * h);
    if (nome !== 'beira') return ponta(h * alto);
    // Junco (coluna 0), par cruzado, a moita (a altura é a dela, com o peso do tufo mais alto dos dois) e o plano da água (parado).
    const col = tons[i * 3];
    if (col > 5.5) {
      const moita = MOITA_ALTURA * Math.hypot(m[i * 16], m[i * 16 + 2]), tufo = h * Math.max(1, planoDoPar(tons[i * 3 + 2]).alt);
      return ponta(moita) * Math.min(tufo / moita, 1) ** 1.5;
    }
    return col >= 1.5 && col <= 5.5 ? 0 : ponta(Math.max(h, 0.05));
  };

  it.each([false, true])('todo vértice em repouso + a folga do shader cabe na caixa real do seu sub-balde (sopro do pulo: %s)', (comSopro) => {
    const sis = criarSistemaGrama({}, superficieJson);
    ligarSopro(sis, comSopro);
    const larg = lerGrama(superficieJson).largura;
    const formas = { cartoes: pontosCartao(), tufos: pontosCerdas(larg), flores: pontosFlor() };
    const caixa = new THREE.Box3();
    const lista: Array<[number, number]> = [];
    // A beira do --lobo 131,190 (semente 42) e um gramado da semente do teste de região.
    for (let cx = 7; cx < 10; cx++) for (let cz = 10; cz < 13; cz++) lista.push([cx, cz]);
    let medidos = 0;
    let pior = Infinity;
    let beiras = 0;
    let maiorSopro = 0;
    const lotes = gramaDosChunks(lista, 42);
    for (const [alto, largo] of [[0.8, 1.5], [1.5, 3]]) {
      sis.uniforms.uGramaAltura.value = alto;
      sis.uniforms.uGramaLargura.value = largo;
      for (const { lote } of lotes) {
        beiras += lote.beira;
        const ext = lote.baldes.extensao!;
        expect(ext.length).toBe(4 * TRECHOS_GRAMA * EXTENSAO_POR_BALDE);
        const camadas = [
          ['cartoes', lote.matrizesCartoes, lote.baldes.cortesCartoes],
          ['tufos', lote.matrizesTufos, lote.baldes.cortesTufos],
          ['flores', lote.matrizesFlores, lote.baldes.cortesFlores],
          ['beira', lote.matrizesBeira, lote.baldes.cortesBeira],
        ] as const;
        camadas.forEach(([nome, m, cortes], li) => {
          const folga = FOLGA_DINAMICA[nome];
          const pts = new Float64Array(24);
          for (let b = 0; b < TRECHOS_GRAMA; b++) {
            if (cortes[b + 1] === cortes[b]) continue;
            caixaRealDaGrama(ext.subarray((li * TRECHOS_GRAMA + b) * EXTENSAO_POR_BALDE, (li * TRECHOS_GRAMA + b + 1) * EXTENSAO_POR_BALDE), nome, sis.uniforms, caixa);
            const lo = caixa.min.toArray().map((v) => v + folga - 1e-4);
            const hi = caixa.max.toArray().map((v, a) => v - folga - (nome === 'beira' && a === 1 ? SOBE_BEIRA : 0) + 1e-4);
            for (let i = cortes[b]; i < cortes[b + 1]; i++) {
              let p: ArrayLike<number>;
              let np: number;
              if (nome === 'beira') {
                np = pontosDaBeira(lote.tonsBeira[i * 3], lote.tonsBeira[i * 3 + 2], esbeltezDaBeira(m, i), pts);
                p = pts;
              } else {
                p = formas[nome];
                np = p.length / 3;
              }
              const sx = nome === 'tufos' ? largo : 1;
              const sy = nome === 'cartoes' || nome === 'tufos' ? alto : 1;
              const sopro = comSopro ? alcanceDoSopro(nome, m, lote.tonsBeira, i, alto) : 0;
              if (nome === 'beira') maiorSopro = Math.max(maiorSopro, sopro);
              const v = new THREE.Vector3();
              const mat = new THREE.Matrix4().fromArray(m, i * 16);
              for (let k = 0; k < np; k++) {
                v.set(p[k * 3] * sx, p[k * 3 + 1] * sy, p[k * 3 + 2] * sx).applyMatrix4(mat);
                const w = v.toArray();
                for (let a = 0; a < 3; a++) pior = Math.min(pior, w[a] - sopro - lo[a], hi[a] - w[a] - sopro);
                medidos++;
              }
            }
          }
        });
      }
    }
    expect(medidos).toBeGreaterThan(10000);
    expect(beiras).toBeGreaterThan(0);
    // O junco anda mais que 0,9 u no sopro: mais que todo o resto da folga.
    if (comSopro) expect(maiorSopro).toBeGreaterThan(0.9);
    // A menor sobra (u) entre um vértice e a caixa, já descontada a folga do shader.
    expect(pior).toBeGreaterThanOrEqual(0);
  });
});

describe('L2.1 — a vista', () => {
  it('a caixa do recorte só é refeita quando a altura ou a largura do estilo muda, ou o sopro começa ou acaba', () => {
    const sis = criarSistemaGrama({}, superficieJson);
    const [{ cx, cz, lote }] = gramaDosChunks([[-2, -2]], 20261130);
    const m = sis.malhas(lote, [cx * 16, cz * 16]);
    const vista = new THREE.Frustum();
    const nBaldes = lote.baldes.cortesCartoes.length - 1;
    for (const [li, nome] of (['cartoes', 'tufos'] as const).entries()) {
      const malha = m.camadas[nome][0];
      const caixa = volumeDeRecorte(malha)!.caixa;
      const real = caixa();
      const refeita = vi.spyOn(real.min, 'set');
      caixa();
      malha.intersectsFrustum(vista);
      expect(refeita).not.toHaveBeenCalled();
      const k = li * nBaldes + Number(malha.name.split(':')[1]);
      const ext = lote.baldes.extensao!.subarray(k * EXTENSAO_POR_BALDE, (k + 1) * EXTENSAO_POR_BALDE);
      for (const [u, v] of [['uGramaAltura', 1.7], ['uGramaLargura', 2.3]] as const) {
        refeita.mockClear();
        sis.uniforms[u].value = v;
        malha.intersectsFrustum(vista);
        expect(refeita).toHaveBeenCalledTimes(1);
        const certa = caixaRealDaGrama(ext, nome, sis.uniforms, new THREE.Box3());
        expect([caixa().min.toArray(), caixa().max.toArray()]).toEqual([certa.min.toArray(), certa.max.toArray()]);
      }
      sis.uniforms.uGramaAltura.value = 1;
      sis.uniforms.uGramaLargura.value = 1;
      const parada = caixa().clone();
      for (const vivo of [true, false]) {
        refeita.mockClear();
        ligarSopro(sis, vivo);
        malha.intersectsFrustum(vista);
        malha.intersectsFrustum(vista);
        expect(refeita).toHaveBeenCalledTimes(1);
        expect(caixa().equals(parada)).toBe(!vivo);
        expect(caixa().containsBox(parada)).toBe(true);
      }
    }
  });

  it('uma malha por trecho, matriz congelada, TODAS com a esfera do chunk (a ordem de antes); o recorte é pela caixa do trecho', () => {
    const sis = criarSistemaGrama({}, superficieJson);
    const [{ cx, cz, lote }] = gramaDosChunks([[-2, -2]], 20261130);
    const m = sis.malhas(lote, [cx * 16, cz * 16]);
    const cartoes = m.camadas.cartoes;
    expect(cartoes.length).toBeGreaterThan(1);
    expect(cartoes.length).toBeLessThanOrEqual(TRECHOS_GRAMA);
    let total = 0;
    let anterior = -1;
    const esfera = cartoes[0].boundingSphere!;
    for (const malha of cartoes) {
      total += malha.count;
      expect(malha.matrixAutoUpdate).toBe(false);
      expect(malha.parent!.matrixAutoUpdate).toBe(false);
      // Mesma esfera (empate na ordem dos opacos) e criadas em sequência
      // (o desempate é o `id`): desenhadas uma atrás da outra, na ordem.
      expect(malha.boundingSphere!.center.toArray()).toEqual(esfera.center.toArray());
      expect(malha.boundingSphere!.radius).toBe(esfera.radius);
      expect(malha.id).toBeGreaterThan(anterior);
      anterior = malha.id;
    }
    expect(esfera.center.x).toBe(cx * 16 + 8);
    expect(esfera.center.z).toBe(cz * 16 + 8);
    expect(total).toBe(lote.cartoes);
    // A câmera vê só um canto do chunk: o trecho do canto oposto fica fora
    // (a caixa do chunk inteiro a aceitaria).
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    cam.position.set(cx * 16 + 1, 60, cz * 16 + 1);
    cam.lookAt(cx * 16 + 1, 0, cz * 16 + 1);
    cam.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );
    const r = lote.baldes.trechos!;
    const longe = cartoes.find((c) => {
      const t = Number(c.name.split(':')[1]);
      return r[t * 4] >= cx * 16 + 8 && r[t * 4 + 1] >= cz * 16 + 8;
    })!;
    expect(longe).toBeDefined();
    expect(longe.intersectsFrustum(frustum)).toBe(false);
  });
});
