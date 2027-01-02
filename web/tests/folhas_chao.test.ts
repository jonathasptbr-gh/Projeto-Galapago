/**
 * R32: as folhas no chão. A regra em várias sementes e lugares: de que árvore
 * caem, quando, onde não caem, e que a grama do lote continua a mesma.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../../dados/superficie.json';
import { atualizarFolhasDoChao, moverFolhasDoChao } from '../src/folhas_chao_view';
import { criarSistemaGrama } from '../src/grama_view';
import { compilar } from './apoio/shader';
import { FOLHAGENS, folhagemDaArvore } from '../src/sim/folhas_especie';
import { FORMAS_DE_FOLHA, GRUPINHOS, MEIA_NA_CELULA, PUNHADOS, atlasDasFolhas } from '../src/sim/folha_cartao';
import { ALCANCE_FOLHAS, SEMPRE_NO_CHAO, alcanceDaFolha, coresDasFolhas, folhasNoChao, quandoCai } from '../src/sim/mapa/folhas_chao';
import { COPA_NO_AR } from '../src/sim/cobertura_copa';
import { desfolhaGradual } from '../src/sim/folhagem';
import { terraNua } from '../src/sim/mapa/terra_nua';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { alturaChao } from '../src/sim/mapa/altura_jogo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO } from '../src/sim/mapa/preparo';
import { seloTocaArea } from '../src/sim/mapa/edicao_relevo';
import { matrizDeitada } from '../src/sim/mapa/cartao_deitado';
import { gerarRegiao } from '../src/sim/mapa/regiao';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import type { ArvoreMapa } from '../src/sim/mapa/vegetacao';
import { arvoresNaArea, folhasDoChunk } from './apoio/de_uma_vez';
import { janelaComVegetacao } from './apoio/janelas_flora';

const arvore = (extra: Partial<ArvoreMapa>): ArvoreMapa => ({
  x: 8.5, z: 8.5, nivel: 1, especie: 'betula', altura: 1, raio: 0.8, giro: 0, tom: 1, ...extra,
});
const LUGARES: [number, number, number][] = [[42, 384, -64], [7, 0, 160], [1234, -160, 80], [42, 0, 208]];
const floraJogo = (veg: ReturnType<typeof janelaComVegetacao>['veg']) =>
  ({ vegetacao: veg, densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO, densidadeArvores: DENSIDADE_ARVORES_JOGO });

describe('as árvores que cobrem um chunk', () => {
  it('são as da janela, venha o chunk de que janela vier, e as de fora dela entram', () => {
    for (const [s, x, z] of LUGARES) {
      const { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
      const [x0, z0] = mapa.origem;
      const perto = arvoresNaArea(gerarRegiao(x0, z0, 32, 32, s), s, DENSIDADE_ARVORES_JOGO, { x0, z0, largura: 32, altura: 32 }, ALCANCE_FOLHAS);
      const dentro = (a: ArvoreMapa): boolean => a.x >= x0 && a.x < x0 + 32 && a.z >= z0 && a.z < z0 + 32;
      expect(perto.filter(dentro)).toEqual(veg.arvores.filter(dentro));
      for (const a of perto) expect(alcanceDaFolha(a.raio * COPA_NO_AR * (a.largura ?? 1)), 'alcance').toBeLessThan(ALCANCE_FOLHAS);
    }
  });
});

describe('o lote de folhas', () => {
  it('cai em volta da árvore que a perde, com a espécie dela, mais farta perto', () => {
    const l = folhasDoChunk(0, 0, 42, null, [arvore({})])!;
    const longe = Array.from(l.dados).flatMap((_, i) => (i % 3 ? [] : [Math.hypot(l.matrizes[(i / 3) * 16 + 12] - 8.5, l.matrizes[(i / 3) * 16 + 14] - 8.5)]));
    const r = 0.8 * COPA_NO_AR;
    const porArea = (a: number, b: number): number => longe.filter((d) => d >= a && d < b).length / (Math.PI * (b * b - a * a));
    // Rareia aos poucos, sem beira: ainda há folha solta bem além da copa.
    const [a, b, c] = [porArea(0, r * 0.8), porArea(r * 1.2, r * 1.7), porArea(r * 1.9, r * 2.5)];
    expect(a).toBeGreaterThan(15);
    expect(b).toBeLessThan(a * 0.7);
    expect(c).toBeLessThan(b * 0.6);
    expect(c).toBeGreaterThan(0);
    expect(Math.max(...longe)).toBeLessThan(alcanceDaFolha(r));
    for (let i = 0; i < l.dados.length; i += 3) expect(FOLHAGENS[Math.floor(l.dados[i] / PUNHADOS)].especie).toBe('betula');
  });

  it('são folhas soltas e grupinhos, de tamanhos variados, em manchas e amontoadas no tronco e na moita', () => {
    let provou = 0;
    for (const semente of [42, 7, 1234, 99]) {
      const moita = { x: 11.2, z: 8.5 }, com = folhasDoChunk(0, 0, semente, null, [arvore({ raio: 2 })], [], undefined, [moita])!, sem = folhasDoChunk(0, 0, semente, null, [arvore({ raio: 2 })])!;
      const pecas = Array.from({ length: com.dados.length / 3 }, (_, i) => {
        const g = GRUPINHOS[com.dados[i * 3] % PUNHADOS], lado = Math.hypot(...com.matrizes.subarray(i * 16, i * 16 + 3));
        return { g, folha: lado * 2 * MEIA_NA_CELULA[g] };
      });
      expect(Math.max(...pecas.map((p) => p.g))).toBeLessThanOrEqual(4);
      expect(pecas.filter((p) => p.g === 1).length / pecas.length).toBeGreaterThan(0.3);
      const medidas = pecas.map((p) => p.folha).sort((a, b) => a - b);
      expect(medidas[0]).toBeGreaterThan(0.12);
      expect(medidas[medidas.length - 1]).toBeLessThan(0.31);
      expect(medidas[Math.floor(medidas.length * 0.9)]).toBeGreaterThan(medidas[Math.floor(medidas.length * 0.1)] * 1.4);
      const em = (l: typeof com, x: number, z: number, de: number, ate: number): number => {
        let n = 0;
        for (let i = 0; i < l.dados.length / 3; i++) { const d = Math.hypot(l.matrizes[i * 16 + 12] - x, l.matrizes[i * 16 + 14] - z); if (d >= de && d < ate) n++; }
        return n / (Math.PI * (ate * ate - de * de));
      };
      const perto = 0.2 * COPA_NO_AR;
      expect(em(com, 8.5, 8.5, perto, perto + 0.35)).toBeGreaterThan(em(com, 8.5, 8.5, perto + 0.7, perto + 1.4) * 1.15);
      expect(em(com, moita.x, moita.z, 0.2, 0.7)).toBeGreaterThan(em(sem, moita.x, moita.z, 0.2, 0.7) * 1.15);
      // Manchas: sob a mesma copa, a meia unidade cheia tem bem mais que a rala.
      const vagas = new Map<number, number>();
      for (let i = 0; i < sem.dados.length / 3; i++) {
        const x = sem.matrizes[i * 16 + 12], z = sem.matrizes[i * 16 + 14];
        if (Math.hypot(x - 8.5, z - 8.5) < 3) { const k = Math.floor(x) * 100 + Math.floor(z); vagas.set(k, (vagas.get(k) ?? 0) + 1); }
      }
      const cheias = [...vagas.values()].filter((v) => v > 3).sort((a, b) => a - b);
      expect(cheias[cheias.length - 1]).toBeGreaterThan(cheias[0] * 1.5);
      provou++;
    }
    expect(provou).toBe(4);
  });

  it('da perene não cai, e da semiperene cai menos', () => {
    expect(folhasDoChunk(0, 0, 42, null, [arvore({ especieF1: 'conifera' })])).toBeNull();
    const n = (a: ArvoreMapa): number => folhasDoChunk(0, 0, 42, null, [a])!.dados.length;
    expect(n(arvore({ especie: 'arvoreta' }))).toBeLessThan(n(arvore({})) * 0.75);
  });

  it('a faia nova, que segura a folha no galho, derruba menos que a adulta', () => {
    let provou = 0;
    for (const e of FOLHAGENS.filter((f) => f.retemNova > 0)) for (let x = 3.5; x < 13; x++) {
      const a = arvore({ x, ...(e.especie === 'carvalho' ? { especieF1: 'carvalho' as const } : { especie: e.especie as ArvoreMapa['especie'] }) });
      if (folhagemDaArvore(a) !== e) continue;
      provou++;
      const n = (porte: number): number => folhasDoChunk(0, 0, 42, null, [{ ...a, porte }])!.dados.length;
      expect(n(0.7), e.nome).toBeLessThan(n(1.1) * 0.9);
    }
    expect(provou).toBeGreaterThan(1);
  });

  it('a árvore que uma cratera levou não deixa folha, nem no chunk vizinho', () => {
    let provou = 0;
    for (const [s, x, z] of LUGARES) {
      const { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
      const [cx, cz] = [mapa.origem[0] / TAMANHO_CHUNK + 2, mapa.origem[1] / TAMANHO_CHUNK + 2];
      const pertoDaqui = arvoresNaArea(gerarRegiao(cx * 16, cz * 16, 16, 16, s), s, DENSIDADE_ARVORES_JOGO, { x0: cx * 16, z0: cz * 16, largura: 16, altura: 16 }, ALCANCE_FOLHAS);
      const crateras = pertoDaqui.map((a) => ({ x: a.x, z: a.z, raio: 2, altura: -3 }));
      const lote = (campo: unknown) => gramaDosChunks([[cx, cz]], s, undefined, campo as never, undefined, floraJogo(veg))[0].lote.folhas;
      if (!lote(mapa.relevo)) continue;
      provou++;
      expect(lote({ ...mapa.relevo, crateras })).toBeUndefined();
    }
    expect(provou).toBeGreaterThan(0);
    // A árvore fica no chunk vizinho, e a cratera dela não toca este.
    const [s, cx, cz] = [1234, -7, 5];
    const { mapa, veg } = janelaComVegetacao(s, cx * 16, cz * 16, DENSIDADE_ARVORES_JOGO);
    const arv = arvoresNaArea(gerarRegiao(cx * 16, cz * 16, 16, 16, s), s, DENSIDADE_ARVORES_JOGO, { x0: cx * 16, z0: cz * 16, largura: 16, altura: 16 }, ALCANCE_FOLHAS)
      .find((a) => Math.hypot(a.x + 91.6, a.z - 92.7) < 0.2)!;
    const cratera = { x: arv.x, z: arv.z, raio: 3, altura: -0.8 };
    expect(seloTocaArea(cratera, cx * 16, cz * 16, 16, 16)).toBe(false);
    const n = (campo: unknown): number => gramaDosChunks([[cx, cz]], s, undefined, campo as never, undefined, floraJogo(veg))[0].lote.folhas?.dados.length ?? 0;
    expect(n({ ...mapa.relevo, crateras: [cratera] })).toBeLessThan(n(mapa.relevo));
  }, 20_000);

  it('está na ordem da queda, na época da espécie, sobre o chão e fora da água', () => {
    let total = 0, naTerra = 0;
    for (const [s, x, z] of LUGARES) {
      const { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
      const c: [number, number] = [mapa.origem[0] / TAMANHO_CHUNK + 2, mapa.origem[1] / TAMANHO_CHUNK + 2];
      const l = gramaDosChunks([c], s, undefined, mapa.relevo, undefined, floraJogo(veg))[0].lote.folhas;
      if (!l) continue;
      for (let t = 0; t + 1 < l.cortes.length; t++) for (let i = l.cortes[t]; i < l.cortes[t + 1]; i++) {
        total++;
        const [desenho, quando, sobre] = l.dados.subarray(i * 3, i * 3 + 3), e = Math.floor(desenho / PUNHADOS), [px, py, pz] = l.matrizes.subarray(i * 16 + 12, i * 16 + 15);
        if (i > l.cortes[t]) expect(quando).toBeGreaterThanOrEqual(l.dados[i * 3 - 2]);
        const [de, ate] = FOLHAGENS[e].janela ?? [0.52, 0.74];
        // LC5b: a que está no chão o ano todo só fica na terra nua.
        if (quando === SEMPRE_NO_CHAO) { naTerra++; expect(terraNua(px, pz, s)).toBeGreaterThan(0.3); } else {
          expect(quando).toBeGreaterThanOrEqual(Math.fround(de));
          expect(quando).toBeLessThanOrEqual(Math.fround(ate));
        }
        expect(py - sobre).toBeCloseTo(alturaChao(mapa.relevo, px, pz, s), 2);
        expect(aguaComBordaEm(px, pz, s).borda).toBeLessThan(-0.1);
        expect(veg.arvores.some((a) => folhagemDaArvore(a).indice === e && Math.hypot(a.x - px, a.z - pz) < ALCANCE_FOLHAS)).toBe(true);
      }
    }
    expect(total).toBeGreaterThan(500);
    expect(naTerra).toBeGreaterThan(10);
  });

  it('é o mesmo num chunk sozinho ou com os vizinhos, e a grama não muda', () => {
    const [s, x, z] = LUGARES[0];
    const { mapa, veg } = janelaComVegetacao(s, x, z, DENSIDADE_ARVORES_JOGO);
    const c: [number, number] = [mapa.origem[0] / TAMANHO_CHUNK, mapa.origem[1] / TAMANHO_CHUNK];
    const so = gramaDosChunks([c], s, undefined, mapa.relevo, undefined, floraJogo(veg))[0].lote;
    const juntos = gramaDosChunks([c, [c[0] + 1, c[1]]], s, undefined, mapa.relevo, undefined, floraJogo(veg))[0].lote;
    expect(so.folhas).toBeDefined();
    expect(juntos.folhas).toEqual(so.folhas);
    // O graveto da terra também vem das árvores: igual com ou sem vizinho, e fora da conta da grama.
    expect(so.terra).toBeDefined();
    expect(juntos.terra).toEqual(so.terra);
    const { densidadeArvores: _, ...semFolhas } = floraJogo(veg);
    const { folhas: _f, terra: _t, ...grama } = so, { terra: _n, ...nua } = gramaDosChunks([c], s, undefined, mapa.relevo, undefined, semFolhas)[0].lote;
    expect(nua).toEqual(grama);
  }, 20_000);
});

describe('o cartão deitado', () => {
  it('fica no lugar, com o lado pedido, deitado na encosta em qualquer giro', () => {
    for (const giro of [0, 0.7, 2.5, 5]) for (const [gx, gz] of [[0, 0], [0.6, 0], [-0.3, 0.8]]) {
      const m: number[] = [];
      matrizDeitada(m, 3, 4, 5, giro, 0.7, 1, 0.9, gx, gz);
      const eixo = (i: number) => new THREE.Vector3(...(m.slice(i * 4, i * 4 + 3) as [number, number, number]));
      const [x, y, z] = [eixo(0), eixo(1), eixo(2)];
      expect(m.slice(12, 15)).toEqual([3, 4, 5]);
      expect([x.length(), y.length(), z.length()].map((v) => Number(v.toFixed(6)))).toEqual([0.7, 1, 0.9]);
      expect(y.distanceTo(new THREE.Vector3(-gx, 1, -gz).normalize())).toBeLessThan(1e-6);
      expect(Math.abs(x.dot(y)) + Math.abs(y.dot(z)) + Math.abs(x.dot(z))).toBeLessThan(1e-6);
      expect(new THREE.Vector3().crossVectors(z, x).dot(y), 'face para cima').toBeGreaterThan(0);
    }
  });
});

describe('o calendário', () => {
  it('a folha chega ao chão quando sai da copa', () => {
    for (const f of FOLHAGENS.filter((e) => e.cai > 0)) for (const u of [0.05, 0.3, 0.5, 0.9]) {
      expect(desfolhaGradual(quandoCai(f, u), f.janela ?? undefined)).toBeCloseTo(u, 4);
    }
  });

  it('acumula no outono, apodrece e some no começo da primavera, sem salto', () => {
    expect(folhasNoChao(0.3)).toEqual({ ate: 0, podre: 0 });
    expect(folhasNoChao(0.5).ate).toBe(0);
    expect(folhasNoChao(0.75).ate).toBeGreaterThanOrEqual(0.74);
    expect(folhasNoChao(0.6).podre).toBe(0);
    expect(folhasNoChao(0.99).podre).toBe(1);
    // Todas ainda no chão no meio do inverno, a do salgueiro também.
    expect(folhasNoChao(0.87).ate).toBeGreaterThan(Math.max(...FOLHAGENS.map((f) => f.janela?.[1] ?? 0)));
    let antes = folhasNoChao(0.53).ate;
    for (let f = 0.53; f < 1.1; f += 0.001) {
      const { ate } = folhasNoChao(f);
      expect(Math.abs(ate - antes), `f=${f}`).toBeLessThan(0.006);
      antes = ate;
    }
    // No fim, nenhuma espécie tem mais folha ali.
    expect(antes).toBeLessThan(0.53);
  });
});

describe('a vista', () => {
  const feitas: { dispose(): void }[] = [];
  afterEach(() => { for (const m of feitas.splice(0)) m.dispose(); });
  const montar = () => {
    const sis = criarSistemaGrama({}, superficieJson);
    const lote = { ...gramaDosChunks([[0, 0]], 42)[0].lote, folhas: folhasDoChunk(0, 0, 42, null, [arvore({})])! };
    const nova = () => {
      const m = sis.malhas(lote, [0, 0]);
      feitas.push(m);
      const folhas: THREE.InstancedMesh[] = [];
      m.grupo.traverse((o) => { if (o.name.startsWith('folhas-chao:')) folhas.push(o as THREE.InstancedMesh); });
      return { m, folhas, n: () => folhas.reduce((t, f) => t + (f.visible ? f.count : 0), 0) };
    };
    return { lote, nova, sis };
  };
  const total = (l: { folhas: { dados: Float32Array } }): number => l.folhas.dados.length / 3;

  it('desenha só as que já caíram e some fora da época, também num chunk novo', () => {
    const { lote, nova } = montar();
    atualizarFolhasDoChao(0.3);
    const a = nova();
    expect(a.folhas.length).toBeGreaterThan(0);
    expect(a.n()).toBe(0);
    atualizarFolhasDoChao(0.62);
    const { ate } = folhasNoChao(0.62);
    const caidas = Array.from(lote.folhas.dados).filter((v, i) => i % 3 === 1 && v < ate).length;
    expect(caidas).toBeGreaterThan(0);
    expect(caidas).toBeLessThan(total(lote));
    expect(a.n()).toBe(caidas);
    // A caixa do recorte contém os cartões dela.
    for (const f of a.folhas) for (let i = 0; i < f.instanceMatrix.count; i++) {
      const [px, py, pz] = [12, 13, 14].map((k) => f.instanceMatrix.array[i * 16 + k]);
      expect(f.boundingBox!.containsPoint(new THREE.Vector3(px, py, pz))).toBe(true);
    }
    for (const f of a.folhas) for (let i = 0; i < f.count; i++) expect(f.instanceColor!.getY(i)).toBeLessThan(ate);
    expect(nova().n()).toBe(caidas);
    const b = nova();
    atualizarFolhasDoChao(0.8);
    expect([a.n(), b.n()]).toEqual([total(lote), total(lote)]);
  });

  it('compilar o programa no boot não cala as folhas do chunk (0, 0)', () => {
    const { nova, sis } = montar();
    atualizarFolhasDoChao(0.8);
    const { m, folhas } = nova();
    sis.folhasDeAquecer().soltar();
    const versoes = (): number => folhas.reduce((n, f) => n + f.instanceMatrix.version, 0), antes = versoes();
    const vento = null, mundo = { altura: () => 0, agua: () => false };
    for (let x = 6; x < 11; x += 0.09) moverFolhasDoChao(1 / 60, { x, z: 8.2, noChao: true, solta: 1, vento }, mundo);
    expect(versoes()).toBeGreaterThan(antes);
    m.dispose();
  });

  it('descartar o chunk solta cada malha, e a data não mexe mais nela', () => {
    const { nova } = montar();
    atualizarFolhasDoChao(0.8);
    const { m, folhas } = nova();
    let soltas = 0;
    for (const f of folhas) f.addEventListener('dispose', () => { soltas++; });
    m.dispose();
    expect(soltas).toBe(folhas.length);
    const antes = folhas.map((f) => f.count);
    atualizarFolhasDoChao(0.3);
    expect(folhas.map((f) => f.count)).toEqual(antes);
  });

  it('o programa leva o recorte, a cor da espécie, o vento e a luz do chão, sem a mola da grama', () => {
    const { nova } = montar();
    const s = compilar(nova().folhas[0].material as THREE.Material);
    for (const t of ['uFolhaSeca[flQual * 2]', 'ventoPorte(flMundo.xz', 'sobraDaQueima(flMundo.xz)', 'texture2D(tSplat, flUv)']) expect(s.vertexShader).toContain(t);
    expect(s.vertexShader).not.toContain('passagemEm');
    for (const t of ['texture2D(tFolhas, vFolhaUv', 'discard', 'viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)']) expect(s.fragmentShader).toContain(t);
    expect(s.fragmentShader).not.toContain('#include <normal_fragment_begin>');
    expect(s.fragmentShader).not.toContain('#include <shadowmap_pars_fragment>');
    for (const u of ['tSplat', 'uVentoDir', 'uFolhas', 'uFolhaForma', 'tFolhas']) expect(s.uniforms[u], u).toBeDefined();
  });
});

describe('o desenho', () => {
  it('cada espécie que perde folha tem duas cores, e as formas têm a sua linha no atlas', () => {
    const cores = coresDasFolhas();
    FOLHAGENS.forEach((f, i) => {
      const soma = cores.slice(i * 6, i * 6 + 6).map((_, k, c) => c[k] + c[(k + 3) % 6]);
      expect(Math.min(...soma) > 0, f.nome).toBe(f.cai > 0);
    });
    const a = atlasDasFolhas(), lado = a.largura / PUNHADOS;
    expect(a.altura).toBe(lado * FORMAS_DE_FOLHA.length);
    const cheio = (px: number, py: number): boolean => a.dados[(py * a.largura + px) * 4 + 3] > 107;
    const cobre = FORMAS_DE_FOLHA.map((_, l) => {
      let n = 0;
      for (let y = 0; y < lado; y++) for (let x = 0; x < a.largura; x++) {
        if (!cheio(x, l * lado + y)) continue;
        n++;
        expect(x % lado > 0 && x % lado < lado - 1 && y > 0 && y < lado - 1, 'folha na borda da célula').toBe(true);
      }
      return n / (lado * a.largura);
    });
    // A fina cobre menos que a oval, e nenhuma enche a célula.
    expect(cobre[2]).toBeLessThan(cobre[0]);
    for (const c of cobre) { expect(c).toBeGreaterThan(0.09); expect(c).toBeLessThan(0.5); }
  });
});
