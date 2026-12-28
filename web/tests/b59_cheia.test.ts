import { afterEach, describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { geometriaPocas } from '../src/agua_relevo_view';
import { malhaFaixaJunco, materialFaixaJunco } from '../src/grama_view';
import { campoAguaDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { BEIRA_CHEIA, FAIXA_COBERTURA_CHEIA, RAIO_ZONA_CHEIA, coberturaNaCheia } from '../src/sim/agua_poca';
import { pesoCheia } from '../src/sim/chuva_agua';
import { FAIXA_JUNCO, FLOATS_FAIXA, aguaDoJogo, faixaDoJunco, faixaDoJuncoNoChunk, pesDeJuncoNaArea } from '../src/sim/mapa/abrigo_junco';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MONTANHA, RAIO_MACICO, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaComBordaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { smoothstep } from '../src/sim/rng';

/** B59 — a enchente: a beira no começo dela e a faixa do junco, pela regra, em várias sementes. */

const SEMENTES = [42, 7, 123, 2026];

afterEach(() => { MONTANHA.ligada = false; });

/** O espelho do shader da faixa (`materialFaixaJunco`): a água sob ela com o rio `sobe` u acima do normal. */
function aguaDaFaixaNaCheia(agua: number, coluna: number, sobe: number): number {
  return Math.max(agua, pesoCheia(sobe) * smoothstep(0, FAIXA_JUNCO.lamina, coluna + sobe));
}

/** A janela do início com rios e lagos `sobe` u acima do normal e a água já espalhada. */
function alagar(semente: number, sobe: number, segundos: number, [ox, oz] = origemDoSelo(semente)) {
  const mapa = gerarJanela(ox, oz, semente);
  const agua = campoAguaDaJanela(mapa, aguaJson);
  agua.aplicarCheia(sobe);
  for (let k = 0; k < segundos * 30; k++) agua.passo(1 / 30);
  return { mapa, agua, ox, oz };
}

/** O canto da janela do maciço (por anéis em volta do cume) com mais rio, para o rio dela ser o da montanha. */
function janelaDoMacico(semente: number): [number, number] {
  const m = primeiraMontanha(semente);
  let melhor: [number, number] = [0, 0], maior = 0;
  for (let dx = -RAIO_MACICO / 2; dx <= RAIO_MACICO / 2; dx += 40) for (let dz = -RAIO_MACICO / 2; dz <= RAIO_MACICO / 2; dz += 40) {
    const ox = Math.floor((m.x + dx) / TAMANHO_CHUNK) * TAMANHO_CHUNK, oz = Math.floor((m.z + dz) / TAMANHO_CHUNK) * TAMANHO_CHUNK;
    let n = 0;
    for (let x = 4; x < 80; x += 8) for (let z = 4; z < 80; z += 8) if (aguaComBordaEm(ox + x, oz + z, semente).agua) n++;
    if (n > maior) { maior = n; melhor = [ox, oz]; }
  }
  expect(maior).toBeGreaterThan(0);
  return melhor;
}

describe('B59 — a beira no começo da cheia', () => {
  it('a mistura entre as lâminas só vale dentro do contorno da água fixa', () => {
    expect(coberturaNaCheia(0.2, -Infinity)).toBe(1);
    expect(coberturaNaCheia(0.2, 0)).toBe(1);
    expect(coberturaNaCheia(0.2, FAIXA_COBERTURA_CHEIA)).toBe(0.2);
    expect(coberturaNaCheia(1, 2)).toBe(1);
  });

  it.each([...SEMENTES.map((s) => [s, false] as const), ...[42, 12].map((s) => [s, true] as const)])('semente %i (num rio da MONTANHA: %s): terra alagada fora do rio não fica transparente', (semente, montanha) => {
    MONTANHA.ligada = montanha;
    const { mapa, agua } = alagar(semente, 0.01, 4, montanha ? janelaDoMacico(semente) : undefined);
    /** Vértices alagados (0,1 u ou mais da linha d'água), fora do rio: todos ou só os que a lâmina cobre menos da metade. */
    const alagados = (soBuracos: boolean): number => {
      const g = geometriaPocas(agua, mapa);
      const pos = g.getAttribute('position'), cor = g.getAttribute('color'), margem = g.getAttribute('margemAgua');
      let n = 0;
      for (let k = 0; k < pos.count; k++) {
        if (margem.getX(k) < 0.1 || (soBuracos && cor.getW(k) > 0.5)) continue;
        if (aguaComBordaEm(pos.getX(k), pos.getZ(k), semente).borda <= 0) n++;
      }
      return n;
    };
    /** Comprimento (u) em que a malha molhada e coberta acaba de repente, fora do rio: os dentes na margem. */
    const corte = (): number => {
      const g = geometriaPocas(agua, mapa);
      const pos = g.getAttribute('position'), cor = g.getAttribute('color'), margem = g.getAttribute('margemAgua');
      const lados = new Map<string, [number, number]>();
      const idx = g.index!;
      for (let t = 0; t < idx.count; t += 3) for (let k = 0; k < 3; k++) {
        const a = idx.getX(t + k), b = idx.getX(t + (k + 1) % 3), chave = `${Math.min(a, b)},${Math.max(a, b)}`;
        if (!lados.delete(chave)) lados.set(chave, [a, b]);
      }
      const [x0, z0] = mapa.origem;
      const naMargem = (k: number): boolean => {
        const x = pos.getX(k), z = pos.getZ(k);
        return margem.getX(k) > 0.05 && cor.getW(k) > 0.5 && aguaComBordaEm(x, z, semente).borda <= 0 &&
          x > x0 && z > z0 && x < x0 + mapa.largura && z < z0 + mapa.altura;
      };
      let soma = 0;
      for (const [a, b] of lados.values()) if (naMargem(a) && naMargem(b)) soma += Math.hypot(pos.getX(a) - pos.getX(b), pos.getZ(a) - pos.getZ(b));
      return soma;
    };
    expect(alagados(false)).toBeGreaterThan(50); // a margem alagou: o caso não é vazio
    expect(alagados(true)).toBe(0);
    // A vazante: o rio volta ao normal com a água da cheia ainda na margem.
    // Abaixo de 4 mm a lâmina da grade larga o rio: a margem segue inteira até o contorno dele.
    for (const sobe of [0.004, 0]) {
      agua.aplicarCheia(sobe);
      expect(corte(), `${sobe}`).toBeLessThan(8);
    }
    agua.aplicarCheia(0.002);
    const antes = geometriaPocas(agua, mapa).getAttribute('position');
    agua.aplicarCheia(0);
    const vazante = geometriaPocas(agua, mapa), depois = vazante.getAttribute('position'), daMargem = vazante.getAttribute('margemAgua');
    const naTerra = (k: number): boolean => daMargem.getX(k) >= 0.1 && aguaComBordaEm(depois.getX(k), depois.getZ(k), semente).borda <= 0;
    const alturas = new Map<string, number>();
    for (let k = 0; k < antes.count; k++) alturas.set(`${antes.getX(k)},${antes.getZ(k)}`, antes.getY(k));
    let salto = 0;
    for (let k = 0; k < depois.count; k++) {
      const y = alturas.get(`${depois.getX(k)},${depois.getZ(k)}`);
      if (y !== undefined) salto = Math.max(salto, Math.abs(depois.getY(k) - y));
    }
    expect(salto).toBeLessThan(0.005); // o último degrau (2 mm) não derruba a lâmina
    // Com o rio já no normal, a lâmina na terra alagada segue acima da casca de lama.
    let naLama = 0, rentes = 0;
    for (let k = 0; k < depois.count; k++) {
      const x = depois.getX(k), z = depois.getZ(k);
      if (!naTerra(k)) continue;
      // As poças soltas, fora da zona da cheia, seguem a película comum.
      if (aguaComBordaEm(x, z, semente).borda < -RAIO_ZONA_CHEIA) continue;
      naLama++;
      if (depois.getY(k) - alturaProcedural(x, z, semente) < BEIRA_CHEIA - 0.002) rentes++;
    }
    expect(naLama).toBeGreaterThan(50);
    expect(rentes / naLama).toBeLessThan(0.02);
    for (let s = 0; s < 3; s++) {
      expect(alagados(true)).toBe(0);
      for (let k = 0; k < 150; k++) agua.passo(1 / 30);
    }
    expect(alagados(false)).toBeGreaterThan(0); // ainda há água na margem
  });
});

describe('B59 — a faixa do junco na cheia', () => {
  /** Nos rios da montanha: pontos de terra alagada junto do junco, e quantos a faixa cobre. */
  const noMacico = [0, 0];
  it.each([...SEMENTES.map((s) => [s, false] as const), ...[42, 12].map((s) => [s, true] as const)])('semente %i (num rio da MONTANHA: %s): cobre a terra alagada junto do junco; sem cheia, a de sempre', (semente, montanha) => {
    MONTANHA.ligada = montanha;
    const sobe = 0.11;
    const { mapa, agua, ox, oz } = alagar(semente, sobe, 20, montanha ? janelaDoMacico(semente) : undefined);
    const g = geometriaPocas(agua, mapa);
    const pos = g.getAttribute('position'), margem = g.getAttribute('margemAgua');
    const alagado = new Set<string>();
    for (let k = 0; k < pos.count; k++) if (margem.getX(k) > 0.05) alagado.add(`${pos.getX(k)},${pos.getZ(k)}`);
    /** Os vértices secos sem cheia que a faixa cobre com ela. */
    const cobertos = new Set<string>();
    for (let cz = oz / TAMANHO_CHUNK; cz < oz / TAMANHO_CHUNK + 5; cz++) for (let cx = ox / TAMANHO_CHUNK; cx < ox / TAMANHO_CHUNK + 5; cx++) {
      const f = faixaDoJuncoNoChunk(cx, cz, semente);
      for (let o = 0; f && o < f.length; o += FLOATS_FAIXA) {
        const chave = `${f[o]},${f[o + 2]}`, agora = f[o + 4], coluna = f[o + 5];
        expect(aguaDaFaixaNaCheia(agora, coluna, 0)).toBe(agora);
        if (agora === 0 && aguaDaFaixaNaCheia(agora, coluna, sobe) > 0.5) cobertos.add(chave);
      }
    }
    // Todo ponto seco sem cheia, alagado nela e à largura da faixa de um pé (não só os que a malha tem).
    const pes = pesDeJuncoNaArea(ox, oz, ox + 80, oz + 80, semente, FAIXA_JUNCO.alcance);
    const terra = [...alagado].filter((chave) => {
      const [x, z] = chave.split(',').map(Number);
      const { agua: a } = aguaComBordaEm(x, z, semente);
      return !a && pes.some((p) => Math.hypot(p.x - x, p.z - z) < FAIXA_JUNCO.largura);
    });
    const sob = terra.filter((chave) => cobertos.has(chave)).length;
    if (montanha) { noMacico[0] += terra.length; noMacico[1] += sob; return; }
    expect(terra.length).toBeGreaterThan(100);
    expect(sob / terra.length).toBeGreaterThan(0.9);
  });

  it('nos rios da montanha, as sementes juntas (com a trilha ao lado há pouca terra alagada em cada uma)', () => {
    expect(noMacico[0]).toBeGreaterThan(300);
    expect(noMacico[1] / noMacico[0]).toBeGreaterThan(0.9);
  });

  it.each(SEMENTES)('semente %i: sem cheia, desenha só os triângulos da malha sem os da cheia', (semente) => {
    const [ox, oz] = origemDoSelo(semente);
    const cheia = { value: 0.11 };
    let extras = 0;
    for (let cz = oz / TAMANHO_CHUNK; cz < oz / TAMANHO_CHUNK + 5; cz++) for (let cx = ox / TAMANHO_CHUNK; cx < ox / TAMANHO_CHUNK + 5; cx++) {
      const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
      const pes = pesDeJuncoNaArea(x0, z0, x0 + TAMANHO_CHUNK, z0 + TAMANHO_CHUNK, semente, FAIXA_JUNCO.alcance);
      // Sem o chão do seco não há triângulo da cheia: a malha de sempre.
      const hoje = faixaDoJunco(pes, x0, z0, TAMANHO_CHUNK, aguaDoJogo(semente)) ?? new Float32Array(0);
      const f = faixaDoJuncoNoChunk(cx, cz, semente, pes);
      const malha = malhaFaixaJunco(f, materialFaixaJunco(cheia), cheia);
      if (!f || !malha) {
        expect(hoje.length).toBe(0);
        continue;
      }
      /** O que o three desenha: posição, distância e água de cada vértice (a coluna só a cheia lê). */
      const desenhado = (): number[] => {
        if (!malha.visible) return [];
        malha.onBeforeRender(...([] as unknown as Parameters<typeof malha.onBeforeRender>));
        const { start, count } = malha.geometry.drawRange;
        return [...f.subarray(start * FLOATS_FAIXA, (start + count) * FLOATS_FAIXA)].filter((_, i) => i % FLOATS_FAIXA < 5);
      };
      const deHoje = [...hoje].filter((_, i) => i % FLOATS_FAIXA < 5);
      cheia.value = 0.11;
      expect(desenhado().length).toBe((f.length / FLOATS_FAIXA) * 5);
      extras += f.length - hoje.length;
      cheia.value = 0;
      expect(desenhado()).toEqual(deHoje);
    }
    expect(extras).toBeGreaterThan(0);
  });

  it('o shader sobe com o rio', () => {
    const cheia = { value: 0.11 };
    const m = materialFaixaJunco(cheia);
    expect([m.uniforms.uFaixaSobe.value, m.uniforms.uFaixaPeso.value]).toEqual([0.11, 1]);
    cheia.value = 0;
    expect([m.uniforms.uFaixaSobe.value, m.uniforms.uFaixaPeso.value]).toEqual([0, 0]);
    // As contas de `aguaDaFaixaNaCheia`.
    expect(m.vertexShader).toContain('position + vec3(0.0, uFaixaSobe, 0.0)');
    expect(m.fragmentShader).toContain('uFaixaPeso * smoothstep(0.0, 0.060, vFaixa.z + uFaixaSobe)');
  });
});
