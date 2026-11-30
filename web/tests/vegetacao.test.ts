import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CARTOES_MAX,
  CARTOES_MIN,
  JITTER_MAX,
  JITTER_MIN,
  PADRAO_FLOR,
  PADRAO_GRAMA,
  lerFlor,
  lerGrama,
  mascaraGrama,
  medidasDe,
  semearCartoes,
  semearFlores,
  semearTufos,
  TETO_CARTOES,
  TETO_FLORES,
  TETO_TUFOS,
  TUFOS_MAX,
  TUFOS_MIN,
} from '../src/sim/vegetacao';
import { ALTURA, LARGURA, X0, Z0 } from '../src/sim/natureza';
import { criarChao } from '../src/chao_view';
import { criarGrama, geometriaCartao, geometriaCerdas } from '../src/grama_view';
import {
  CARTAO_LADO,
  CARTAO_LAMINAS,
  CARTAO_LAMINAS_MAX,
  CARTAO_LAMINAS_MIN,
  texturaCartao,
} from '../src/grama_textura';
import superficieJson from '../src/data/superficie.json';

/**
 * A grama volumétrica tem duas metades: a lista de tufos/cartões/flores
 * (`sim/vegetacao.ts`, aqui) e o patch de shader (`grama_view.ts`, provado no
 * navegador). Estes testes provam o que é CONTA: máscara, semeio determinístico,
 * limites do mapa, a silhueta da textura e a reserva do código batendo com o
 * JSON.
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
  cartoes: number;
  altura: number[];
  largura: number;
  cartao_largura: number;
  cartao_altura: number;
  escala_cartao: number;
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

describe('vegetação — carpete de cartões', () => {
  /** Grade grande com ~90% de grama (a proporção do mapa real: 2 578 de 2 852). */
  function mapaQuaseCheio(): string[] {
    const linhas: string[] = [];
    for (let y = 0; y < ALTURA; y++) {
      let linha = '';
      for (let x = 0; x < LARGURA; x++) linha += (x * 7 + y * 3) % 10 < 9 ? ',' : '~';
      linhas.push(linha);
    }
    return linhas;
  }

  it('é determinístico e não muda de ordem entre chamadas', () => {
    const m = mascaraGrama(mapaGrande());
    const a = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA);
    const b = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA);
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  it('semeia dentro da célula de grama, com altura e escala variáveis', () => {
    const celulas = mapaGrande();
    const m = mascaraGrama(celulas);
    // ~34 mil cartões: o laço conta os defeitos e o teste cobra os totais (um
    // `expect` por instância levava 3 s e estourava o tempo do arquivo).
    let foraDaGrama = 0;
    let foraDaCelula = 0;
    let giroRuim = 0;
    let escalaRuim = 0;
    let alturaRuim = 0;
    let naoFinito = 0;
    let minAltura = Infinity;
    let maxAltura = -Infinity;
    const cartoes = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA);
    for (const c of cartoes) {
      if (!Number.isFinite(c.x) || !Number.isFinite(c.z) || !Number.isFinite(c.giro) || !Number.isFinite(c.escala) || !Number.isFinite(c.altura)) {
        naoFinito++;
        continue;
      }
      if (c.giro < 0 || c.giro > Math.PI * 2) giroRuim++;
      if (c.escala < 0.78 || c.escala > 1.28) escalaRuim++;
      // Altura própria por instância: o carpete não é um tapete de altura única.
      if (c.altura < 0.7 || c.altura > 1.25) alturaRuim++;
      minAltura = Math.min(minAltura, c.altura);
      maxAltura = Math.max(maxAltura, c.altura);
      const cx = Math.floor(c.x - X0);
      const cz = Math.floor(c.z - Z0);
      if (cx < 0 || cz < 0 || cx >= LARGURA || cz >= ALTURA) {
        foraDaCelula++;
        continue;
      }
      // Só na grama — água, rocha, areia e trilha continuam sem carpete.
      if (celulas[cz][cx] !== ',' || m[cz * LARGURA + cx] !== 255) foraDaGrama++;
      const jx = c.x - (X0 + cx);
      const jz = c.z - (Z0 + cz);
      if (jx < JITTER_MIN - 1e-9 || jx > JITTER_MAX + 1e-9 || jz < JITTER_MIN - 1e-9 || jz > JITTER_MAX + 1e-9) foraDaCelula++;
    }
    expect(cartoes.length).toBeGreaterThan(1000);
    expect(naoFinito).toBe(0);
    expect(giroRuim).toBe(0);
    expect(escalaRuim).toBe(0);
    expect(alturaRuim).toBe(0);
    expect(foraDaGrama).toBe(0);
    expect(foraDaCelula).toBe(0);
    // A altura varia de verdade dentro da faixa (não é um valor único).
    expect(maxAltura - minAltura).toBeGreaterThan(0.3);
  });

  it('fecha o piso: média ≥ 20 tufos por célula somando cerda e carpete', () => {
    const celulas = mapaGrande();
    const m = mascaraGrama(celulas);
    const grama = contarGrama(celulas);
    const tufos = semearTufos(m, LARGURA, ALTURA, PADRAO_GRAMA);
    const cartoes = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA);
    // O pedido do operador: >10× a cobertura de antes. O cartão é largo (~1 m)
    // e o tufo é fino (7 cm), então 20 cartões por célula valem por centenas de
    // lâminas finas. A conta de TUFOS por célula é o piso do orçamento.
    expect((tufos.length + cartoes.length) / grama).toBeGreaterThanOrEqual(20);

    const porCelula = new Map<number, number>();
    for (const c of cartoes) {
      const k = Math.floor(c.z - Z0) * LARGURA + Math.floor(c.x - X0);
      porCelula.set(k, (porCelula.get(k) ?? 0) + 1);
    }
    expect(porCelula.size).toBe(grama);
    for (const n of porCelula.values()) {
      expect(n).toBeGreaterThanOrEqual(CARTOES_MIN);
      expect(n).toBeLessThanOrEqual(CARTOES_MAX);
    }
  });

  it('respeita o teto de cartões espaçando (não corta o mapa)', () => {
    const m = mascaraGrama(mapaGrande());
    const cheio = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA);
    const curto = semearCartoes(m, LARGURA, ALTURA, { ...PADRAO_GRAMA, limite_cartoes: 80 });
    expect(curto.length).toBe(80);
    expect(cheio.length).toBeGreaterThan(80);
    const mediaZ = (l: typeof cheio) => l.reduce((s, c) => s + c.z, 0) / Math.max(1, l.length);
    expect(Math.abs(mediaZ(curto) - mediaZ(cheio))).toBeLessThan(2);
    // `cartoes: 0` desliga o carpete sem quebrar o resto.
    expect(semearCartoes(m, LARGURA, ALTURA, { ...PADRAO_GRAMA, cartoes: 0 })).toEqual([]);
  });

  it('cabe no orçamento de ~700 mil triângulos e ~1,1 milhão de vértices', () => {
    // 9 triângulos por tufo de cerda (3 lâminas de 2 segmentos), 4 por cartão,
    // 6 por flor; 15 vértices por tufo e 8 por cartão (cartão indexado).
    const celulas = mapaQuaseCheio();
    const m = mascaraGrama(celulas);
    const tufos = semearTufos(m, LARGURA, ALTURA, PADRAO_GRAMA).length;
    const cartoes = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA).length;
    const flores = semearFlores(m, LARGURA, ALTURA, PADRAO_FLOR).length;
    const triangulos = tufos * 9 + cartoes * 4 + flores * 6;
    const vertices = tufos * 15 + cartoes * 8 + flores * 18;
    expect(triangulos).toBeLessThanOrEqual(700_000);
    expect(triangulos).toBeGreaterThan(300_000);
    expect(vertices).toBeLessThanOrEqual(1_100_000);
    // Um único mapa de 46×62 não encosta nos tetos (o espaçamento não dispara).
    expect(tufos).toBeLessThanOrEqual(TETO_TUFOS);
    expect(cartoes).toBeLessThanOrEqual(TETO_CARTOES);
  });
});

describe('grama — textura do cartão (silhueta gerada em código)', () => {
  const tex = texturaCartao();
  const alfa = (x: number, y: number) => tex.dados[(y * CARTAO_LADO + x) * 4 + 3];

  it('é RGBA 128×128 determinística e sem alfa no fundo', () => {
    expect(tex.lado).toBe(CARTAO_LADO);
    expect(tex.dados.length).toBe(CARTAO_LADO * CARTAO_LADO * 4);
    const deNovo = texturaCartao();
    expect(Array.from(deNovo.dados)).toEqual(Array.from(tex.dados));
    // Nada de retângulo: boa parte do cartão é vazia.
    let opacos = 0;
    for (let i = 3; i < tex.dados.length; i += 4) if (tex.dados[i] > 0) opacos++;
    expect(opacos / (CARTAO_LADO * CARTAO_LADO)).toBeLessThan(0.8);
    expect(opacos / (CARTAO_LADO * CARTAO_LADO)).toBeGreaterThan(0.25);
  });

  it('tem 8–12 lâminas curvas de larguras e alturas diferentes', () => {
    expect(tex.laminas.length).toBe(CARTAO_LAMINAS);
    expect(tex.laminas.length).toBeGreaterThanOrEqual(CARTAO_LAMINAS_MIN);
    expect(tex.laminas.length).toBeLessThanOrEqual(CARTAO_LAMINAS_MAX);
    const larguras = tex.laminas.map((l) => l.largura);
    const alturas = tex.laminas.map((l) => l.altura);
    const vergas = tex.laminas.map((l) => l.verga);
    expect(Math.max(...larguras) - Math.min(...larguras)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...alturas) - Math.min(...alturas)).toBeGreaterThan(10);
    // Curva de verdade: alguma lâmina verga bem para o lado.
    expect(Math.max(...vergas.map(Math.abs))).toBeGreaterThan(4);
    // Nenhuma lâmina é cortada pela borda da textura.
    for (const l of tex.laminas) {
      expect(l.x).toBeGreaterThan(l.largura);
      expect(l.x).toBeLessThan(CARTAO_LADO - l.largura);
    }
  });

  it('tem alfa na base e zero nos quatro cantos', () => {
    // A linha 0 é a BASE do cartão (flipY = false, uv.y = 0): é ela que encosta
    // no chão — se fosse vazia, a grama flutuaria.
    let base = 0;
    for (let x = 0; x < CARTAO_LADO; x++) if (alfa(x, 0) > 0) base++;
    expect(base).toBeGreaterThan(20);
    // E o topo do cartão tem lâminas mais finas que a base (afila).
    let topo = 0;
    for (let x = 0; x < CARTAO_LADO; x++) if (alfa(x, CARTAO_LADO - 1) > 0) topo++;
    expect(topo).toBeLessThan(base);
    expect(alfa(0, 0)).toBe(0);
    expect(alfa(CARTAO_LADO - 1, 0)).toBe(0);
    expect(alfa(0, CARTAO_LADO - 1)).toBe(0);
    expect(alfa(CARTAO_LADO - 1, CARTAO_LADO - 1)).toBe(0);
    // Cor quase neutra: o matiz vem da estação, não da textura. A amostra é da
    // PONTA da lâmina mais alta (a base é escura de propósito desde o
    // sombreamento gravado em 2026-11-30).
    const alta = tex.laminas.reduce((a, b) => (a.altura > b.altura ? a : b));
    const t = 0.92;
    const ky = Math.round(alta.altura * t);
    const kx = Math.round(alta.x + alta.verga * t * t);
    const k = (ky * CARTAO_LADO + kx) * 4;
    expect(tex.dados[k + 3]).toBe(255);
    expect(tex.dados[k]).toBeGreaterThan(150);
    expect(Math.abs(tex.dados[k] - tex.dados[k + 2])).toBeLessThan(40);
  });
});

describe('grama — geometria orgânica', () => {
  it('a cerda é uma lâmina curva em leque: base larga, ponta fina, verga lateral', () => {
    const g = geometriaCerdas(0.07);
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    // 3 lâminas × 5 vértices (base esq/dir, meio esq/dir, ponta) e 9 triângulos.
    expect(pos.count).toBe(15);
    expect(g.getIndex()!.count).toBe(27);
    const xyz = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)] as [number, number, number];
    for (let l = 0; l < 3; l++) {
      const b = l * 5;
      const [x0, y0, z0] = xyz(b);
      const [x1, , z1] = xyz(b + 1);
      const [x2, y2, z2] = xyz(b + 2);
      const [x3, , z3] = xyz(b + 3);
      const [x4, y4, z4] = xyz(b + 4);
      const larguraBase = Math.hypot(x1 - x0, z1 - z0);
      const larguraMeio = Math.hypot(x3 - x2, z3 - z2);
      // Base mais larga que o meio, e a ponta é um ponto.
      expect(larguraBase).toBeGreaterThan(larguraMeio);
      expect(larguraMeio).toBeGreaterThan(0);
      // Curva: a ponta NÃO está em cima do centro da base (havia um triângulo
      // reto antes — o operador recusou).
      const centroBase: [number, number] = [(x0 + x1) / 2, (z0 + z1) / 2];
      expect(Math.hypot(x4 - centroBase[0], z4 - centroBase[1])).toBeGreaterThan(0.01);
      // E o "joelho" está ATRÁS da reta base→ponta: a verga é quadrática
      // (nasce reta e curva para a ponta), não uma lâmina reta inclinada.
      const t = 0.48;
      const reta: [number, number] = [
        centroBase[0] + (x4 - centroBase[0]) * t,
        centroBase[1] + (z4 - centroBase[1]) * t,
      ];
      const meio: [number, number] = [(x2 + x3) / 2, (z2 + z3) / 2];
      const desvio = Math.hypot(meio[0] - reta[0], meio[1] - reta[1]);
      expect(desvio).toBeGreaterThan(0.004);
      // O joelho fica mais PERTO da base que a reta (é a curva, não um cotovelo).
      expect(Math.hypot(meio[0] - centroBase[0], meio[1] - centroBase[1])).toBeLessThan(
        Math.hypot(reta[0] - centroBase[0], reta[1] - centroBase[1])
      );
      // Alturas diferentes por lâmina dentro do MESMO tufo (uv.y 0→1).
      expect(y0).toBeCloseTo(0, 6);
      expect(y2).toBeCloseTo(y4 * t, 6);
      expect(uv.getY(b)).toBe(0);
      expect(uv.getY(b + 4)).toBe(1);
    }
    // As três pontas apontam para lados diferentes (o leque não é uma estrela).
    const pontas = [4, 9, 14].map((i) => xyz(i));
    expect(Math.hypot(pontas[0][0] - pontas[1][0], pontas[0][2] - pontas[1][2])).toBeGreaterThan(0.02);
    expect(Math.hypot(pontas[1][0] - pontas[2][0], pontas[1][2] - pontas[2][2])).toBeGreaterThan(0.02);
  });

  it('o cartão são dois quadrados cruzados e inclinados (cobre de cima)', () => {
    const g = geometriaCartao();
    const pos = g.getAttribute('position');
    expect(pos.count).toBe(8);
    expect(g.getIndex()!.count).toBe(12); // 4 triângulos
    const xyz = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)] as [number, number, number];
    const base = xyz(0)[1];
    expect(base).toBe(0);
    const topoA = xyz(2);
    const topoB = xyz(6);
    // O topo é mais baixo que 1 (o cartão deitou) e anda para o lado: é a
    // inclinação que faz o cartão cobrir o chão visto de 60°.
    expect(topoA[1]).toBeLessThan(1);
    expect(topoA[1]).toBeGreaterThan(0.9);
    expect(Math.abs(topoA[2])).toBeGreaterThan(0.2);
    expect(Math.abs(topoB[0])).toBeGreaterThan(0.2);
    // Os dois quadrados usam eixos diferentes (cruzados a 90°).
    expect(Math.abs(topoA[0])).toBeCloseTo(0.5, 6);
    expect(Math.abs(topoB[2])).toBeCloseTo(0.5, 6);
    const uv = g.getAttribute('uv');
    expect(uv.getY(0)).toBe(0);
    expect(uv.getY(2)).toBe(1);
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
    expect(PADRAO_GRAMA.cartoes).toBe(JSON_GRAMA.cartoes);
    expect(PADRAO_GRAMA.altura).toEqual(JSON_GRAMA.altura);
    expect(PADRAO_GRAMA.largura).toBe(JSON_GRAMA.largura);
    expect(PADRAO_GRAMA.cartao_largura).toBe(JSON_GRAMA.cartao_largura);
    expect(PADRAO_GRAMA.cartao_altura).toBe(JSON_GRAMA.cartao_altura);
    expect(PADRAO_GRAMA.escala_cartao).toBe(JSON_GRAMA.escala_cartao);
    expect(PADRAO_GRAMA.abre).toBe(JSON_GRAMA.abre);
    expect(PADRAO_GRAMA.neve_encurta).toBe(JSON_GRAMA.neve_encurta);
    expect(PADRAO_GRAMA.molhado_escurece).toBe(JSON_GRAMA.molhado_escurece);
    expect(PADRAO_GRAMA.vento).toBe(JSON_GRAMA.vento);
    expect(PADRAO_GRAMA.cores).toEqual(JSON_GRAMA.cores);
    expect(PADRAO_FLOR.por_celula).toBe(JSON_FLOR.por_celula);
    expect(PADRAO_FLOR.tamanho).toBe(JSON_FLOR.tamanho);
    expect(PADRAO_FLOR.cores).toEqual(JSON_FLOR.cores);
    // O canto e os tetos não estão no JSON: são do desenho, com reserva.
    expect(PADRAO_GRAMA.origem).toEqual([X0, Z0]);
    expect(PADRAO_GRAMA.limite).toBe(TETO_TUFOS);
    expect(PADRAO_GRAMA.limite_cartoes).toBe(TETO_CARTOES);
    expect(PADRAO_FLOR.limite).toBe(TETO_FLORES);
  });

  it('config inválida não produz NaN nem número fora de faixa', () => {
    const ruim = lerGrama({
      visual: {
        grama: {
          por_celula: NaN,
          cartoes: NaN,
          altura: [0.9, 0.1],
          largura: -3,
          cartao_largura: -1,
          cartao_altura: 99,
          escala_cartao: Infinity,
          abre: 9,
          neve_encurta: -1,
          molhado_escurece: Infinity,
          vento: 42,
          cores: 'nada',
        },
        flores: { por_celula: 5, tamanho: -1, cores: [] },
      },
    });
    for (const v of [
      ruim.por_celula,
      ruim.cartoes,
      ruim.largura,
      ruim.cartao_largura,
      ruim.cartao_altura,
      ruim.escala_cartao,
      ruim.abre,
      ruim.neve_encurta,
      ruim.molhado_escurece,
      ruim.vento,
      ...ruim.altura,
    ]) {
      expect(Number.isFinite(v)).toBe(true);
    }
    expect(ruim.por_celula).toBe(PADRAO_GRAMA.por_celula);
    expect(ruim.cartoes).toBe(PADRAO_GRAMA.cartoes);
    expect(ruim.altura).toEqual(PADRAO_GRAMA.altura);
    expect(ruim.largura).toBe(PADRAO_GRAMA.largura);
    expect(ruim.cartao_largura).toBe(PADRAO_GRAMA.cartao_largura);
    expect(ruim.cartao_altura).toBe(PADRAO_GRAMA.cartao_altura);
    expect(ruim.escala_cartao).toBe(PADRAO_GRAMA.escala_cartao);
    expect(ruim.cores).toEqual(PADRAO_GRAMA.cores);
    expect(ruim.cores.length).toBe(4);
    const flores = lerFlor({ visual: { flores: { por_celula: 5, tamanho: -1, cores: [] } } });
    expect(flores.por_celula).toBe(1); // 5 é aparado para "sempre", não descartado
    expect(flores.tamanho).toBe(PADRAO_FLOR.tamanho);
    expect(flores.cores.length).toBe(PADRAO_FLOR.cores.length);
    // E o semeio com essa config sai finito, sem tufo nem cartão perdido.
    const m = mascaraGrama(mapaGrande());
    for (const t of semearTufos(m, LARGURA, ALTURA, ruim)) {
      expect(Number.isFinite(t.x) && Number.isFinite(t.z) && Number.isFinite(t.escala)).toBe(true);
    }
    for (const c of semearCartoes(m, LARGURA, ALTURA, ruim)) {
      expect(Number.isFinite(c.x) && Number.isFinite(c.z) && Number.isFinite(c.altura)).toBe(true);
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

    // TRÊS camadas, três draw calls: carpete, cerdas e flores.
    expect(grama.mesh.children.map((c) => c.name)).toEqual(['cartoes', 'tufos', 'flores']);
    expect(grama.cartoes).toBeGreaterThan(0);
    expect(grama.tufos).toBeGreaterThan(0);
    const malhaCartoes = grama.mesh.children[0] as THREE.InstancedMesh;
    const malhaTufos = grama.mesh.children[1] as THREE.InstancedMesh;
    expect(malhaCartoes.count).toBe(grama.cartoes);
    expect(malhaTufos.count).toBe(grama.tufos);
    // Nada de culling por instância: a matriz é fixa e cobre o mapa inteiro.
    expect(malhaCartoes.frustumCulled).toBe(false);
    expect(malhaTufos.frustumCulled).toBe(false);

    // O cartão carrega a textura de lâminas gerada em código, com alphaTest
    // (sem `transparent`: nada de ordenar 52 mil instâncias por quadro).
    const matCartao = malhaCartoes.material as THREE.MeshLambertMaterial;
    expect(matCartao.map).toBeInstanceOf(THREE.DataTexture);
    const mapa = matCartao.map!;
    const img = mapa.image as { data: Uint8Array; width: number; height: number };
    expect(img.width).toBe(CARTAO_LADO);
    expect(img.height).toBe(CARTAO_LADO);
    expect(img.data.length).toBe(CARTAO_LADO * CARTAO_LADO * 4);
    expect(mapa.flipY).toBe(false);
    expect(mapa.generateMipmaps).toBe(true);
    expect(matCartao.alphaTest).toBeGreaterThan(0);
    expect(matCartao.transparent).toBe(false);

    // E os dois shaders compilam com a MESMA conta: normal para cima nos três
    // (senão metade dos cartões sai escura) e o teto de amostras de splat.
    const patch = (material: THREE.Material): ShaderFalso => {
      const shader: ShaderFalso = {
        uniforms: {},
        vertexShader: THREE.ShaderLib.lambert.vertexShader,
        fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
      };
      material.onBeforeCompile(shader as never, null as never);
      return shader;
    };
    const shCartao = patch(matCartao);
    const shCerda = patch(malhaTufos.material as THREE.Material);
    const shFlor = patch((grama.mesh.children[2] as THREE.InstancedMesh).material as THREE.Material);
    for (const sh of [shCartao, shCerda, shFlor]) {
      expect(sh.fragmentShader).toContain('normal = normalize(vNormalCima)');
      expect(sh.vertexShader).toContain('vec4(0.0, 1.0, 0.0, 0.0)');
    }
    const contaSplat = (s: string) => (s.match(/texture2D\(tSplat/g) ?? []).length;
    // Cartão: UMA amostra (8 vértices × ~52 mil instâncias). Cerda: três (base +
    // 2 do gradiente de A), que é o teto combinado e o que abre o caminho.
    expect(contaSplat(shCartao.vertexShader)).toBe(1);
    expect(contaSplat(shCerda.vertexShader)).toBe(3);
    expect(shCartao.vertexShader).toContain('uCartaoVento');
    expect(shCartao.vertexShader).toContain('cartaoPegada');
    expect(shCerda.vertexShader).toContain('uGramaAbre');
    // O matiz da estação multiplica a textura nas duas camadas.
    expect(shCartao.fragmentShader).toContain('uGramaA');
    expect(shCerda.fragmentShader).toContain('uGramaB');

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
