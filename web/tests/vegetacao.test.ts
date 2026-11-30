import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  JITTER_MAX,
  JITTER_MIN,
  PADRAO_FLOR,
  PADRAO_GRAMA,
  lerFlor,
  lerGrama,
  mascaraGrama,
  medidasDe,
  semearFlores,
  semearTufos,
  TETO_FLORES,
  TETO_TUFOS,
  TUFOS_MAX,
  TUFOS_MIN,
} from '../src/sim/vegetacao';
import { ALTURA, LARGURA, X0, Z0 } from '../src/sim/natureza';
import { criarChao } from '../src/chao_view';
import { criarGrama } from '../src/grama_view';
import superficieJson from '../src/data/superficie.json';

/**
 * A grama volumétrica tem duas metades: a lista de tufos/flores (`sim/
 * vegetacao.ts`, aqui) e o patch de shader (`grama_view.ts`, provado no
 * navegador). Estes testes provam o que é CONTA: máscara, semeio determinístico,
 * limites do mapa e a reserva do código batendo com o JSON.
 */

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

/** Mapa sintético de 62×46 misturando todos os símbolos do mapa real. */
function mapaGrande(altura = ALTURA, largura = LARGURA): string[] {
  const simbolos = [',', ',', ',', '~', '#', '.', ':', 'p', 'v'];
  const linhas: string[] = [];
  for (let y = 0; y < altura; y++) {
    let linha = '';
    for (let x = 0; x < largura; x++) linha += simbolos[(x * 7 + y * 3) % simbolos.length];
    linhas.push(linha);
  }
  return linhas;
}

function contarGrama(celulas: string[]): number {
  let n = 0;
  for (const linha of celulas) for (const c of linha) if (c === ',') n++;
  return n;
}

/** A forma que o desenho lê do JSON (a mesma de `visual.grama`/`visual.flores`). */
interface GramaJson {
  por_celula: number;
  altura: number[];
  largura: number;
  abre: number;
  neve_encurta: number;
  molhado_escurece: number;
  vento: number;
  cores: number[][][];
}
interface FlorJson {
  por_celula: number;
  tamanho: number;
  cores: number[][];
}

const JSON_GRAMA = (superficieJson as unknown as { visual: { grama: GramaJson } }).visual.grama;
const JSON_FLOR = (superficieJson as unknown as { visual: { flores: FlorJson } }).visual.flores;

describe('vegetação — máscara de grama', () => {
  it('marca 255 só nas células de grama, na grade de 46×62', () => {
    const celulas = mapaGrande();
    const m = mascaraGrama(celulas);
    expect(m.length).toBe(LARGURA * ALTURA);
    let grama = 0;
    for (let y = 0; y < ALTURA; y++) {
      for (let x = 0; x < LARGURA; x++) {
        const esperado = celulas[y][x] === ',' ? 255 : 0;
        expect(m[y * LARGURA + x]).toBe(esperado);
        if (esperado) grama++;
      }
    }
    expect(grama).toBe(contarGrama(celulas));
    // Água, rocha, areia, terra, trilha e vau nunca são grama.
    for (const simbolo of ['~', '#', '.', ':', 'p', 'v']) {
      const so = mascaraGrama([simbolo.repeat(4), simbolo.repeat(4)]);
      expect(Array.from(so)).toEqual(new Array(8).fill(0));
    }
  });

  it('linha curta não estoura: o que falta à direita fica 0', () => {
    const curtas = ['...', ',', ',,,'];
    const { largura, altura } = medidasDe(curtas);
    // A largura é a da linha MAIS LONGA (3) e a altura, a quantidade de linhas.
    expect({ largura, altura }).toEqual({ largura: 3, altura: 3 });
    const m = mascaraGrama(curtas);
    expect(m.length).toBe(9);
    // Linha 0 tem só 3 células (nenhuma grama); a linha 1, uma célula (grama em
    // x=0) e o resto da linha é 0; a linha 2 tem 3 células de grama.
    expect(Array.from(m)).toEqual([0, 0, 0, 255, 0, 0, 255, 255, 255]);
    // Vazio e linha vazia também não estouram.
    expect(mascaraGrama([]).length).toBe(0);
    expect(Array.from(mascaraGrama(['', ''])).length).toBe(0);
    // Uma linha nula (mapa torto) não derruba a função.
    expect(mascaraGrama([',,', null as unknown as string]).length).toBe(4);
  });
});

describe('vegetação — semeio dos tufos', () => {
  it('é determinístico: duas chamadas dão exatamente a mesma lista', () => {
    const m = mascaraGrama(mapaGrande());
    const a = semearTufos(m, LARGURA, ALTURA, PADRAO_GRAMA);
    const b = semearTufos(m, LARGURA, ALTURA, PADRAO_GRAMA);
    expect(a.length).toBe(b.length);
    expect(a).toEqual(b);
    // E a lista não muda de ORDEM entre chamadas (ordem estável: célula a célula).
    expect(a.map((t) => `${t.x},${t.z}`)).toEqual(b.map((t) => `${t.x},${t.z}`));
  });

  it('semeia média ≥ 10 tufos por célula (9–16), sem nenhum fora da grama', () => {
    const celulas = mapaGrande();
    const m = mascaraGrama(celulas);
    const grama = contarGrama(celulas);
    const tufos = semearTufos(m, LARGURA, ALTURA, PADRAO_GRAMA);
    const por = JSON_GRAMA.por_celula as number;
    expect(por).toBe(12);
    // O JSON manda a MÉDIA; a aglomeração a espalha em TUFOS_MIN..TUFOS_MAX.
    expect(tufos.length / grama).toBeGreaterThanOrEqual(10);
    expect(tufos.length).toBeLessThanOrEqual(grama * TUFOS_MAX);
    expect(tufos.length).toBeLessThanOrEqual(TETO_TUFOS);

    const porCelula = new Map<number, number>();
    for (const t of tufos) {
      expect(Number.isFinite(t.x)).toBe(true);
      expect(Number.isFinite(t.z)).toBe(true);
      expect(Number.isFinite(t.giro)).toBe(true);
      expect(Number.isFinite(t.escala)).toBe(true);
      expect(t.giro).toBeGreaterThanOrEqual(0);
      expect(t.giro).toBeLessThanOrEqual(Math.PI * 2);
      expect(t.escala).toBeGreaterThanOrEqual(0.8);
      expect(t.escala).toBeLessThanOrEqual(1.25);

      const cx = Math.floor(t.x - X0);
      const cz = Math.floor(t.z - Z0);
      // Dentro do mapa…
      expect(cx).toBeGreaterThanOrEqual(0);
      expect(cz).toBeGreaterThanOrEqual(0);
      expect(cx).toBeLessThan(LARGURA);
      expect(cz).toBeLessThan(ALTURA);
      // …em célula de grama…
      expect(celulas[cz][cx]).toBe(',');
      expect(m[cz * LARGURA + cx]).toBe(255);
      // …e o jitter nunca encosta na borda da célula.
      expect(t.x - (X0 + cx)).toBeGreaterThanOrEqual(JITTER_MIN - 1e-9);
      expect(t.x - (X0 + cx)).toBeLessThanOrEqual(JITTER_MAX + 1e-9);
      expect(t.z - (Z0 + cz)).toBeGreaterThanOrEqual(JITTER_MIN - 1e-9);
      expect(t.z - (Z0 + cz)).toBeLessThanOrEqual(JITTER_MAX + 1e-9);

      const chave = cz * LARGURA + cx;
      porCelula.set(chave, (porCelula.get(chave) ?? 0) + 1);
    }

    // Toda célula de grama recebeu a sua moita (nada de buraco entre tufos) e
    // nenhuma passou da faixa: água, rocha, areia e trilha continuam sem nada.
    expect(porCelula.size).toBe(grama);
    for (const n of porCelula.values()) {
      expect(n).toBeGreaterThanOrEqual(TUFOS_MIN);
      expect(n).toBeLessThanOrEqual(TUFOS_MAX);
    }
  });

  it('aglomera em moitas: vizinhas parecidas (sem xadrez) e a densa mais alta', () => {
    // Grade só de grama: a densidade é o único efeito em jogo.
    const celulas = Array.from({ length: 24 }, () => ','.repeat(30));
    const { largura, altura } = medidasDe(celulas);
    const tufos = semearTufos(mascaraGrama(celulas), largura, altura, PADRAO_GRAMA);

    const conta = new Map<number, number>();
    const somaEscala = new Map<number, number>();
    for (const t of tufos) {
      const k = Math.floor(t.z - Z0) * largura + Math.floor(t.x - X0);
      conta.set(k, (conta.get(k) ?? 0) + 1);
      somaEscala.set(k, (somaEscala.get(k) ?? 0) + t.escala);
    }
    expect(conta.size).toBe(largura * altura);
    const contagens = [...conta.values()];
    expect(Math.min(...contagens)).toBe(TUFOS_MIN);
    expect(Math.max(...contagens)).toBe(TUFOS_MAX);

    // Vizinhas de linha diferem no máximo em 3 tufos: é ruído de baixa
    // frequência (moita), não um sorteio independente por célula (xadrez).
    let maiorSalto = 0;
    for (let y = 0; y < altura; y++) {
      for (let x = 0; x + 1 < largura; x++) {
        const a = conta.get(y * largura + x) ?? 0;
        const b = conta.get(y * largura + x + 1) ?? 0;
        maiorSalto = Math.max(maiorSalto, Math.abs(a - b));
      }
    }
    expect(maiorSalto).toBeLessThanOrEqual(3);

    // Moita é mais alta: a escala média das células densas vence a das ralas.
    const media = (v: number[]) => v.reduce((soma, x) => soma + x, 0) / Math.max(1, v.length);
    const escalaMedia = (densa: (n: number) => boolean) =>
      media(
        [...conta.entries()]
          .filter(([, n]) => densa(n))
          .map(([k, n]) => (somaEscala.get(k) ?? 0) / n)
      );
    const densas = escalaMedia((n) => n >= 15);
    const ralas = escalaMedia((n) => n <= 10);
    expect(densas).toBeGreaterThan(ralas);
  });

  it('respeita o orçamento espaçando os tufos (não corta o fim do mapa)', () => {
    const m = mascaraGrama(mapaGrande());
    const cheio = semearTufos(m, LARGURA, ALTURA, { ...PADRAO_GRAMA, limite: TETO_TUFOS });
    const curto = semearTufos(m, LARGURA, ALTURA, { ...PADRAO_GRAMA, limite: 50 });
    expect(curto.length).toBe(50);
    expect(cheio.length).toBeGreaterThan(50);
    // O espaçamento pega o mapa inteiro: os tufos que sobraram não ficam todos
    // no começo (comparar a linha média das duas listas).
    const mediaZ = (l: typeof cheio) => l.reduce((s, t) => s + t.z, 0) / Math.max(1, l.length);
    expect(Math.abs(mediaZ(curto) - mediaZ(cheio))).toBeLessThan(2);
    // por_celula 0 desliga sem quebrar.
    expect(semearTufos(m, LARGURA, ALTURA, { ...PADRAO_GRAMA, por_celula: 0 })).toEqual([]);
  });

  it('usa o canto do chão (origem) e cai na reserva quando ele falta', () => {
    const m = mascaraGrama([',,,,']);
    const base = semearTufos(m, 4, 1, { por_celula: 1 });
    const deslocado = semearTufos(m, 4, 1, { por_celula: 1, origem: [0, 0] });
    expect(base[0].x).toBeGreaterThanOrEqual(X0);
    expect(deslocado[0].x).toBeGreaterThanOrEqual(0);
    expect(deslocado[0].x).toBeLessThan(4);
    expect(deslocado[0].x - base[0].x).toBeCloseTo(-X0, 6);
  });
});

describe('vegetação — flores', () => {
  it('só nascem na grama, com cor 0..2 e lista determinística', () => {
    const celulas = mapaGrande();
    const m = mascaraGrama(celulas);
    const a = semearFlores(m, LARGURA, ALTURA, PADRAO_FLOR);
    const b = semearFlores(m, LARGURA, ALTURA, PADRAO_FLOR);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(0);
    expect(a.length).toBeLessThanOrEqual(TETO_FLORES);
    // ~12% das células de grama, com folga de sorteio.
    const grama = contarGrama(celulas);
    expect(a.length).toBeGreaterThan(grama * 0.05);
    expect(a.length).toBeLessThan(grama * 0.2);

    for (const f of a) {
      expect(Number.isFinite(f.x)).toBe(true);
      expect(Number.isFinite(f.z)).toBe(true);
      expect(Number.isFinite(f.giro)).toBe(true);
      expect(Number.isFinite(f.escala)).toBe(true);
      const cx = Math.floor(f.x - X0);
      const cz = Math.floor(f.z - Z0);
      expect(cx).toBeGreaterThanOrEqual(0);
      expect(cz).toBeGreaterThanOrEqual(0);
      expect(cx).toBeLessThan(LARGURA);
      expect(cz).toBeLessThan(ALTURA);
      expect(celulas[cz][cx]).toBe(',');
      expect(Number.isInteger(f.cor)).toBe(true);
      expect(f.cor).toBeGreaterThanOrEqual(0);
      expect(f.cor).toBeLessThanOrEqual(2);
    }
  });

  it('por_celula 0,1 desliga; 1 abre uma flor em cada célula de grama', () => {
    const m = mascaraGrama([',,~,', ',,,#']);
    expect(semearFlores(m, 4, 2, { por_celula: 0 })).toEqual([]);
    const todas = semearFlores(m, 4, 2, { por_celula: 1, cores: [[1, 0, 0]] });
    // A grade tem 6 células de grama (',,~,' e ',,,#' → 3 + 3).
    expect(todas.length).toBe(6);
    for (const f of todas) expect(f.cor).toBe(0);
    // Com uma cor só, o índice nunca passa de 0 — nada de fora da paleta.
    expect(semearFlores(m, 4, 2, { por_celula: 1, cores: [[1, 0, 0], [0, 1, 0]] }).every((f) => f.cor <= 1)).toBe(true);
  });
});

describe('vegetação — reserva e robustez', () => {
  it('config vazia cai na reserva, e a reserva repete o JSON', () => {
    expect(lerGrama({})).toEqual(PADRAO_GRAMA);
    expect(lerGrama(null)).toEqual(PADRAO_GRAMA);
    expect(lerGrama(undefined)).toEqual(PADRAO_GRAMA);
    expect(lerFlor({})).toEqual(PADRAO_FLOR);
    expect(lerFlor(null)).toEqual(PADRAO_FLOR);

    // Os campos do JSON batem com a reserva do código (uma verdade só).
    expect(PADRAO_GRAMA.por_celula).toBe(JSON_GRAMA.por_celula);
    expect(PADRAO_GRAMA.altura).toEqual(JSON_GRAMA.altura);
    expect(PADRAO_GRAMA.largura).toBe(JSON_GRAMA.largura);
    expect(PADRAO_GRAMA.abre).toBe(JSON_GRAMA.abre);
    expect(PADRAO_GRAMA.neve_encurta).toBe(JSON_GRAMA.neve_encurta);
    expect(PADRAO_GRAMA.molhado_escurece).toBe(JSON_GRAMA.molhado_escurece);
    expect(PADRAO_GRAMA.vento).toBe(JSON_GRAMA.vento);
    expect(PADRAO_GRAMA.cores).toEqual(JSON_GRAMA.cores);
    expect(PADRAO_FLOR.por_celula).toBe(JSON_FLOR.por_celula);
    expect(PADRAO_FLOR.tamanho).toBe(JSON_FLOR.tamanho);
    expect(PADRAO_FLOR.cores).toEqual(JSON_FLOR.cores);
    // O canto e o teto não estão no JSON: são do desenho, com reserva.
    expect(PADRAO_GRAMA.origem).toEqual([X0, Z0]);
    expect(PADRAO_GRAMA.limite).toBe(TETO_TUFOS);
    expect(PADRAO_FLOR.limite).toBe(TETO_FLORES);
  });

  it('config inválida não produz NaN nem número fora de faixa', () => {
    const ruim = lerGrama({
      visual: {
        grama: {
          por_celula: NaN,
          altura: [0.9, 0.1],
          largura: -3,
          abre: 9,
          neve_encurta: -1,
          molhado_escurece: Infinity,
          vento: 42,
          cores: 'nada',
        },
        flores: { por_celula: 5, tamanho: -1, cores: [] },
      },
    });
    for (const v of [ruim.por_celula, ruim.largura, ruim.abre, ruim.neve_encurta, ruim.molhado_escurece, ruim.vento, ...ruim.altura]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(ruim.por_celula).toBe(PADRAO_GRAMA.por_celula);
    expect(ruim.altura).toEqual(PADRAO_GRAMA.altura);
    expect(ruim.largura).toBe(PADRAO_GRAMA.largura);
    expect(ruim.cores).toEqual(PADRAO_GRAMA.cores);
    expect(ruim.cores.length).toBe(4);
    const flores = lerFlor({ visual: { flores: { por_celula: 5, tamanho: -1, cores: [] } } });
    expect(flores.por_celula).toBe(1); // 5 é aparado para "sempre", não descartado
    expect(flores.tamanho).toBe(PADRAO_FLOR.tamanho);
    expect(flores.cores.length).toBe(PADRAO_FLOR.cores.length);
    // E o semeio com essa config sai finito, sem tufo perdido.
    const m = mascaraGrama(mapaGrande());
    for (const t of semearTufos(m, LARGURA, ALTURA, ruim)) {
      expect(Number.isFinite(t.x) && Number.isFinite(t.z) && Number.isFinite(t.escala)).toBe(true);
    }
  });

  it('criarGrama liga a máscara no chão e começa na primavera', () => {
    const celulas = mapaGrande(12, 8);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(mat, superficieJson);
    const grama = criarGrama(celulas, chao.uniforms, superficieJson);

    // A textura da máscara é R8 8×12, Nearest e sem flip (a linha do topo do
    // mapa é a linha 0 da textura, como o splat).
    const tex = grama.mascara;
    expect(tex).toBeInstanceOf(THREE.DataTexture);
    expect(tex.image.width).toBe(8);
    expect(tex.image.height).toBe(12);
    expect(tex.format).toBe(THREE.RedFormat);
    expect(tex.type).toBe(THREE.UnsignedByteType);
    expect(tex.flipY).toBe(false);
    expect(tex.magFilter).toBe(THREE.NearestFilter);
    expect(tex.minFilter).toBe(THREE.NearestFilter);
    // 8 bytes por linha: alinhamento 1, senão o WebGL completa a linha.
    expect(tex.unpackAlignment).toBe(1);
    // O chão recebe a MESMA textura (mesmo objeto), não uma cópia.
    expect(chao.uniforms.tMascaraGrama.value).toBe(tex);
    // Splat e detalhe também são os mesmos objetos: a grama vê o upload do chão.
    expect(grama.uniforms.tSplat).toBe(chao.uniforms.tSplat);
    expect(grama.uniforms.tDetalhe).toBe(chao.uniforms.tDetalhe);

    // Começa na primavera: flor aberta e cores da estação 0.
    expect(grama.uniforms.uFlor.value).toBe(1);
    expect((grama.uniforms.uGramaA.value as THREE.Vector3).toArray()).toEqual(JSON_GRAMA.cores[0][0]);
    // Outono: fecha a flor e troca a paleta.
    grama.atualizar(2, null);
    expect(grama.uniforms.uFlor.value).toBe(0);
    expect((grama.uniforms.uGramaA.value as THREE.Vector3).toArray()).toEqual(JSON_GRAMA.cores[2][0]);
    // Primavera com neve no ar não abre flor; sem neve, abre.
    grama.atualizar(0, { neve: 0.4 } as never);
    expect(grama.uniforms.uFlor.value).toBe(0);
    grama.atualizar(0, { neve: 0 } as never);
    expect(grama.uniforms.uFlor.value).toBe(1);

    // O patch do chão aprendeu a máscara: a terra da pegada é multiplicada por
    // `(1 - grama)`, então na grama a pisada não vira barro.
    const mat2 = new THREE.MeshLambertMaterial({ vertexColors: true });
    criarChao(mat2, superficieJson);
    const shader: ShaderFalso = {
      uniforms: {},
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
    };
    mat2.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain('tMascaraGrama');
    expect(shader.fragmentShader).toContain('(1.0 - grama)');
    // E a trilha na neve continua fora do portão da grama.
    expect(shader.fragmentShader).toContain('pisadoChao * trilhaNeve');
  });
});
