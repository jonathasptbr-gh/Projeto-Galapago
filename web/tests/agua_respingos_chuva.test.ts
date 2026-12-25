import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { RespingosChuvaView, type QuadroRespingosChuva } from '../src/agua_respingos_chuva_view';
import {
  CAIXA_MAX, CAIXA_MIN, CampoDaLamina, GOTAS_POR_PINGO, MARGEM_RESPINGO, MAX_GOTAS_CHUVA, SEM_AGUA,
  gotasNaCaixa, ladoDaCaixa, lugarDoPingo, saltoNaMargem, type MalhaDaLamina,
} from '../src/sim/agua_respingos_chuva';
import { CHUVA_SEM_PINGO } from '../src/sim/chuva_agua';
import { Rng } from '../src/sim/rng';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';

/** Uma lâmina quadrada de 0,5 em 0,5 u: água até `raio` do centro, na altura `y`. */
function laminaRedonda(cx: number, cz: number, raio: number, y: number, meia = 8, alfa = 1): MalhaDaLamina {
  const posicao: number[] = [], margem: number[] = [], cor: number[] = [];
  for (let z = -meia; z <= meia; z += 0.5) for (let x = -meia; x <= meia; x += 0.5) {
    posicao.push(cx + x, y, cz + z);
    margem.push(Math.max(-2, Math.min(2, raio - Math.hypot(x, z))));
    cor.push(0, 0, 0, alfa);
  }
  return { posicao, margem, cor };
}

describe('respingos da chuva: quantos', () => {
  it('sem pingo no ar, nenhum; e a quantidade cresce com a chuva, da garoa à tempestade', () => {
    for (const c of [0, -1, Number.NaN, 0.05, CHUVA_SEM_PINGO]) expect(gotasNaCaixa(c, 800)).toBe(0);
    let antes = 0;
    for (const c of [0.12, 0.2, 0.4, 0.55, 0.8, 0.95]) {
      const n = gotasNaCaixa(c, 800);
      expect(n, `chuva ${c}`).toBeGreaterThan(antes);
      expect(n % GOTAS_POR_PINGO).toBe(0);
      antes = n;
    }
    expect(gotasNaCaixa(0.95, 800)).toBeGreaterThan(5 * gotasNaCaixa(0.2, 800));
    expect(gotasNaCaixa(0.95, 800, 0.5)).toBeLessThan(0.51 * gotasNaCaixa(0.95, 800));
  });

  it('nenhuma vista nem chuva passa do buffer', () => {
    for (const vista of [0, 5, 16, 16.1, 40, 80, 1e6]) {
      const lado = ladoDaCaixa(vista);
      expect(lado).toBeGreaterThanOrEqual(Math.min(CAIXA_MAX, Math.max(CAIXA_MIN, vista)));
      expect(gotasNaCaixa(9, lado * lado)).toBeLessThanOrEqual(MAX_GOTAS_CHUVA);
    }
  });
});

describe('respingos da chuva: onde', () => {
  it('ficam presos ao mundo: a câmera anda e o pingo à vista não sai do lugar', () => {
    for (const semente of [1, 7, 42, 20261130]) {
      const rng = new Rng(semente);
      for (let k = 0; k < 300; k++) {
        const base = rng.next(), queda = rng.int(0, 90000), eixo = rng.int(0, 1) as 0 | 1, lado = ladoDaCaixa(rng.range(10, 60));
        const centro = rng.range(-900, 900), p = lugarDoPingo(base, queda, eixo, lado, centro);
        expect(Math.abs(p - centro)).toBeLessThanOrEqual(lado / 2 + 1e-9);
        const anda = rng.range(-1, 1) * (lado / 2 - Math.abs(p - centro));
        expect(lugarDoPingo(base, queda, eixo, lado, centro + anda * 0.99)).toBeCloseTo(p, 9);
      }
    }
  });

  it('as quedas de um pingo se espalham pela caixa toda', () => {
    for (const base of [0, 0.31, 0.77]) for (const eixo of [0, 1] as const) {
      const quartos = [0, 0, 0, 0];
      for (let q = 0; q < 400; q++) quartos[Math.floor((lugarDoPingo(base, q, eixo, 16, 8) / 16) * 4) & 3]++;
      for (const n of quartos) expect(n).toBeGreaterThan(90);
    }
  });

  it('só dentro da água e na altura dela, seja onde for o lago', () => {
    for (const semente of [3, 11, 42, 99]) {
      const rng = new Rng(semente);
      const origem = [16 * rng.int(-40, 40), 16 * rng.int(-40, 40)] as const;
      const cx = origem[0] + rng.int(20, 60), cz = origem[1] + rng.int(20, 60), y = rng.range(-3, 30), raio = rng.range(2, 6);
      const campo = new CampoDaLamina(origem, 80, 80, 2);
      campo.pintarFixas([laminaRedonda(cx, cz, raio, y)]);
      campo.pintarGrade(null, true);
      let dentro = 0;
      for (let k = 0; k < 2000; k++) {
        const x = cx + rng.range(-9, 9), z = cz + rng.range(-9, 9), d = raio - Math.hypot(x - cx, z - cz);
        const [alt, margem] = campo.em(x, z);
        if (saltoNaMargem(margem) > 0) {
          dentro++;
          expect(d, 'a gota nasce na água').toBeGreaterThan(0);
          expect(alt).toBeCloseTo(y, 4);
        } else expect(d, 'a água do meio tem respingo').toBeLessThan(MARGEM_RESPINGO[0] + 0.1);
      }
      expect(dentro).toBeGreaterThan(100);
      expect(campo.em(origem[0] - 1, origem[1] + 5)).toEqual([0, SEM_AGUA]);
      expect(campo.em(origem[0] + 81, origem[1] + 5)).toEqual([0, SEM_AGUA]);
    }
  });

  it('a cheia sobe e cobre a terra: os respingos vão com ela, e voltam quando ela baixa', () => {
    const campo = new CampoDaLamina([0, 0], 80, 80, 2), noRio = [40, 40] as const, naTerra = [45, 40] as const;
    campo.pintarFixas([laminaRedonda(40, 40, 3, 1)]);
    campo.pintarGrade(null, true);
    expect(campo.em(...noRio)[0]).toBeCloseTo(1);
    expect(saltoNaMargem(campo.em(...naTerra)[1])).toBe(0);
    for (const sobe of [0.05, 0.1, 0.15]) {
      // A lâmina fixa segue na cena, no nível de sempre, mas já não se desenha.
      campo.pintarGrade(laminaRedonda(40, 40, 3 + sobe * 40, 1 + sobe), false);
      expect(campo.em(...noRio)[0]).toBeCloseTo(1 + sobe);
    }
    expect(saltoNaMargem(campo.em(...naTerra)[1])).toBe(1);
    campo.pintarGrade(null, true);
    expect(campo.em(...noRio)[0]).toBeCloseTo(1);
    expect(saltoNaMargem(campo.em(...naTerra)[1])).toBe(0);
  });

  it('a lâmina que não cobre o ponto (alfa baixo) não conta', () => {
    const campo = new CampoDaLamina([0, 0], 80, 80, 2);
    campo.pintarFixas([laminaRedonda(40, 40, 3, 1, 8, 0.2)]);
    campo.pintarGrade(laminaRedonda(40, 40, 3, 5), true);
    expect(campo.em(40, 40)[0]).toBeCloseTo(5);
    campo.pintarGrade(null, true);
    expect(campo.em(40, 40)[1]).toBe(SEM_AGUA);
  });
});

/** Os 5×5 chunks de uma janela com rio ou lago no miolo, montados como na cena. */
function janelaComAgua(semente: number): { origem: [number, number]; chunks: THREE.Group } {
  for (let n = 0; n < 400; n++) {
    const cx = (n % 20) * 3 - 30, cz = Math.floor(n / 20) * 3 - 30;
    if (!aguaFixaEm(cx * 16 + 8, cz * 16 + 8, semente)) continue;
    const chunks = new THREE.Group();
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const chunk = new THREE.Group(), geo = geometriaAguaInterior(gerarChunkRelevo(cx + dx, cz + dz, semente));
      if (geo) {
        const m = new THREE.Mesh(geo);
        m.name = 'lago_rio';
        chunk.add(m);
      }
      chunks.add(chunk);
    }
    return { origem: [(cx - 2) * 16, (cz - 2) * 16], chunks };
  }
  throw new Error(`sem água na semente ${semente}`);
}

function quadro(j: ReturnType<typeof janelaComAgua>, muda: Partial<QuadroRespingosChuva> = {}): QuadroRespingosChuva {
  const camera = new THREE.OrthographicCamera(-4.3, 4.3, 9.4, -9.4, 0.1, 200), x = j.origem[0] + 40, z = j.origem[1] + 40;
  camera.position.set(x, 50, z + 40);
  camera.lookAt(x, 0, z);
  return {
    chuva: 0.95, tempo: 1, janela: { origem: j.origem, largura: 80, altura: 80 }, camera, yFoco: 0,
    chunks: j.chunks, grade: null, pesoCheia: 0, escala: 1, alturaPixels: 1560, luz: new THREE.Color(1, 1, 1), ...muda,
  };
}

const respingos = (cena: THREE.Object3D) => cena.getObjectByName('particulas_respingos_chuva') as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
const versaoDaTextura = (p: ReturnType<typeof respingos>): number => (p.material.uniforms.tLamina.value as THREE.Texture | null)?.version ?? 0;

describe('respingos da chuva: na cena', () => {
  it('nos rios e lagos do mapa, em várias sementes, nascem dentro do contorno e no nível da lâmina', () => {
    for (const semente of [42, 7, 20261130]) {
      const cena = new THREE.Scene(), view = new RespingosChuvaView(cena), j = janelaComAgua(semente);
      view.atualizar(quadro(j));
      const { image } = respingos(cena).material.uniforms.tLamina.value as THREE.DataTexture;
      const campo = new CampoDaLamina(j.origem, 80, 80, 2);
      campo.dados.set(image.data as Float32Array);
      const rng = new Rng(semente);
      let nascem = 0;
      for (let k = 0; k < 4000; k++) {
        const x = j.origem[0] + rng.range(0, 80), z = j.origem[1] + rng.range(0, 80), [y, margem] = campo.em(x, z);
        if (saltoNaMargem(margem) === 0) continue;
        nascem++;
        const { agua, borda } = aguaComBordaEm(x, z, semente);
        expect(borda, `semente ${semente}: ${x}, ${z}`).toBeGreaterThan(-0.1);
        if (agua) expect(Math.abs(y - agua.nivel)).toBeLessThan(0.15);
      }
      expect(nascem, `semente ${semente}`).toBeGreaterThan(50);
    }
  }, 60_000);

  it('sem chuva não se desenha nem copia a água; chovendo, uma chamada, e a cópia só quando a água troca', () => {
    const cena = new THREE.Scene(), view = new RespingosChuvaView(cena), j = janelaComAgua(42), p = respingos(cena);
    for (const chuva of [0, 0.05]) {
      view.atualizar(quadro(j, { chuva }));
      expect(p.visible).toBe(false);
      expect(versaoDaTextura(p)).toBe(0);
    }
    view.atualizar(quadro(j, { chuva: 0.2 }));
    expect(p.visible).toBe(true);
    const garoa = p.geometry.drawRange.count;
    const pingos = p.geometry.getAttribute('pingo') as THREE.BufferAttribute, v0 = versaoDaTextura(p);
    for (let k = 1; k <= 120; k++) view.atualizar(quadro(j, { tempo: 1 + k / 60 }));
    expect(p.geometry.drawRange.count).toBeGreaterThan(5 * garoa);
    expect(versaoDaTextura(p), 'nada trocou').toBe(v0);
    expect(pingos.version, 'as posições nunca sobem').toBe(0);

    // A malha da cheia toma o rio: a textura sobe uma vez, no nível dela.
    const l = laminaRedonda(j.origem[0] + 40, j.origem[1] + 40, 5, 50), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(l.posicao as number[], 3));
    geo.setAttribute('margemAgua', new THREE.Float32BufferAttribute(l.margem as number[], 1));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(l.cor as number[], 4));
    const grade = new THREE.Mesh(geo);
    for (let k = 0; k < 5; k++) view.atualizar(quadro(j, { tempo: 3 + k / 60, grade, pesoCheia: 1 }));
    expect(versaoDaTextura(p)).toBe(v0 + 1);
    const dados = (p.material.uniforms.tLamina.value as THREE.DataTexture).image.data as Float32Array;
    expect(dados[(80 * 161 + 80) * 2]).toBe(50);

    // Um chunk refeito (cratera) troca a malha do rio: a textura acompanha em até um quarto de segundo.
    const malha = j.chunks.children.flatMap((c) => c.children)[0] as THREE.Mesh;
    malha.geometry = malha.geometry.clone();
    view.atualizar(quadro(j, { tempo: 3.5, grade, pesoCheia: 1 }));
    expect(versaoDaTextura(p)).toBe(v0 + 2);

    view.atualizar(null);
    expect(p.visible).toBe(false);
  });
});
