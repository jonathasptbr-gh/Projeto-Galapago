import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  alturaEm,
  bloqueioGrama,
  campoAgua,
  campoAltura,
  campoDensidade,
  campoInterior,
  distanciaAguaEm,
  MARGEM_AGUA,
  CARTOES_MIN,
  densidadeEm,
  ESCALA_CAMPO,
  fatorOrla,
  FRANJA,
  interiorEm,
  ORLA_ESCALA,
  ORLA_RAIO,
  PADRAO_FLOR,
  PADRAO_GRAMA,
  lerFlor,
  lerGrama,
  mascaraGrama,
  medidasDe,
  RAIO_BORDA,
  SEM_GRAMA,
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
import terrenosJson from '../src/data/terrenos.json';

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

/** Grade grande com ~90% de grama (a proporção do mapa real: 2 578 de 2 852). */
function mapaQuaseCheio(): string[] {
  const linhas: string[] = [];
  for (let y = 0; y < ALTURA; y++) {
    let linha = '';
    for (let x = 0; x < LARGURA; x++) {
      // A minoria tem água E terra fofa: a franja não nasce em água (nem em
      // areia/vau, agora bloqueados), mas nasce na terra fofa — é com ela que
      // se prova a orla.
      const fora = (x * 7 + y * 3) % 10;
      linha += fora < 9 ? ',' : (x + y) % 2 === 0 ? '~' : ':';
    }
    linhas.push(linha);
  }
  return linhas;
}

/** Desvio-padrão amostral — a prova de que a posição não está na grade. */
function desvioPadrao(vals: number[]): number {
  const media = vals.reduce((s, v) => s + v, 0) / Math.max(1, vals.length);
  const variancia = vals.reduce((s, v) => s + (v - media) * (v - media), 0) / Math.max(1, vals.length);
  return Math.sqrt(variancia);
}

/** Célula (cx,cz) de uma posição de mundo. */
function celulaDe(x: number, z: number): [number, number] {
  return [Math.floor(x - X0), Math.floor(z - Z0)];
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

  it('semeia ~12 tufos por célula no miolo, sem nada em água/rocha e com franja pequena', () => {
    const celulas = mapaQuaseCheio();
    const m = mascaraGrama(celulas);
    const grama = contarGrama(celulas);
    expect(JSON_GRAMA.por_celula as number).toBe(12);
    // O semeio usa o campo de borda: o miolo mantém a conta (≥ 10/célula) e a
    // orla perde, que é o que suaviza a fronteira.
    const tufos = semearTufos(m, LARGURA, ALTURA, PADRAO_GRAMA, { bloqueio: bloqueioGrama(celulas) });
    expect(tufos.length / grama).toBeGreaterThanOrEqual(10);
    expect(tufos.length).toBeLessThanOrEqual(TETO_TUFOS);

    let aguaRocha = 0;
    let foraDoMapa = 0;
    let franja = 0;
    let franjaLonge = 0;
    let naoFinito = 0;
    let giroRuim = 0;
    let escalaRuim = 0;
    const xs: number[] = [];
    const zs: number[] = [];
    for (const t of tufos) {
      if (!Number.isFinite(t.x) || !Number.isFinite(t.z) || !Number.isFinite(t.escala)) {
        naoFinito++;
        continue;
      }
      if (t.giro < 0 || t.giro > Math.PI * 2) giroRuim++;
      if (t.escala < 0.8 || t.escala > 1.25) escalaRuim++;
      xs.push(t.x % 1);
      zs.push(t.z % 1);
      const [cx, cz] = celulaDe(t.x, t.z);
      if (cx < 0 || cz < 0 || cx >= LARGURA || cz >= ALTURA) {
        foraDoMapa++;
        continue;
      }
      const simbolo = celulas[cz][cx];
      // Água e rocha continuam sem grama, nem como franja.
      if (simbolo === '~' || simbolo === '#') aguaRocha++;
      if (simbolo !== ',') {
        franja++;
        // A franja nasce a no máximo FRANJA célula de uma célula de grama.
        let perto = Infinity;
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const gx = cx + dx;
            const gz = cz + dz;
            if (gx < 0 || gz < 0 || gx >= LARGURA || gz >= ALTURA) continue;
            if (celulas[gz][gx] !== ',') continue;
            const ddx = Math.max(X0 + gx - t.x, 0, t.x - (X0 + gx + 1));
            const ddz = Math.max(Z0 + gz - t.z, 0, t.z - (Z0 + gz + 1));
            perto = Math.min(perto, Math.hypot(ddx, ddz));
          }
        }
        if (perto > Math.SQRT2 * FRANJA + 1e-6) franjaLonge++;
      }
    }
    expect(naoFinito).toBe(0);
    expect(giroRuim).toBe(0);
    expect(escalaRuim).toBe(0);
    expect(foraDoMapa).toBe(0);
    expect(aguaRocha).toBe(0);
    expect(franjaLonge).toBe(0);
    // A franja existe (é a orla que desmancha a linha) e é pequena.
    expect(franja).toBeGreaterThan(0);
    // No mapa real é ~0,3%; este sintético é o pior caso (borda toda em célula
    // alternada), e ainda assim a franja fica pequena.
    expect(franja / tufos.length).toBeLessThan(0.2);
    // Nada alinhado à grade: o desvio das posições fracionárias é de sorteio.
    expect(desvioPadrao(xs)).toBeGreaterThan(0.2);
    expect(desvioPadrao(zs)).toBeGreaterThan(0.2);
  });

  it('aglomera em moitas: a borda é de baixa frequência e a célula densa é a mais alta', () => {
    // Grade só de grama: o miolo tem densidade 1 e o que sobra é a moita.
    const celulas = Array.from({ length: 24 }, () => ','.repeat(30));
    const { largura, altura } = medidasDe(celulas);
    const m = mascaraGrama(celulas);
    const campo = campoDensidade(m, largura, altura);
    // Miolo: 1 em toda amostra a mais de 1 célula da borda do mapa.
    for (let cz = 2; cz < altura - 2; cz++) {
      for (let cx = 2; cx < largura - 2; cx++) {
        expect(densidadeEm(campo, X0 + cx + 0.5, Z0 + cz + 0.5)).toBeGreaterThan(0.99);
      }
    }

    const tufos = semearTufos(m, largura, altura, PADRAO_GRAMA);
    const conta = new Map<number, number>();
    const somaEscala = new Map<number, number>();
    for (const t of tufos) {
      const k = Math.floor(t.z - Z0) * largura + Math.floor(t.x - X0);
      conta.set(k, (conta.get(k) ?? 0) + 1);
      somaEscala.set(k, (somaEscala.get(k) ?? 0) + t.escala);
    }
    // O miolo tem a MÉDIA de antes (12/célula), agora com ruído de sorteio em
    // vez da contagem exata por célula — é a moita desfiada, não o xadrez.
    const contagens = [...conta.values()];
    const media = (v: number[]) => v.reduce((soma, x) => soma + x, 0) / Math.max(1, v.length);
    expect(media(contagens)).toBeGreaterThan(TUFOS_MIN);
    expect(media(contagens)).toBeLessThan(TUFOS_MAX);

    // Moita é mais alta: as células mais cheias têm escala média maior. (A
    // escala sai da densidade de baixa frequência — `densidadeDaCelula`.)
    const pares = [...conta.entries()].map(([k, n]) => ({ n, escala: (somaEscala.get(k) ?? 0) / n }));
    const ordenado = [...pares].sort((a, b) => a.n - b.n);
    const quarto = Math.floor(ordenado.length / 4);
    const ralas = media(ordenado.slice(0, quarto).map((p) => p.escala));
    const densas = media(ordenado.slice(-quarto).map((p) => p.escala));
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
    // Um gramado 6×6: o sorteio é da célula de MUNDO (2026-12-03), então a
    // origem muda as posições E o sorteio; o que se prova é que os tufos caem
    // no canto pedido (ou no da reserva, X0/Z0).
    const m = mascaraGrama(Array.from({ length: 6 }, () => ',,,,,,'));
    const base = semearTufos(m, 6, 6, { por_celula: 1 });
    const deslocado = semearTufos(m, 6, 6, { por_celula: 1, origem: [0, 0] });
    expect(base.length).toBeGreaterThan(0);
    expect(deslocado.length).toBeGreaterThan(0);
    for (const t of base) {
      expect(t.x).toBeGreaterThanOrEqual(X0);
      expect(t.x).toBeLessThan(X0 + 6);
      expect(t.z).toBeGreaterThanOrEqual(Z0);
      expect(t.z).toBeLessThan(Z0 + 6);
    }
    for (const t of deslocado) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.x).toBeLessThan(6);
      expect(t.z).toBeGreaterThanOrEqual(0);
      expect(t.z).toBeLessThan(6);
    }
  });

  it('a mesma célula de MUNDO dá a mesma grama em janelas diferentes (2026-12-03)', () => {
    // Duas janelas de grama sobrepostas: A cobre o mundo x 0..19, B cobre
    // 8..27. No miolo comum (longe da beira de cada janela, onde a franja e os
    // campos de borda dependem do que está fora), tufos, cartões e flores têm
    // de ser idênticos — antes o sorteio era sequencial pela janela e nada batia.
    const linhas = Array.from({ length: 12 }, () => ','.repeat(20));
    const m = mascaraGrama(linhas);
    const semear = (ox: number) => {
      const cfg = { origem: [ox, 0] as [number, number] };
      return {
        tufos: semearTufos(m, 20, 12, cfg),
        cartoes: semearCartoes(m, 20, 12, cfg),
        flores: semearFlores(m, 20, 12, { origem: [ox, 0], por_celula: 1 }),
      };
    };
    const a = semear(0);
    const b = semear(8);
    const miolo = (l: Array<{ x: number; z: number }>) =>
      l
        .filter((t) => t.x >= 12 && t.x < 16 && t.z >= 4 && t.z < 8)
        .map((t) => `${t.x.toFixed(5)},${t.z.toFixed(5)}`)
        .sort();
    for (const k of ['tufos', 'cartoes', 'flores'] as const) {
      const ma = miolo(a[k]);
      expect(ma.length).toBeGreaterThan(0);
      expect(miolo(b[k])).toEqual(ma);
    }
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
  it('é determinístico e não muda de ordem entre chamadas', () => {
    const m = mascaraGrama(mapaGrande());
    const a = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA);
    const b = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA);
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });

  it('semeia o carpete na grama e na franja (nunca em água/rocha), com altura e escala variáveis', () => {
    const celulas = mapaQuaseCheio();
    const m = mascaraGrama(celulas);
    // Dezenas de milhares de cartões: o laço conta os defeitos e o teste cobra
    // os totais (um `expect` por instância estourava o tempo do arquivo).
    let aguaRocha = 0;
    let foraDoMapa = 0;
    let giroRuim = 0;
    let escalaRuim = 0;
    let alturaRuim = 0;
    let naoFinito = 0;
    let franja = 0;
    let minAltura = Infinity;
    let maxAltura = -Infinity;
    const cartoes = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA, { bloqueio: bloqueioGrama(celulas) });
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
      const [cx, cz] = celulaDe(c.x, c.z);
      if (cx < 0 || cz < 0 || cx >= LARGURA || cz >= ALTURA) {
        foraDoMapa++;
        continue;
      }
      const simbolo = celulas[cz][cx];
      if (simbolo === '~' || simbolo === '#') aguaRocha++;
      if (simbolo !== ',') franja++;
    }
    expect(cartoes.length).toBeGreaterThan(1000);
    expect(naoFinito).toBe(0);
    expect(giroRuim).toBe(0);
    expect(escalaRuim).toBe(0);
    expect(alturaRuim).toBe(0);
    expect(foraDoMapa).toBe(0);
    expect(aguaRocha).toBe(0);
    expect(franja).toBeGreaterThan(0);
    // A franja agora é DENSA e feita de cartões pequenos: ela cobre até ~0,8
    // célula fora da máscara, porque é ali que a orla encolhe e se adensa. O
    // limite é generoso de propósito; o que importa é não invadir água/rocha.
    expect(franja / cartoes.length).toBeLessThan(0.2);
    // A altura varia de verdade dentro da faixa (não é um valor único).
    expect(maxAltura - minAltura).toBeGreaterThan(0.3);
  });

  it('fecha o piso: média ≥ 20 tufos por célula somando cerda e carpete', () => {
    const celulas = mapaQuaseCheio();
    const m = mascaraGrama(celulas);
    const grama = contarGrama(celulas);
    const tufos = semearTufos(m, LARGURA, ALTURA, PADRAO_GRAMA, { bloqueio: bloqueioGrama(celulas) });
    const cartoes = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA, { bloqueio: bloqueioGrama(celulas) });
    // O pedido do operador: >10× a cobertura de antes. O cartão é largo (~1 m)
    // e o tufo é fino (7 cm), então 20 cartões por célula valem por centenas de
    // lâminas finas. A conta de TUFOS por célula é o piso do orçamento.
    expect((tufos.length + cartoes.length) / grama).toBeGreaterThanOrEqual(20);

    // A borda não é mais uma contagem exata por célula: o carpete cobre quase
    // todas as células de grama, com a média da faixa antiga.
    const porCelula = new Map<number, number>();
    for (const c of cartoes) {
      const [cx, cz] = celulaDe(c.x, c.z);
      if (cx < 0 || cz < 0 || cx >= LARGURA || cz >= ALTURA || celulas[cz][cx] !== ',') continue;
      const k = cz * LARGURA + cx;
      porCelula.set(k, (porCelula.get(k) ?? 0) + 1);
    }
    expect(porCelula.size).toBeGreaterThan(grama * 0.95);
    const valores = [...porCelula.values()];
    const media = valores.reduce((soma, n) => soma + n, 0) / Math.max(1, valores.length);
    expect(media).toBeGreaterThanOrEqual(CARTOES_MIN);
    // A orla multiplica a contagem por 1/f²; a média do mapa inteiro sobe bem
    // acima da faixa do miolo (a célula do miolo continua com ~20).
    expect(media).toBeLessThanOrEqual(80);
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

  it('cabe no orçamento de ~820 mil triângulos e ~1,5 milhão de vértices', () => {
    // 9 triângulos por tufo de cerda (3 lâminas de 2 segmentos), 4 por cartão,
    // 6 por flor; 15 vértices por tufo e 8 por cartão (cartão indexado).
    const celulas = mapaQuaseCheio();
    const m = mascaraGrama(celulas);
    const tufos = semearTufos(m, LARGURA, ALTURA, PADRAO_GRAMA).length;
    const cartoes = semearCartoes(m, LARGURA, ALTURA, PADRAO_GRAMA).length;
    const flores = semearFlores(m, LARGURA, ALTURA, PADRAO_FLOR).length;
    const triangulos = tufos * 9 + cartoes * 4 + flores * 6;
    const vertices = tufos * 15 + cartoes * 8 + flores * 18;
    expect(triangulos).toBeLessThanOrEqual(820_000);
    expect(triangulos).toBeGreaterThan(300_000);
    expect(vertices).toBeLessThanOrEqual(1_500_000);
    // Um único mapa de 46×62 não encosta nos tetos (o espaçamento não dispara).
    expect(tufos).toBeLessThanOrEqual(TETO_TUFOS);
    expect(cartoes).toBeLessThanOrEqual(TETO_CARTOES);
  });
});

describe('vegetação — campo de borda', () => {
  /** 24×24: pedra nas colunas 0–5 e grama no resto (fronteira reta em x=6). */
  function mapaPedraEGrama(): string[] {
    const linhas: string[] = [];
    for (let y = 0; y < 24; y++) {
      let linha = '';
      for (let x = 0; x < 24; x++) linha += x < 6 ? '#' : ',';
      linhas.push(linha);
    }
    return linhas;
  }

  it('campo de densidade: 1 no miolo, 0 longe da grama e intermediário na fronteira (borda desfiada)', () => {
    const celulas = mapaPedraEGrama();
    const { largura, altura } = medidasDe(celulas);
    const m = mascaraGrama(celulas);
    const campo = campoDensidade(m, largura, altura);
    // Resolução 4× e determinismo: o mesmo mapa dá o mesmo campo, byte a byte.
    expect(campo.largura).toBe(largura * ESCALA_CAMPO);
    expect(campo.altura).toBe(altura * ESCALA_CAMPO);
    expect(campo.largura).toBe(largura * ESCALA_CAMPO);
    expect(campo.altura).toBe(altura * ESCALA_CAMPO);
    expect(campoDensidade(m, largura, altura).dados).toEqual(campo.dados);

    // Miolo: ~1 (a moita fica inteira).
    expect(densidadeEm(campo, X0 + 18.5, Z0 + 12.5)).toBeGreaterThan(0.99);
    // Bem dentro da pedra: 0.
    expect(densidadeEm(campo, X0 + 2.5, Z0 + 12.5)).toBe(0);
    // A transição tem a largura de RAIO_BORDA: a 1,6 célula da fronteira já é
    // 1 de um lado e 0 do outro (não é o degrau de 1 célula da máscara).
    expect(densidadeEm(campo, X0 + 6 + 2 * RAIO_BORDA + 0.1, Z0 + 12.5)).toBeGreaterThan(0.95);
    expect(densidadeEm(campo, X0 + 6 - 2 * RAIO_BORDA - 0.1, Z0 + 12.5)).toBe(0);

    // Fronteira: MUITAS amostras entre 0,2 e 0,8 — prova de borda suave.
    let intermediarias = 0;
    let total = 0;
    for (let z = 2; z < 22; z += 0.25) {
      for (let x = 5.5; x <= 7.25; x += 0.25) {
        const d = densidadeEm(campo, X0 + x, Z0 + z);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(1);
        total++;
        if (d >= 0.2 && d <= 0.8) intermediarias++;
      }
    }
    expect(intermediarias).toBeGreaterThan(total * 0.05);

    // …e desfiada: o ponto de corte (densidade 0,5) MUDA de linha para linha;
    // não é a reta x=6.
    const cortes: number[] = [];
    for (let z = 3; z < 21; z += 0.5) {
      let corte = 8;
      for (let x = 4.5; x <= 8; x += 0.25) {
        if (densidadeEm(campo, X0 + x, Z0 + z) > 0.5) {
          corte = x;
          break;
        }
      }
      cortes.push(corte);
    }
    expect(desvioPadrao(cortes)).toBeGreaterThan(0.05);
  });

  it('areia pura e vau ficam SEM grama (nem a franja entra)', () => {
    // areia (.) e vau (v) agora bloqueiam como água/rocha/trilha; grama e
    // terra continuam aceitando a orla.
    expect(Array.from(bloqueioGrama(['.', 'v']))).toEqual([255, 255]);
    expect(Array.from(bloqueioGrama(['.v', ',:']))).toEqual([255, 255, 0, 0]);
  });

  it('a grama é contida ANTES da água por MARGEM_AGUA célula', () => {
    // 20×20 de grama com uma coluna de água em x=10.
    const linhas: string[] = [];
    for (let y = 0; y < 20; y++) {
      linhas.push(Array.from({ length: 20 }, (_, x) => (x === 10 ? '~' : ',')).join(''));
    }
    const m = mascaraGrama(linhas);
    const campo = campoAgua(linhas);
    // Na água é 0; a 0,5 célula é 0,5; a 1 célula é ~1.
    expect(distanciaAguaEm(campo, X0 + 10.5, Z0 + 5.5)).toBe(0);
    expect(distanciaAguaEm(campo, X0 + 9.5, Z0 + 5.5)).toBeCloseTo(0.5, 5);
    expect(distanciaAguaEm(campo, X0 + 8.5, Z0 + 5.5)).toBeGreaterThan(MARGEM_AGUA);
    const tufos = semearTufos(m, 20, 20, PADRAO_GRAMA, {
      agua: campo,
      bloqueio: bloqueioGrama(linhas),
    });
    expect(tufos.length).toBeGreaterThan(0);
    for (const t of tufos) {
      // Nenhum tufo nasce antes da margem: a água começa em x=10 e a margem
      // fica em 9,4; a grama termina no barranco.
      expect(distanciaAguaEm(campo, t.x, t.z)).toBeGreaterThanOrEqual(MARGEM_AGUA - 1e-6);
    }
  });

  it('campo de profundidade: 0 na fronteira, 1 no miolo e 0 fora da grama', () => {
    const celulas = mapaPedraEGrama();
    const { largura, altura } = medidasDe(celulas);
    const m = mascaraGrama(celulas);
    const campo = campoInterior(m, largura, altura);
    expect(campo.largura).toBe(largura * ESCALA_CAMPO);
    // Determinístico.
    expect(campoInterior(m, largura, altura).dados).toEqual(campo.dados);
    // Na pedra (fora da grama) é 0.
    expect(interiorEm(campo, X0 + 2.5, Z0 + 12.5)).toBe(0);
    // Na fronteira (x=6) quase 0; ORLA_RAIO células para dentro, 1.
    expect(interiorEm(campo, X0 + 6.05, Z0 + 12.5)).toBeLessThan(0.1);
    expect(interiorEm(campo, X0 + 6 + ORLA_RAIO + 0.5, Z0 + 12.5)).toBeGreaterThan(0.95);
    // Bilinear e dentro de 0..1, inclusive fora do mapa.
    for (const px of [6.05, 6.5, 7, 8, 12]) {
      const a = interiorEm(campo, X0 + px, Z0 + 12.5);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(1);
    }
    expect(interiorEm(campo, X0 - 10, Z0 - 10)).toBe(0);
  });

  it('fatorOrla: 0,4 na fronteira, 1 no miolo, monótono e grampeado', () => {
    expect(ORLA_ESCALA).toBe(0.4);
    expect(fatorOrla(0)).toBeCloseTo(0.4, 6);
    expect(fatorOrla(1)).toBeCloseTo(1, 6);
    expect(fatorOrla(0.5)).toBeCloseTo(0.7, 6);
    expect(fatorOrla(-3)).toBeCloseTo(0.4, 6);
    expect(fatorOrla(7)).toBeCloseTo(1, 6);
    let anterior = 0;
    for (let d = 0; d <= 1.0001; d += 0.1) {
      const f = fatorOrla(d);
      expect(f).toBeGreaterThanOrEqual(anterior - 1e-9);
      anterior = f;
    }
  });

  it('a orla encolhe de verdade: semente da fronteira é menor que a do miolo', () => {
    const celulas = mapaPedraEGrama();
    const { largura, altura } = medidasDe(celulas);
    const m = mascaraGrama(celulas);
    const densidade = campoDensidade(m, largura, altura);
    const interior = campoInterior(m, largura, altura);
    const tufos = semearTufos(m, largura, altura, PADRAO_GRAMA, { densidade, interior });
    expect(tufos.length).toBeGreaterThan(0);
    const fronteira = tufos.filter((t) => t.x < X0 + 8.5);
    const miolo = tufos.filter((t) => t.x > X0 + 14);
    expect(fronteira.length).toBeGreaterThan(10);
    expect(miolo.length).toBeGreaterThan(10);
    const media = (l: typeof tufos) => l.reduce((s, t) => s + t.orla, 0) / l.length;
    expect(media(fronteira)).toBeLessThan(0.8);
    expect(media(miolo)).toBeGreaterThan(0.98);
    // Nenhum `orla` fora da faixa.
    for (const t of tufos) {
      expect(t.orla).toBeGreaterThanOrEqual(ORLA_ESCALA - 1e-9);
      expect(t.orla).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  it('grupo pequeno e isolado fica inteiro na escala da orla', () => {
    // Uma ilha 3×3 de grama no meio da pedra: nenhum ponto está a ORLA_RAIO
    // células da borda, então todos os tufos saem pequenos.
    const celulas: string[] = [];
    for (let y = 0; y < 24; y++) {
      let linha = '';
      for (let x = 0; x < 24; x++) linha += x >= 10 && x <= 12 && y >= 10 && y <= 12 ? ',' : '#';
      celulas.push(linha);
    }
    const m = mascaraGrama(celulas);
    const tufos = semearTufos(m, 24, 24, PADRAO_GRAMA);
    expect(tufos.length).toBeGreaterThan(0);
    for (const t of tufos) expect(t.orla).toBeLessThan(0.85);
    const cartoes = semearCartoes(m, 24, 24, PADRAO_GRAMA);
    for (const c of cartoes) expect(c.orla).toBeLessThan(0.85);
  });

  it('densidadeEm é bilinear: cresce entre amostras, fica em 0..1 e não estoura fora do mapa', () => {
    const celulas = mapaPedraEGrama();
    const { largura, altura } = medidasDe(celulas);
    const campo = campoDensidade(mascaraGrama(celulas), largura, altura);

    // Acha um par de amostras vizinhas que atravessa a borda (a < 0,45 < 0,55 < b).
    let par: [number, number, number, number] | null = null;
    for (let y = 0; y < campo.altura && !par; y++) {
      for (let x = 0; x + 1 < campo.largura; x++) {
        const a = campo.dados[y * campo.largura + x];
        const b = campo.dados[y * campo.largura + x + 1];
        if (a < 0.45 && b > 0.55) {
          par = [x, y, a, b];
          break;
        }
      }
    }
    expect(par).not.toBeNull();
    const [x, y, a, b] = par as [number, number, number, number];
    // No meio exato entre as duas amostras, o bilinear é a média (e fica ENTRE
    // elas — a densidade não salta de 0 para 1 na borda).
    const meio = densidadeEm(campo, X0 + (x + 0.5) / campo.escala, Z0 + y / campo.escala);
    expect(meio).toBeCloseTo((a + b) / 2, 6);
    expect(meio).toBeGreaterThan(a);
    expect(meio).toBeLessThan(b);
    // No ponto da amostra, devolve a própria amostra.
    expect(densidadeEm(campo, X0 + x / campo.escala, Z0 + y / campo.escala)).toBeCloseTo(a, 6);
    // Fora do mapa: repete a borda — finito e dentro de 0..1.
    for (const [px, pz] of [
      [X0 - 10, Z0 - 10],
      [X0 + 200, Z0 + 200],
    ]) {
      const d = densidadeEm(campo, px, pz);
      expect(Number.isFinite(d)).toBe(true);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThanOrEqual(1);
    }
  });
});
  it('não fecha corredor estreito: o miolo da trilha de 1 célula continua sem grama', () => {
    // 20×20 de grama com uma trilha de uma célula na linha 10. O campo é uma
    // rampa de DISTÂNCIA, não uma média simples: o miolo do corredor está a 0,5
    // célula da grama e a densidade cai a quase zero (uma média de máscara daria
    // ~2/3 e a trilha fecharia).
    const celulas: string[] = [];
    for (let y = 0; y < 20; y++) {
      celulas.push(y === 10 ? ','.repeat(9) + 'p' + ','.repeat(10) : ','.repeat(20));
    }
    const m = mascaraGrama(celulas);
    // Desde 2026-12-03 o ruído da borda é lido na amostra de MUNDO, então o
    // valor exato no miolo do corredor muda com o lugar. A prova é em vários
    // cantos: sempre bem abaixo do miolo da grama, e baixa em média (a rampa de
    // distância manda; uma média de máscara daria ~2/3 em todo lugar).
    const cantos: Array<[number, number]> = [
      [X0, Z0],
      [0, 0],
      [16, 16],
      [100, 37],
      [-64, 48],
      [7, -5],
      [33, 90],
      [-200, -12],
    ];
    let soma = 0;
    for (const [ox, oz] of cantos) {
      const c = campoDensidade(m, 20, 20, [ox, oz]);
      const corredor = densidadeEm(c, ox + 9.5, oz + 10.5);
      expect(corredor).toBeLessThan(0.75);
      expect(densidadeEm(c, ox + 3.5, oz + 10.5)).toBeGreaterThan(0.95);
      soma += corredor;
    }
    expect(soma / cantos.length).toBeLessThan(0.5);

    // E o semeio respeita: a trilha (símbolo `p`, bloqueado) não recebe nada,
    // enquanto a célula de grama do miolo continua cheia.
    const tufos = semearTufos(m, 20, 20, PADRAO_GRAMA, { bloqueio: bloqueioGrama(celulas) });
    let naTrilha = 0;
    let naGrama = 0;
    let noMioloDaTrilha = 0;
    for (const t of tufos) {
      const [cx, cz] = celulaDe(t.x, t.z);
      if (cz === 10 && cx === 9) {
        naTrilha++;
        if (Math.abs(t.x - (X0 + 9.5)) < 0.2) noMioloDaTrilha++;
      }
      if (cz === 10 && cx === 3) naGrama++;
    }
    // A trilha fica limpa (nem a franja entra); o miolo da grama continua cheio.
    expect(noMioloDaTrilha).toBe(0);
    expect(naTrilha).toBe(0);
    expect(naGrama).toBeGreaterThan(6);
  });


describe('vegetação — altura do plantio', () => {
  /**
   * Fatias ao longo de z: chão (0–2), rampa (3–4), planalto (5–14) e chão de
   * novo (15–19). A água fica num bloco 2×2 no canto do chão.
   */
  function mapaEmNiveis(): string[] {
    const linhas: string[] = [];
    for (let y = 0; y < 10; y++) {
      let linha = '';
      for (let x = 0; x < 20; x++) {
        // Grama | rampa | grama | planalto | grama: a franja da grama cai na
        // rampa e no planalto, e o campo tem os três níveis para conferir.
        linha += x < 5 ? ',' : x < 7 ? '/' : x < 14 ? ',' : x < 17 ? '^' : ',';
      }
      linhas.push(linha);
    }
    // Água num bloco 2×2 no canto da grama (sem plantio, sem NaN).
    linhas[1] = '~~' + linhas[1].slice(2);
    linhas[2] = '~~' + linhas[2].slice(2);
    return linhas;
  }

  it('campo de altura: chão 0, rampa 0,2, planalto 0,4 — água sem dado e sem NaN', () => {
    const celulas = mapaEmNiveis();
    const campo = campoAltura(celulas, terrenosJson);
    const altura = (x: number, z: number) => alturaEm(campo, X0 + x, Z0 + z);

    expect(altura(2.5, 4.5)).toBeCloseTo(0, 5); // chão
    expect(altura(6.0, 4.5)).toBeCloseTo(0.2, 1); // centro da rampa (nível 1,5)
    expect(altura(16.0, 4.5)).toBeCloseTo(0.4, 6); // miolo do planalto (nível 2)

    // O alisamento não inventa NaN nem sai dos níveis do mapa (0 a 0,4 aqui).
    let nan = 0;
    let fora = 0;
    for (const v of campo.dados) {
      if (!Number.isFinite(v)) nan++;
      if (v < -1e-6 || v > 0.4 + 1e-6) fora++;
    }
    expect(nan).toBe(0);
    expect(fora).toBe(0);

    // Água continua sem grama (bloqueio) e o campo não quebra ali.
    const bloqueio = bloqueioGrama(celulas);
    expect(bloqueio[1 * 20 + 0]).toBe(255);
    expect(bloqueio[1 * 20 + 1]).toBe(255);
    expect(Number.isFinite(altura(0.5, 1.5))).toBe(true);
    // Água, rocha e a trilha são os símbolos bloqueados (a franja não entra).
    expect(SEM_GRAMA.split('').sort().join('')).toBe('#.pv~');
    const soBloqueado = bloqueioGrama(['~,', '#p']);
    expect(Array.from(soBloqueado)).toEqual([255, 0, 255, 255]);

    // `yNivel1` desloca TODOS os níveis: é o world_gen, cujo chão é y=0,4.
    const gerado = campoAltura(celulas, terrenosJson, { yNivel1: 0.4 });
    expect(alturaEm(gerado, X0 + 2.5, Z0 + 4.5)).toBeCloseTo(0.4, 5);
    expect(alturaEm(gerado, X0 + 16.0, Z0 + 4.5)).toBeCloseTo(0.8, 5);
  });

  it('criarGrama leva a altura do campo para a MATRIZ da instância (não para o shader)', () => {
    const celulas = mapaEmNiveis();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(mat, superficieJson);
    const grama = criarGrama(celulas, chao.uniforms, superficieJson, undefined, {
      terrenos: terrenosJson,
    });
    // Os três `InstancedMesh` plantam no piso do campo, 2 cm afundados.
    const campo = campoAltura(celulas, terrenosJson);
    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const esc = new THREE.Vector3();
    let planalto = 0;
    let rampa = 0;
    let chaoPlano = 0;
    let matrizErrada = 0;
    for (const malha of [...grama.camadas.cartoes, ...grama.camadas.tufos, ...grama.camadas.flores]) {
      for (let i = 0; i < malha.count; i++) {
        malha.getMatrixAt(i, m4);
        m4.decompose(pos, quat, esc);
        const esperado = alturaEm(campo, pos.x, pos.z) - 0.02;
        if (Math.abs(pos.y - esperado) > 1e-4) matrizErrada++;
        if (pos.y > 0.3) planalto++;
        if (pos.y > 0.1 && pos.y < 0.3) rampa++;
        if (Math.abs(pos.y + 0.02) < 1e-4) chaoPlano++;
      }
    }
    // Toda matriz carrega o Y do campo (posição), e nada disso foi para o shader.
    expect(matrizErrada).toBe(0);
    // A grama do chão fica em −0,02; a FRANJA que cai na rampa e no planalto
    // plantou em 0,18 e 0,38 — não é tudo y=0.
    expect(chaoPlano).toBeGreaterThan(100);
    expect(rampa).toBeGreaterThan(0);
    expect(planalto).toBeGreaterThan(0);
    // A rampa cai ENTRE os dois (nível 1,5 = 0,2 menos os 2 cm).
    expect(alturaEm(campo, X0 + 6.0, Z0 + 4.5) - 0.02).toBeGreaterThan(0.1);
    expect(alturaEm(campo, X0 + 6.0, Z0 + 4.5) - 0.02).toBeLessThan(0.3);
  });

  it('sem legenda o campo é todo chão: a grama volta para perto de y=0 (reserva)', () => {
    const celulas = Array.from({ length: 8 }, () => ','.repeat(8));
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(mat, superficieJson);
    const grama = criarGrama(celulas, chao.uniforms, superficieJson);
    const m4 = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const esc = new THREE.Vector3();
    const malha = grama.camadas.tufos[0];
    let longeDeZero = 0;
    for (let i = 0; i < malha.count; i++) {
      malha.getMatrixAt(i, m4);
      m4.decompose(pos, quat, esc);
      if (Math.abs(pos.y + 0.02) > 1e-4) longeDeZero++;
    }
    expect(longeDeZero).toBe(0);
    expect(grama.mesh.children.map((c) => c.name)).toEqual(['cartoes', 'tufos', 'flores', 'beira']);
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
    // 3 lâminas × 6 vértices (base esq/dir, meio esq/dir e a ponta duas vezes no
    // mesmo ponto, AC3) e 4 triângulos por lâmina no índice (o 4º degenerado
    // sem a espessura mínima).
    expect(pos.count).toBe(18);
    expect(g.getIndex()!.count).toBe(36);
    const xyz = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)] as [number, number, number];
    for (let l = 0; l < 3; l++) {
      const b = l * 6;
      const [x0, y0, z0] = xyz(b);
      const [x1, , z1] = xyz(b + 1);
      const [x2, y2, z2] = xyz(b + 2);
      const [x3, , z3] = xyz(b + 3);
      const [x4, y4, z4] = xyz(b + 4);
      expect(xyz(b + 5)).toEqual([x4, y4, z4]);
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
    const pontas = [4, 10, 16].map((i) => xyz(i));
    expect(Math.hypot(pontas[0][0] - pontas[1][0], pontas[0][2] - pontas[1][2])).toBeGreaterThan(0.02);
    expect(Math.hypot(pontas[1][0] - pontas[2][0], pontas[1][2] - pontas[2][2])).toBeGreaterThan(0.02);
  });

  it('o cartão são dois quadrados cruzados e inclinados (cobre de cima)', () => {
    const g = geometriaCartao();
    const pos = g.getAttribute('position');
    // AC7: 8 do quadrado + 8 do contorno; o índice tem as duas formas e a
    // faixa de desenho é uma delas (4 triângulos).
    expect(pos.count).toBe(16);
    expect(g.getIndex()!.count).toBe(24);
    expect(g.drawRange.count).toBe(12);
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

    // A textura da máscara é R8 8×12, linear (T2: o chão afia a borda com
    // ruído) e sem flip (a linha do topo do
    // mapa é a linha 0 da textura, como o splat).
    const tex = grama.mascara;
    expect(tex).toBeInstanceOf(THREE.DataTexture);
    expect(tex.image.width).toBe(8);
    expect(tex.image.height).toBe(12);
    expect(tex.format).toBe(THREE.RedFormat);
    expect(tex.type).toBe(THREE.UnsignedByteType);
    expect(tex.flipY).toBe(false);
    expect(tex.magFilter).toBe(THREE.LinearFilter);
    expect(tex.minFilter).toBe(THREE.LinearFilter);
    // 8 bytes por linha: alinhamento 1, senão o WebGL completa a linha.
    expect(tex.unpackAlignment).toBe(1);
    // O chão recebe a MESMA textura (mesmo objeto), não uma cópia.
    expect(chao.uniforms.tMascaraGrama.value).toBe(tex);
    // Splat e detalhe também são os mesmos objetos: a grama vê o upload do chão.
    expect(grama.uniforms.tSplat).toBe(chao.uniforms.tSplat);
    expect(grama.uniforms.tDetalhe).toBe(chao.uniforms.tDetalhe);

    // TRÊS camadas (carpete, cerdas e flores), uma malha por balde de 16×16.
    expect(grama.mesh.children.map((c) => c.name)).toEqual(['cartoes', 'tufos', 'flores', 'beira']);
    expect(grama.cartoes).toBeGreaterThan(0);
    expect(grama.tufos).toBeGreaterThan(0);
    const malhaCartoes = grama.camadas.cartoes[0];
    const malhaTufos = grama.camadas.tufos[0];
    expect(malhaCartoes.count).toBe(grama.cartoes);
    expect(malhaTufos.count).toBe(grama.tufos);
    // Cada balde tem a sua esfera e a câmera descarta o que está fora da tela.
    expect(malhaCartoes.frustumCulled).toBe(true);
    expect(malhaTufos.frustumCulled).toBe(true);
    expect(malhaCartoes.boundingSphere).not.toBeNull();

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
    const shFlor = patch(grama.camadas.flores[0].material as THREE.Material);
    for (const sh of [shCartao, shCerda, shFlor]) {
      expect(sh.fragmentShader).toContain('normal = normalize(vNormalCima)');
      expect(sh.vertexShader).toContain('vec4(0.0, 1.0, 0.0, 0.0)');
    }
    const contaSplat = (s: string) => (s.match(/texture2D\(tSplat/g) ?? []).length;
    // Cartão: UMA amostra fora da trilha (8 vértices × ~52 mil instâncias) e as
    // 2 do gradiente de A só no ramo da pegada. Cerda: três (base + 2 do
    // gradiente de A), que é o teto combinado e o que penteia o caminho.
    expect(contaSplat(shCartao.vertexShader)).toBe(3);
    const ramoPegada = shCartao.vertexShader.indexOf('if (cartaoPegada > 0.0 && cartaoAlta < 1.0) {');
    expect(ramoPegada).toBeGreaterThan(0);
    const antesDoRamo = shCartao.vertexShader.slice(0, ramoPegada);
    expect(contaSplat(antesDoRamo)).toBe(1);
    expect(contaSplat(shCerda.vertexShader)).toBe(3);
    expect(shCartao.vertexShader).toContain('uCartaoVento');
    expect(shCartao.vertexShader).toContain('cartaoPegada');
    expect(shCerda.vertexShader).toContain('uGramaAbre');
    // A7b: a trilha abre a cerda e o cartão por uma rampa curta da pegada.
    expect(shCartao.vertexShader).toContain('float cartaoPegada = smoothstep(0.02, 0.22, cartaoSp.a)');
    expect(shCerda.vertexShader).toContain('float gramaA = smoothstep(0.02, 0.22, gramaSp.a)');
    // V3: a pegada não gira mais a lâmina pela base — a grama baixa abre na
    // passagem como a alta e a pegada segura o caminho (sim/trilha_baixa); a
    // ponta desce o que a inclinação pede e a normal acompanha (a luz da
    // grama penteada desenha a trilha). Sem afastar a base nem amassar o
    // cartão: o chão não aparece (operador, 2026-12-13).
    expect(shCerda.vertexShader).toContain(
      'gramaBaixo = empurraBaixo(gramaPassaB, gramaForaW2, gramaA, gramaH, uGramaAbre) * (1.0 - gramaAltaK);'
    );
    expect(shCerda.vertexShader).toContain('gramaPonta = asin(gramaDB);');
    expect(shCerda.vertexShader).not.toContain('gramaDobra');
    expect(shCerda.vertexShader).toContain('* (0.80 * gramaPonta));');
    expect(shCerda.vertexShader).not.toContain('* gramaA);');
    expect(shCerda.vertexShader).not.toContain('0.95 * gramaA');
    expect(shCartao.vertexShader).toContain(
      'cartaoBaixo = empurraBaixo(cartaoPassaB, cartaoFora, cartaoPegada, cartaoH, uGramaAbre) * (1.0 - cartaoAlta);'
    );
    expect(shCartao.vertexShader).not.toContain('cartaoDobra');
    expect(shCartao.vertexShader).toContain('* (0.80 * cartaoPonta));');
    expect(shCartao.vertexShader).not.toContain('transformed.y *= 1.0 - uGramaAbre');
    expect(shCartao.vertexShader).not.toContain('transformed.xz *= 1.0 - 0.4 * cartaoPegada;');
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
    // AC10: no meio da virada verão → outono, a paleta é meio a meio (uniform, sem salto).
    grama.atualizar(1.5, null);
    const meio = (grama.uniforms.uGramaA.value as THREE.Vector3).toArray();
    for (let c = 0; c < 3; c++) expect(meio[c]).toBeCloseTo((JSON_GRAMA.cores[1][0][c] + JSON_GRAMA.cores[2][0][c]) / 2, 2);
    // Inverno → primavera: a flor já abre no começo da rampa da primavera.
    grama.atualizar(-0.5, null);
    expect(grama.uniforms.uFlor.value).toBe(1);
    grama.atualizar(2, null);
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
    // A pisada na grama só sombreia de leve o chão (6%): a cerda não abre mais
    // um corredor de terra (a A7b/A7c escurecia 22%).
    expect(shader.fragmentShader).toContain('cor *= 1.0 - 0.06 * smoothstep(0.02, 0.22, sp.a)');
  });
});
