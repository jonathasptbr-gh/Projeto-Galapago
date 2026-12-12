import { describe, expect, it } from 'vitest';
import {
  ATRITO,
  Agua,
  CORRENTE,
  type Cfg,
  ENCHARCA,
  ESCOA_MIN,
  EVAPORA,
  GRAVIDADE,
  PADRAO,
  SECA_UMIDADE,
  SECO,
  SUAVE_FLUXO,
  fatorEscoa,
  VIZINHOS,
} from '../src/sim/agua';
import {
  ALTURA,
  CORRENTE_RIO,
  FUNDO_RIO,
  LARGURA,
  MARGEM_VAU,
  SUPERFICIE_RIO,
  VAU_CHAO,
  aguaMapa,
  centroLocal,
  direcaoRio,
  mundoDict,
  rioX,
} from '../src/sim/natureza';
import { type Vec2, clamp, distance, length, lerp, normalized } from '../src/sim/vec';
import aguaJson from '../src/data/agua.json';

/**
 * Porte de `testes/test_agua.gd` + `testes/test_natureza_agua.gd`: o campo de
 * água de grade (conserva, desce a rampa, empoça, não sobe parede, o rio mantém
 * o nível e leva o resto, evapora, o chão úmido seca devagar, a margem não seca,
 * a bola distribui sem tocar no rio, a fonte enche e o CONJUNTO ATIVO não muda o
 * resultado) e o campo do mapa NATUREZA.
 *
 * `test_agua_tiro.gd` depende de `sim/corpo.gd` (ainda não portado); a parte do
 * CAMPO que ele cobre — o depósito da bola virando água — está no último teste.
 */

interface DadosAgua {
  _leia: string;
  campo: Record<string, number>;
  rio: Record<string, number>;
  bola: Record<string, number>;
}

const dados = aguaJson as unknown as DadosAgua;

/** Equivalente a `perto(veio, esperado, tol)` do caso.gd. */
function perto(veio: number, esperado: number, tol = 0.001): void {
  expect(Math.abs(veio - esperado)).toBeLessThanOrEqual(tol);
}

/** Equivalente a `perto_v(veio, esperado, tol)` do caso.gd. */
function pertoV(veio: Vec2, esperado: Vec2, tol = 0.001): void {
  expect(distance(veio, esperado)).toBeLessThanOrEqual(tol);
}

/** cfg que desliga a evaporação (a conservação é testada sem ela). */
function semEvap(): Cfg {
  return { campo: { evaporacao: 0.0 } };
}

/** Rampa de norte (alta) para sul (baixa) com uma bacia no meio. */
function rampa(w = 9, h = 12, cfg: Cfg = {}): Agua {
  const g = new Agua(w, h, cfg);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let alt = 1.0 - y * 0.08;
      if (Math.hypot(x - 4, y - 5) < 1.6) alt -= 0.3;
      g.definirChao({ x, y }, alt);
    }
  }
  return g;
}

/** Grade pequena com rampa, bacia, rio, fonte e uma poça inicial. */
function gradeEquivalencia(): Agua {
  const g = new Agua(9, 7);
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 9; x++) {
      let alt = 1.0 - y * 0.12;
      if (Math.hypot(x - 4, y - 3) < 1.4) alt -= 0.25;
      g.definirChao({ x, y }, alt);
    }
  }
  for (let x = 2; x < 7; x++) {
    g.definirChao({ x, y: 6 }, 1.0 - 6 * 0.12 - 0.15);
    g.rio({ x, y: 6 }, 0.2, { x: 0, y: 1 }, 0.4);
  }
  g.fonte({ x: 3, y: 0 }, 0.3);
  g.definirAgua({ x: 6, y: 1 }, 0.15);
  return g;
}

/**
 * Referência "burra": um subpasso percorrendo TODAS as células da grade, com
 * cópia inteira do array de água. Só o teste paga esse custo (porte de
 * `_subpasso_completo` do test_agua.gd).
 */
function subpassoCompleto(g: Agua, dt: number): void {
  const w = g.largura;
  const h = g.altura;
  const guarda = Math.pow(ATRITO, dt);
  for (const [fi, vazao] of g.fontes) g.agua[fi] = g.agua[fi] + vazao * dt;
  // 1) fluxos de saída de todas as células
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (g.rios.has(i)) continue;
      // MESMA regra do passo real: lâmina fina não escorre.
      if (g.agua[i] < ESCOA_MIN) {
        for (let k = 0; k < 4; k++) g.canos[i * 4 + k] = 0.0;
        continue;
      }
      const s = g.chao[i] + g.agua[i];
      let soma = 0.0;
      for (let k = 0; k < 4; k++) {
        const v = { x: x + VIZINHOS[k].x, y: y + VIZINHOS[k].y };
        let f = 0.0;
        if (v.x >= 0 && v.y >= 0 && v.x < w && v.y < h) {
          const j = v.y * w + v.x;
          f = g.canos[i * 4 + k] * guarda + dt * GRAVIDADE * fatorEscoa(g.agua[i]) * (s - g.chao[j] - g.agua[j]);
          if (f < 0.0) f = 0.0;
        }
        g.canos[i * 4 + k] = f;
        soma += f;
      }
      if (soma > 0.0) {
        const escala = g.agua[i] / (soma * dt);
        if (escala < 1.0) {
          for (let k = 0; k < 4; k++) g.canos[i * 4 + k] *= escala;
        }
      }
    }
  }
  // 2) volumes (a cópia inteira é aceitável na referência do teste)
  const nova = new Float32Array(g.agua);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (g.rios.has(i)) continue;
      let sai = 0.0;
      let vetorX = 0.0;
      let vetorY = 0.0;
      for (let k = 0; k < 4; k++) {
        const f = g.canos[i * 4 + k];
        if (f <= 0.0) continue;
        sai += f;
        vetorX += VIZINHOS[k].x * f;
        vetorY += VIZINHOS[k].y * f;
        const v = { x: x + VIZINHOS[k].x, y: y + VIZINHOS[k].y };
        if (v.x < 0 || v.y < 0 || v.x >= w || v.y >= h) continue;
        const j = v.y * w + v.x;
        if (g.rios.has(j)) continue;
        nova[j] = nova[j] + f * dt;
      }
      nova[i] = nova[i] - sai * dt;
      if (nova[i] < 0.0) nova[i] = 0.0;
      g.fluxo[i] = lerp(g.fluxo[i], { x: vetorX, y: vetorY }, clamp(SUAVE_FLUXO * dt, 0.0, 1.0));
    }
  }
  // 3) evaporação e umidade em todas as células
  for (let i = 0; i < g.agua.length; i++) {
    if (g.rios.has(i)) {
      g.agua[i] = g.rios.get(i) as number;
      g.umidade[i] = 1.0;
      continue;
    }
    let a = nova[i];
    if (a > 0.0 && EVAPORA > 0.0) {
      const parada = 1.0 - clamp(length(g.fluxo[i]) / CORRENTE, 0.0, 0.85);
      a = Math.max(0.0, a - EVAPORA * parada * dt);
      if (a < SECO && !g.fontes.has(i)) a = 0.0;
    }
    g.agua[i] = a;
    const molhado = clamp(a / ENCHARCA, 0.0, 1.0);
    g.umidade[i] = Math.max(molhado, g.umidade[i] - SECA_UMIDADE * dt);
  }
}

describe('campo de água', () => {
  it('dados/agua.json tem as seções e os números do PADRAO', () => {
    expect(typeof dados).toBe('object');
    expect(dados).not.toBeNull();
    expect(typeof dados._leia).toBe('string');
    expect(dados._leia.length).toBeGreaterThan(0);
    const esperado: Record<string, string[]> = {
      campo: ['evaporacao', 'margem_umidade', 'margem_raio', 'subpasso_max'],
      rio: ['superficie', 'corrente', 'fundo'],
      bola: ['volume', 'raio', 'carga_volume_x', 'carga_raio_x'],
    };
    for (const secao of Object.keys(esperado)) {
      expect(dados).toHaveProperty(secao);
      const valores = (dados as unknown as Record<string, Record<string, number>>)[secao];
      expect(typeof valores).toBe('object');
      const padrao = PADRAO[secao] as Record<string, number>;
      for (const chave of esperado[secao]) {
        expect(valores).toHaveProperty(chave);
        perto(valores[chave], padrao[chave], 0.000001);
      }
    }
  });

  it('indice, dentro, chao, agua, total e campo', () => {
    const g = new Agua(3, 2, semEvap());
    expect(g.indice({ x: 2, y: 1 })).toBe(5);
    expect(g.dentro({ x: 0, y: 0 })).toBe(true);
    expect(g.dentro({ x: 2, y: 1 })).toBe(true);
    expect(g.dentro({ x: -1, y: 0 })).toBe(false);
    expect(g.dentro({ x: 3, y: 0 })).toBe(false);
    expect(g.dentro({ x: 0, y: 2 })).toBe(false);
    g.definirChao({ x: 1, y: 0 }, 0.7);
    perto(g.chao[g.indice({ x: 1, y: 0 })], 0.7, 0.0001);
    expect(g.definirAgua({ x: 1, y: 0 }, 0.25)).toBe(true);
    perto(g.agua[g.indice({ x: 1, y: 0 })], 0.25, 0.00001);
    perto(g.total(), 0.25, 0.00001);
    const f = g.campo({ x: 1, y: 0 });
    perto(f.agua, 0.25, 0.00001);
    perto(f.umidade, 0.0, 0.00001);
    pertoV(f.fluxo, { x: 0, y: 0 }, 0.00001);
    expect(g.campo({ x: -1, y: 0 }).agua).toBe(0.0);
  });

  it('conserva sem fonte, rio nem evaporação', () => {
    const g = rampa(9, 12, semEvap());
    g.definirAgua({ x: 4, y: 1 }, 0.8);
    const antes = g.total();
    for (let i = 0; i < 100; i++) g.passo(0.1);
    perto(g.total(), antes, 0.001);
  });

  it('desce a rampa e empoça na bacia', () => {
    const g = rampa(9, 12, semEvap());
    g.definirAgua({ x: 4, y: 1 }, 0.6);
    // enquanto a água desce, o fluxo no meio da rampa aponta para o sul (z+)
    for (let i = 0; i < 10; i++) g.passo(0.1);
    const f = g.fluxo[g.indice({ x: 4, y: 3 })];
    expect(f.y).toBeGreaterThan(0.0);
    pertoV(normalized(f), { x: 0.0, y: 1.0 }, 0.02);
    for (let i = 0; i < 70; i++) g.passo(0.1);
    expect(g.agua[g.indice({ x: 4, y: 5 })]).toBeGreaterThan(g.agua[g.indice({ x: 4, y: 1 })]);
    expect(g.agua[g.indice({ x: 4, y: 1 })]).toBeLessThan(0.05);
  });

  it('não sobe parede', () => {
    const g = new Agua(5, 1, semEvap());
    for (let x = 0; x < 5; x++) g.definirChao({ x, y: 0 }, x < 2 ? 0.0 : 2.0);
    g.definirAgua({ x: 0, y: 0 }, 0.5);
    for (let i = 0; i < 60; i++) g.passo(0.1);
    perto(g.agua[2] + g.agua[3] + g.agua[4], 0.0, 0.000001);
    perto(g.agua[0], g.agua[1], 0.01);
  });

  it('rio mantém nível e leva o resto', () => {
    const g = rampa(9, 12);
    for (let x = 0; x < 9; x++) {
      // leito do riacho abaixo da margem: a superfície dele não inunda a rampa
      g.definirChao({ x, y: 11 }, 1.0 - 11 * 0.08 - 0.3);
      g.rio({ x, y: 11 }, 0.15);
    }
    g.fonte({ x: 4, y: 1 }, 0.6);
    for (let i = 0; i < 30; i++) g.passo(0.1);
    expect(g.agua[g.indice({ x: 4, y: 5 })]).toBeGreaterThan(0.05);
    g.fonte({ x: 4, y: 1 }, 0.0);
    // A7b: escoamento raso e evaporação mais lentos — 240 s (eram 40).
    for (let i = 0; i < 2400; i++) g.passo(0.1);
    perto(g.agua[g.indice({ x: 4, y: 11 })], 0.15, 0.0001);
    let foraDoRio = 0.0;
    for (let y = 0; y < 11; y++) {
      for (let x = 0; x < 9; x++) foraDoRio += g.agua[g.indice({ x, y })];
    }
    perto(foraDoRio, 0.0, 0.002);
    expect(g.umidade[g.indice({ x: 4, y: 5 })]).toBeLessThan(1.0);
  });

  it('rio: prescrição de nível, fluxo e sorvedouro', () => {
    const g = new Agua(3, 1);
    g.definirChao({ x: 0, y: 0 }, 0.9);
    g.definirChao({ x: 1, y: 0 }, 0.9);
    g.definirChao({ x: 2, y: 0 }, 0.4);
    g.rio({ x: 2, y: 0 }, 0.3, { x: 0, y: 1 }, 0.9);
    perto(g.agua[2], 0.3, 0.00001);
    perto(g.umidade[2], 1.0, 0.00001);
    pertoV(g.fluxo[2], { x: 0.0, y: 0.9 }, 0.00001);
    const v0 = g.versao;
    for (let i = 0; i < 100; i++) g.passo(0.05);
    expect(g.versao).toBe(v0);
    perto(g.agua[2], 0.3, 0.00001);
    perto(g.total(), 0.3, 0.00001);
    expect(g.definirAgua({ x: 2, y: 0 }, 0.9)).toBe(false);
    perto(g.agua[2], 0.3, 0.00001);
    // água na terra ao lado escorre para o rio e é levada embora (sorvedouro)
    g.definirAgua({ x: 1, y: 0 }, 0.2);
    // A7b: a película que sobra seca a 0,001/s (era 0,006): ~40 s em vez de 10.
    for (let i = 0; i < 900; i++) g.passo(0.05);
    perto(g.agua[1], 0.0, 0.000001);
    perto(g.agua[2], 0.3, 0.00001);
    perto(g.total(), 0.3, 0.00001);
    expect(g.fontes.size).toBe(0);
    g.fonte({ x: 2, y: 0 }, 0.5);
    expect(g.fontes.size).toBe(0);
  });

  it('evapora água parada', () => {
    const g = new Agua(1, 1);
    g.definirAgua({ x: 0, y: 0 }, 0.2);
    for (let i = 0; i < 200; i++) g.passo(0.05);
    // 10 s na taxa do PADRAO (0,006/s → 0,2 − 0,06).
    perto(g.agua[0], 0.2 - EVAPORA * 10.0, 0.001);
  });

  it('lâmina fina não escorre e a funda escorre', () => {
    const g = new Agua(3, 1, semEvap());
    g.definirAgua({ x: 1, y: 0 }, ESCOA_MIN * 0.5);
    for (let i = 0; i < 40; i++) g.passo(0.05);
    perto(g.agua[1], ESCOA_MIN * 0.5, 0.000001);
    expect(g.agua[0]).toBe(0.0);
    expect(g.agua[2]).toBe(0.0);
    // acima do limiar, escorre: a água da célula desce para as vizinhas de chão
    // igual (superfície plana) e se reparte
    const f = new Agua(3, 1, semEvap());
    f.definirAgua({ x: 1, y: 0 }, ESCOA_MIN * 4.0);
    for (let i = 0; i < 20; i++) f.passo(0.05);
    expect(f.agua[0]).toBeGreaterThan(0.0);
    expect(f.agua[2]).toBeGreaterThan(0.0);
    expect(f.agua[1]).toBeLessThan(ESCOA_MIN * 4.0);
  });

  it('chão úmido seca devagar e a margem não seca', () => {
    const g = new Agua(1, 1);
    g.definirAgua({ x: 0, y: 0 }, 0.04);
    g.passo(0.05);
    expect(g.umidade[0]).toBeGreaterThan(0.9);
    // a umidade acompanha a lâmina (a/ENCHARCA) e depois seca a 0,08/s
    for (let i = 0; i < 40; i++) g.passo(0.05);
    const u1 = g.umidade[0];
    expect(u1).toBeGreaterThan(0.3);
    for (let i = 0; i < 60; i++) g.passo(0.05);
    const u2 = g.umidade[0];
    expect(u2).toBeGreaterThan(0.0);
    expect(u2).toBeLessThan(u1);
    // A7b: 0,04 u a 0,001/s secam em ~40 s.
    for (let i = 0; i < 900; i++) g.passo(0.05);
    perto(g.agua[0], 0.0, 0.000001);
    for (let i = 0; i < 400; i++) g.passo(0.05);
    perto(g.umidade[0], 0.0, 0.000001);
    // margem: piso permanente de umidade, que o passo não seca
    const m = new Agua(2, 2);
    m.margem({ x: 0, y: 0 }, 0.4);
    perto(m.umidade[0], 0.4, 0.000001);
    for (let i = 0; i < 200; i++) m.passo(0.05);
    perto(m.umidade[0], 0.4, 0.000001);
    m.margem({ x: 0, y: 0 }, 0.2);
    perto(m.umidade[0], 0.4, 0.000001);
    m.margem({ x: 0, y: 0 }, 2.0);
    perto(m.umidade[0], 1.0, 0.000001);
    // sem valor, o piso vem de campo.margem_umidade (0,55 na reserva)
    const padrao = new Agua(1, 1);
    padrao.margem({ x: 0, y: 0 });
    perto(padrao.umidade[0], 0.55, 0.000001);
    const outro = new Agua(1, 1, { campo: { margem_umidade: 0.7 } });
    outro.margem({ x: 0, y: 0 });
    perto(outro.umidade[0], 0.7, 0.000001);
  });

  it('é determinístico com os mesmos passos', () => {
    const a = rampa(9, 12);
    const b = rampa(9, 12);
    for (const g of [a, b]) {
      g.fonte({ x: 4, y: 1 }, 0.5);
      g.adicionarAgua({ x: 4, y: 5 }, 0.2, 1.5);
      for (let i = 0; i < 25; i++) g.passo(0.1);
    }
    expect(Array.from(a.agua)).toEqual(Array.from(b.agua));
    expect(Array.from(a.umidade)).toEqual(Array.from(b.umidade));
    expect(a.fluxo).toEqual(b.fluxo);
    expect(a.versao).toBe(b.versao);
  });

  it('adicionarAgua distribui e não mexe no rio', () => {
    const g = new Agua(7, 1, semEvap());
    g.rio({ x: 6, y: 0 }, 0.3);
    const antes = g.total();
    const aplicado = g.adicionarAgua({ x: 4, y: 0 }, 0.35, 2.5);
    perto(aplicado, 0.35, 0.000001);
    perto(g.agua[6], 0.3, 0.000001);
    perto(g.total(), antes + 0.35, 0.0001);
    expect(g.agua[4]).toBeGreaterThan(g.agua[5]);
    expect(g.agua[4]).toBeGreaterThan(g.agua[3]);
    expect(g.agua[1]).toBe(0.0);
    expect(g.agua[0]).toBe(0.0);
    // centro no rio: distribui só na terra do raio, e o rio fica intacto
    const h = new Agua(3, 1, semEvap());
    h.rio({ x: 1, y: 0 }, 0.2);
    const veio = h.adicionarAgua({ x: 1, y: 0 }, 0.35, 1.2);
    perto(veio, 0.35, 0.000001);
    perto(h.agua[1], 0.2, 0.000001);
    perto(h.agua[0] + h.agua[2], 0.35, 0.00001);
    // sem terra no raio (só rio): nada aplicado
    const z = new Agua(1, 1, semEvap());
    z.rio({ x: 0, y: 0 }, 0.2);
    perto(z.adicionarAgua({ x: 0, y: 0 }, 0.35, 0.9), 0.0, 0.000001);
  });

  it('fonte enche', () => {
    const g = new Agua(1, 1);
    g.fonte({ x: 0, y: 0 }, 0.5);
    for (let i = 0; i < 40; i++) g.passo(0.05);
    // 2 s a 0,5/s menos 2 s de evaporação (a taxa do PADRAO)
    perto(g.agua[0], 2.0 * 0.5 - EVAPORA * 2.0, 0.002);
    g.fonte({ x: 0, y: 0 }, 0.0);
    expect(g.fontes.size).toBe(0);
    const antes = g.agua[0];
    for (let i = 0; i < 40; i++) g.passo(0.05);
    expect(g.agua[0]).toBeLessThan(antes);
  });

  it('passo inválido não muda nada', () => {
    const g = rampa(5, 5, semEvap());
    g.definirAgua({ x: 2, y: 2 }, 0.3);
    const antes = g.total();
    const v0 = g.versao;
    g.passo(0.0);
    g.passo(-0.1);
    g.passo(NaN);
    perto(g.total(), antes, 0.000001);
    expect(g.versao).toBe(v0);
  });

  it('conjunto ativo igual ao passo completo', () => {
    const ativo = gradeEquivalencia();
    const cheio = gradeEquivalencia();
    // dt <= subpasso_max: um subpasso por chamada nos dois lados.
    for (let i = 0; i < 60; i++) {
      ativo.passo(0.04);
      subpassoCompleto(cheio, 0.04);
    }
    expect(ativo.agua.length).toBe(cheio.agua.length);
    for (let i = 0; i < ativo.agua.length; i++) {
      perto(ativo.agua[i], cheio.agua[i], 0.0001);
      perto(ativo.umidade[i], cheio.umidade[i], 0.0001);
    }
    perto(ativo.total(), cheio.total(), 0.001);
  });
});

describe('campo de água do mapa NATUREZA', () => {
  it('grade do campo casa com o mapa', () => {
    const g = aguaMapa(dados);
    expect(g.largura).toBe(LARGURA);
    expect(g.altura).toBe(ALTURA);
    // a contagem de células "~" do mundoDict é a dos rios do campo
    const mapa = mundoDict();
    let til = 0;
    const vaus: { x: number; y: number }[] = [];
    for (let cz = 0; cz < ALTURA; cz++) {
      const linha = mapa.celulas[cz];
      for (let cx = 0; cx < LARGURA; cx++) {
        if (linha[cx] === '~') til += 1;
        else if (linha[cx] === 'v') vaus.push({ x: cx, y: cz });
      }
    }
    expect(til).toBeGreaterThan(100);
    expect(g.rios.size).toBe(til);
    expect(vaus.length).toBeGreaterThan(0);
    // profundidade FIXA 0,36 = SUPERFICIE_RIO − FUNDO_RIO em TODA célula de rio
    const prof = SUPERFICIE_RIO - FUNDO_RIO;
    perto(prof, 0.36, 0.000001);
    for (const [i, nivel] of g.rios) {
      perto(nivel, prof, 0.000001);
      perto(g.agua[i], prof, 0.000001);
      perto(g.umidade[i], 1.0, 0.000001);
      perto(g.chao[i], FUNDO_RIO, 0.000001);
    }
    // fluxo prescrito: unitário × CORRENTE_RIO, apontando para o sul (z+)
    for (const [i] of g.rios) {
      const c = { x: i % g.largura, y: Math.trunc(i / g.largura) };
      const f = g.fluxo[i];
      perto(length(f), CORRENTE_RIO, 0.000001);
      expect(f.y).toBeGreaterThan(0.0);
      pertoV(normalized(f), direcaoRio(centroLocal(c).y), 0.000001);
    }
    // o vau NÃO é rio: cascalho acima da água, umidade da travessia
    for (const c of vaus) {
      const i = g.indice(c);
      expect(g.rios.has(i)).toBe(false);
      perto(g.chao[i], VAU_CHAO, 0.000001);
      perto(g.umidade[i], MARGEM_VAU, 0.000001);
      expect(g.chao[i]).toBeGreaterThan(SUPERFICIE_RIO);
    }
    // margem úmida > 0 e nenhuma água dinâmica fora do rio
    let margens = 0;
    for (let cz = 0; cz < g.altura; cz++) {
      for (let cx = 0; cx < g.largura; cx++) {
        const i = g.indice({ x: cx, y: cz });
        if (g.rios.has(i)) continue;
        perto(g.agua[i], 0.0, 0.000001);
        if (g.umidade[i] > 0.0) margens += 1;
      }
    }
    expect(margens).toBeGreaterThan(0);
    // conservação do que existe: só o rio tem água
    perto(g.total(), g.rios.size * prof, 0.001);
    // o nó de desenho lê `versao`; o campo nasce "sujo"
    expect(g.versao).toBeGreaterThan(0);
  });

  it('direção do rio é unitária e para o sul', () => {
    for (const z of [-38.0, -27.5, -13.0, -0.5, 9.5, 22.0]) {
      const d = direcaoRio(z);
      perto(length(d), 1.0, 0.000001);
      expect(d.y).toBeGreaterThan(0.0);
      // a tangente acompanha o meandro: dx/dz do canal
      const h = 0.01;
      const esperado = normalized({ x: (rioX(z + h) - rioX(z - h)) / (2.0 * h), y: 1.0 });
      pertoV(d, esperado, 0.0001);
    }
  });

  it('passo não muda o rio nem cria água', () => {
    const g = aguaMapa(dados);
    const profundidades = new Map<number, number>();
    const fluxos = new Map<number, Vec2>();
    for (const [i] of g.rios) {
      profundidades.set(i, g.agua[i]);
      fluxos.set(i, g.fluxo[i]);
    }
    const total0 = g.total();
    const versao0 = g.versao;
    for (let i = 0; i < 90; i++) g.passo(1.0 / 30.0);
    for (const [i] of g.rios) {
      expect(g.agua[i]).toBe(profundidades.get(i));
      expect(g.fluxo[i]).toEqual(fluxos.get(i));
    }
    perto(g.total(), total0, 0.000001);
    expect(g.versao).toBe(versao0);
    // e nenhuma célula de terra ganhou água do rio
    for (let cz = 0; cz < g.altura; cz++) {
      for (let cx = 0; cx < g.largura; cx++) {
        const i = g.indice({ x: cx, y: cz });
        if (g.rios.has(i)) continue;
        perto(g.agua[i], 0.0, 0.000001);
      }
    }
  });

  it('o depósito da bola vira água no campo do riacho', () => {
    // Parte do `test_agua_tiro.gd::test_deposito_vira_agua_no_campo` que não
    // depende de `sim/corpo.gd` (ainda não portado): o depósito com o volume e o
    // raio da bola (data/agua.json → seção `bola`) despejado na célula do início
    // do mapa, que é terra.
    const mapa = mundoDict();
    const g = aguaMapa(dados);
    const cel = { x: mapa.inicio[0], y: mapa.inicio[1] };
    expect(g.rios.has(g.indice(cel))).toBe(false);
    const antes = g.total();
    const versao0 = g.versao;
    const aplicado = g.adicionarAgua(cel, dados.bola.volume, dados.bola.raio);
    expect(aplicado).toBeGreaterThan(0.0);
    expect(g.agua[g.indice(cel)]).toBeGreaterThan(0.0);
    expect(g.versao).toBeGreaterThan(versao0);
    expect(g.total()).toBeGreaterThan(antes);
    // a lâmina escorre com o passo; o rio continua no nível prescrito
    const nivelRio = new Map<number, number>();
    for (const [i] of g.rios) nivelRio.set(i, g.agua[i]);
    for (let i = 0; i < 90; i++) g.passo(1.0 / 30.0);
    for (const [i, nivel] of nivelRio) {
      expect(g.agua[i]).toBe(nivel);
      expect(g.rios.has(i)).toBe(true);
    }
    expect(g.total()).toBeGreaterThan(g.rios.size * (SUPERFICIE_RIO - FUNDO_RIO) - 0.001);
  });
});
