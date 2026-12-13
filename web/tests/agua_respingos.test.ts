import { describe, expect, it } from 'vitest';
import { GRAVIDADE_RESPINGO, nivelContatoRespingo, RespingosAgua, type QuadroRespingos } from '../src/sim/agua_respingos';
import { aguaFixaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { RAIO_SOLTURA, pesoAguaEditavel } from '../src/sim/mapa/edicao_relevo';
import { PERFIS } from '../src/qualidade';

const perfil = { max: 96, gotas: 6 };
function quadro(t: number, x: number, y: number, agua = true): QuadroRespingos {
  return { tempo: t, x, z: 0, andando: true, noAr: false,
    contatos: [{ x: x + 0.3, y, z: 0.2, nivel: agua ? 0.15 : null, leito: 0 }] };
}
function passo(p: RespingosAgua, t = 0, x = 0) {
  p.atualizar(quadro(t, x, 0.23), perfil);
  p.atualizar(quadro(t + 0.1, x + 0.08, 0.21), perfil);
  p.atualizar(quadro(t + 0.2, x + 0.16, 0.04), perfil);
}

describe('A5d — nível no contato e máscara da lâmina desenhada', () => {
  it('aceita água analítica na borda mesmo quando o centro da célula é seco', () => {
    // Pela regra (o ponto fixo mudou a cada etapa da água: A8, N6): procura
    // na beira dos rios um ponto com água analítica funda e o centro da
    // célula seco.
    const semente = 42;
    let x = Number.NaN, z = Number.NaN;
    busca: for (let gz = -240; gz < 240; gz += 1.25) {
      for (let gx = -240; gx < 240; gx += 1.25) {
        const f = aguaFixaEm(gx, gz, semente);
        if (!f || f.tipo !== 'rio') continue;
        if (aguaFixaEm(Math.floor(gx) + 0.5, Math.floor(gz) + 0.5, semente)) continue;
        if (f.nivel - alturaProcedural(gx, gz, semente, 'jogo') <= 0.2) continue;
        x = gx; z = gz;
        break busca;
      }
    }
    const fixa = aguaFixaEm(x, z, semente)!;
    const leito = alturaProcedural(x, z, semente, 'jogo');
    expect(fixa).not.toBeNull();
    expect(aguaFixaEm(Math.floor(x) + 0.5, Math.floor(z) + 0.5, semente)).toBeNull();
    expect(fixa.nivel - leito).toBeGreaterThan(0.2);
    expect(nivelContatoRespingo({ nivelFixo: fixa.nivel + 0.008, nivelVivo: null,
      leito, pesoAguaEditavel: 0 })).toBe(fixa.nivel + 0.008);
  });

  it('trecho solto seco não herda a água fixa oculta; molhado lê a grade viva', () => {
    const selos = [{ x: 0, z: 0, raio: 3, altura: -0.8 }];
    const peso = pesoAguaEditavel(selos, 0, 0);
    expect(peso).toBe(1);
    expect(nivelContatoRespingo({ nivelFixo: 0.308, nivelVivo: null,
      leito: 0, pesoAguaEditavel: peso })).toBeNull();
    expect(nivelContatoRespingo({ nivelFixo: 0.308, nivelVivo: 0.204,
      leito: 0, pesoAguaEditavel: peso })).toBe(0.204);
    expect(nivelContatoRespingo({ nivelFixo: null, nivelVivo: 0.204,
      leito: 0, pesoAguaEditavel: 0 })).toBe(0.204);
  });

  it('na faixa compartilhada conserva a fixa visível e mistura os níveis como a malha', () => {
    const peso = pesoAguaEditavel([{ x: 0, z: 0, raio: 3, altura: -0.8 }], RAIO_SOLTURA, 0);
    expect(peso).toBeCloseTo(0.5);
    expect(nivelContatoRespingo({ nivelFixo: 0.308, nivelVivo: null,
      leito: 0, pesoAguaEditavel: peso })).toBe(0.308);
    expect(nivelContatoRespingo({ nivelFixo: 0.308, nivelVivo: 0.204,
      leito: 0, pesoAguaEditavel: peso })).toBeCloseTo(0.256);
    expect(nivelContatoRespingo({ nivelFixo: 0.008, nivelVivo: null,
      leito: 0, pesoAguaEditavel: 0 })).toBeNull();
  });
});

describe('A5d — gotas de caminhada, não ondas de superfície', () => {
  it('nasce na pata e no nível local, uma rajada na descida, não por quadro', () => {
    const p = new RespingosAgua();
    passo(p);
    expect(p.ativos).toBe(6);
    expect(p.origens[0]).toBeCloseTo(0.46);
    expect(p.origens[1]).toBeCloseTo(0.162);
    expect(p.origens[2]).toBeCloseTo(0.2);
    for (let i = 3; i < 8; i++) p.atualizar(quadro(i / 10, i * 0.08, 0.04), perfil);
    expect(p.emitidos).toBe(6);
  });

  it('rearma na elevação da passada mesmo quando a pata não sai da água funda', () => {
    const p = new RespingosAgua();
    const q = (t: number, y: number) => { const a = quadro(t, t, y); a.contatos[0].nivel = 0.3; return a; };
    for (const [t, y] of [[0, 0.05], [0.1, 0.12], [0.2, 0.11], [0.3, 0.04],
      [0.4, 0.04], [0.5, 0.12], [0.6, 0.11], [0.7, 0.04]]) p.atualizar(q(t, y), perfil);
    expect(p.emitidos).toBe(12);
  });

  it.each([-0.6, 0.6])('a passada rearma e desce sobre o leito local em encosta %f', (declive) => {
    const p = new RespingosAgua();
    for (let i = 0; i < 12; i++) {
      const t = i * 0.1, leito = t * declive;
      const a = quadro(t, t, leito + (i % 4 < 2 ? 0.08 : 0.02));
      a.contatos[0].leito = leito;
      a.contatos[0].nivel = leito + 0.3;
      p.atualizar(a, perfil);
    }
    expect(p.emitidos).toBeGreaterThanOrEqual(12);
  });

  it.each(['seco', 'parado', 'voo', 'sem contato'] as const)('não emite: %s', (caso) => {
    const p = new RespingosAgua();
    for (const [t, y] of [[0, 0.23], [0.1, 0.21], [0.2, 0.04]]) {
      const a = quadro(t, caso === 'parado' ? 0 : t, y, caso !== 'seco');
      if (caso === 'parado') a.andando = false;
      if (caso === 'voo') a.noAr = true;
      if (caso === 'sem contato') a.contatos = [];
      p.atualizar(a, perfil);
    }
    expect(p.emitidos).toBe(0);
  });

  it('teleporte e relógio descontinuado não fabricam passo nem ponte', () => {
    const p = new RespingosAgua();
    p.atualizar(quadro(0, 0, 0.23), perfil);
    p.atualizar(quadro(0.1, 50, 0.04), perfil);
    expect(p.emitidos).toBe(0);
    p.atualizar(quadro(-1, 50.1, 0.04), perfil);
    expect(p.ativos).toBe(0);
    p.atualizar(quadro(5, 51, 0.04), perfil);
    expect(p.emitidos).toBe(0);
  });

  it('entrada/saída usam a água de cada contato, não a célula do centro', () => {
    const p = new RespingosAgua();
    p.atualizar(quadro(0, 0, 0.23, false), perfil);
    p.atualizar(quadro(0.1, 0.1, 0.21, false), perfil);
    p.atualizar(quadro(0.2, 0.2, 0.04), perfil);
    expect(p.emitidos).toBe(6);
    p.atualizar(quadro(0.3, 0.3, 0.23, false), perfil);
    p.atualizar(quadro(0.4, 0.4, 0.04, false), perfil);
    expect(p.emitidos).toBe(6);
  });

  it('gotas permanecem no mundo ao mover/virar/rebasear a janela e expiram', () => {
    const p = new RespingosAgua(); passo(p);
    const origens = p.origens.slice();
    const pos = new Float32Array(96 * 3), formas = new Float32Array(96 * 2);
    p.preencher(0.3, pos, formas);
    expect(pos[1]).toBeGreaterThan(p.origens[1]);
    // Só coordenadas de mundo entram: mudar a origem local não muda os dados.
    p.atualizar({ ...quadro(0.3, 0.24, 0.04), andando: false }, perfil);
    expect(p.origens).toEqual(origens);
    p.preencher(3, pos, formas);
    expect(p.ativos).toBe(0);
    expect(formas.every((v) => v === 0)).toBe(true);
  });

  it('corpo só pulsa quando a superfície o intercepta, com distância mínima', () => {
    const p = new RespingosAgua();
    for (let i = 0; i < 12; i++) {
      const a = quadro(i * 0.1, i * 0.08, 0.04, false);
      a.corpo = { x: a.x + 0.4, y: 0.22, z: 0, nivel: 0.3, leito: 0 };
      a.dirX = 1; a.dirZ = 0;
      p.atualizar(a, perfil);
    }
    expect(p.emitidos).toBeGreaterThan(0);
    expect(p.emitidos).toBeLessThanOrEqual(24);
    const seco = new RespingosAgua();
    for (let i = 0; i < 12; i++) {
      const a = quadro(i * 0.1, i * 0.08, 0.04, false);
      a.corpo = { x: a.x, y: 0.32, z: 0, nivel: 0.15, leito: 0 };
      seco.atualizar(a, perfil);
    }
    expect(seco.emitidos).toBe(0);
  });

  it.each([60, 120, 144])('impulso, altura e vida não duplicam com render a %i Hz e sim a 60 Hz', (fps) => {
    const p = new RespingosAgua();
    let nascimento = -1;
    for (let i = 0; i < fps; i++) {
      const t = i / fps, x = Math.floor((t + 1e-9) * 60) / 60 * 0.875;
      p.atualizar(quadro(t, x, 0.23 - Math.min(1, t / 0.2) * 0.2), perfil);
      if (p.emitidos) { nascimento = t; break; }
    }
    expect(p.emitidos).toBe(6);
    expect(nascimento).toBeGreaterThan(0);
    const pos = new Float32Array(96 * 3), formas = new Float32Array(96 * 2);
    let altura = 0, vida = 0;
    for (let milis = 1; milis <= 500; milis++) {
      const idade = milis / 1000;
      p.preencher(nascimento + idade, pos, formas);
      if (formas[1] > 0) { altura = Math.max(altura, pos[1] - p.origens[1]); vida = idade; }
    }
    // Primeira gota tem força determinística 0,65. Folga pequena para o alias
    // temporal de 144/60; o bug antigo aumentava o arco em 65% já a 120 Hz.
    const vy = (1.05 + 0.875 * 0.48) * 0.65;
    expect(Math.abs(altura - vy * vy / (2 * GRAVIDADE_RESPINGO))).toBeLessThan(0.005);
    expect(Math.abs(vida - 2 * vy / GRAVIDADE_RESPINGO)).toBeLessThan(0.014);
  });

  it.each([60, 120, 144])('corpo conserva distância nos renders sem passo (%i Hz)', (fps) => {
    const p = new RespingosAgua();
    for (let i = 0; i <= 6 * fps; i++) {
      const t = i / fps, x = Math.floor((t + 1e-9) * 60) / 60 * 0.875;
      const a = quadro(t, x, 0.04, false);
      a.contatos = [];
      a.corpo = { x: x + 0.4, y: 0.22, z: 0, nivel: 0.3, leito: 0 };
      p.atualizar(a, perfil);
    }
    expect(p.emitidos).toBe(11 * perfil.gotas);
  });

  it.each(['parado', 'voo', 'teleporte'] as const)('reinicia a velocidade após %s', (caso) => {
    const p = new RespingosAgua();
    for (let i = 0; i < 3; i++) p.atualizar(quadro(i * 0.1, i * 0.2, 0.23), perfil);
    const x = caso === 'teleporte' ? 50 : 0.4;
    const pausa = quadro(0.3, x, 0.23);
    if (caso === 'parado') pausa.andando = false;
    if (caso === 'voo') pausa.noAr = true;
    p.atualizar(pausa, perfil);
    p.atualizar(quadro(0.4, x + 0.08, 0.23), perfil);
    p.atualizar(quadro(0.5, x + 0.16, 0.04), perfil);
    expect(p.emitidos).toBe(6);
    const pos = new Float32Array(96 * 3), formas = new Float32Array(96 * 2);
    p.preencher(0.6, pos, formas);
    const vy = (1.05 + 0.8 * 0.48) * 0.65;
    expect(pos[1] - p.origens[1]).toBeCloseTo(vy * 0.1 - GRAVIDADE_RESPINGO * 0.1 ** 2 / 2, 5);
  });

  it('mesmas amostras dão mesmas gotas; buffers fixos e cortes nos três perfis', () => {
    for (const nome of ['alta', 'media', 'baixa'] as const) {
      const cfg = PERFIS[nome].respingosAgua;
      const a = new RespingosAgua(), b = new RespingosAgua();
      const buffer = a.origens;
      for (let i = 0; i < 60; i++) {
        const q = quadro(i * 0.05, i * 0.05, i % 4 < 2 ? 0.23 : 0.04);
        // Muitos contatos simultâneos estressam o teto sem criar buffers novos.
        q.contatos = Array.from({ length: 4 }, () => ({ ...q.contatos[0] }));
        a.atualizar(q, cfg); b.atualizar(q, cfg);
        expect(a.ativos).toBeLessThanOrEqual(cfg.max);
      }
      expect(a.origens).toBe(buffer);
      expect(a.origens).toEqual(b.origens);
      expect(a.emitidos).toBeGreaterThan(0);
      a.atualizar(quadro(3.05, 3.05, 0.04), PERFIS.baixa.respingosAgua);
      expect(a.ativos).toBeLessThanOrEqual(PERFIS.baixa.respingosAgua.max);
    }
  });
});
