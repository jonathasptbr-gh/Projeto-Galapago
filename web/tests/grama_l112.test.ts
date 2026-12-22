import { describe, expect, it } from 'vitest';
import {
  GLSL_PASSAGEM,
  PASSAGEM_AMOSTRAS,
  PASSAGEM_FOLGA_GRUPO,
  PASSAGEM_GRUPO,
  PASSAGEM_GRUPOS,
  PASSAGEM_RAIO,
  PASSAGEM_RAIO_BAIXA,
  PASSAGEM_TAU,
  PASSAGEM_OMEGA,
  PASSAGEM_VIDA,
  Passagem,
} from '../src/sim/passagem';
import { BRISAS_MAX, GLSL_VENTO_PORTE, RAJADAS_MAX, rajadaEm } from '../src/sim/vento_porte';
import { GLSL_RESPOSTA_ALTURA, respostaBrisaEm } from '../src/sim/resposta_altura';
import { brisaViva, juntarVagas, rajadaViva } from '../src/sim/vagas';
import { DESLOCA_TRILHA, DOBRA_TRILHA, RIGIDEZ_BAIXA } from '../src/sim/trilha_baixa';
import { Vento } from '../src/sim/vento';
import ventoJson from '../../dados/vento.json';
import { criarSistemaGrama } from '../src/grama_view';
import { criarUniformesPassagem } from '../src/flora_vento';

/**
 * L1.12 (estudo de otimização da ALTA, lote 1): três cortes EXATOS no vértice
 * da grama e da flora. (a) o gradiente da pegada só onde há pegada, (b) as
 * vagas do vento juntas no começo e o laço parando na primeira vazia e (c) a
 * passagem testando um círculo por grupo de amostras. A prova é emular o
 * GLSL antigo e o novo em JS (em double e em float32) e exigir igualdade com
 * `Object.is` (sinal do zero incluído).
 */

/** Gerador determinístico (mulberry32). */
function rng(semente: number): () => number {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- (c) passagem por grupos -------------------------------------------------

type Arred = (x: number) => number;
const DOUBLE: Arred = (x) => x;
const F32: Arred = Math.fround;

function smooth(e0: number, e1: number, x: number, f: Arred): number {
  const t = Math.min(1, Math.max(0, f(f(x - f(e0)) / f(f(e1) - f(e0)))));
  return f(f(t * t) * f(3 - f(2 * t)));
}

/**
 * O laço do GLSL de `passagemEm(q, out baixa)` em JS: `grupos` nulo é o laço
 * antigo (as 24 amostras, uma a uma); com grupos, o novo. `f` arredonda cada
 * operação (float32 imita a GPU).
 */
function passagemGlsl(
  dados: Float32Array,
  grupos: Float32Array | null,
  qx: number,
  qz: number,
  f: Arred
): { sx: number; sz: number; bx: number; bz: number } {
  let sx = 0;
  let sz = 0;
  let bx = 0;
  let bz = 0;
  const amostra = (i: number): void => {
    if (dados[i * 4 + 3] < 0.5) return;
    const dx = f(qx - dados[i * 4]);
    const dz = f(qz - dados[i * 4 + 1]);
    const r = f(Math.sqrt(f(f(dx * dx) + f(dz * dz))));
    const toque = f(1 - smooth(PASSAGEM_RAIO[0], PASSAGEM_RAIO[1], r, f));
    if (toque <= 0 || r < 1e-3) return;
    const idade = Math.max(dados[i * 4 + 2], 0);
    const volta = f(
      f(f(Math.exp(f(-idade / f(PASSAGEM_TAU)))) * f(Math.cos(f(f(PASSAGEM_OMEGA) * idade)))) *
        f(1 - smooth(0.6 * PASSAGEM_VIDA, PASSAGEM_VIDA, idade, f))
    );
    const ux = f(dx / r);
    const uz = f(dz / r);
    sx = f(sx + f(f(ux * toque) * volta));
    sz = f(sz + f(f(uz * toque) * volta));
    const cb = f(f(1 - smooth(PASSAGEM_RAIO_BAIXA[0], PASSAGEM_RAIO_BAIXA[1], r, f)) * Math.max(volta, 0));
    bx = f(bx + f(ux * cb));
    bz = f(bz + f(uz * cb));
  };
  if (!grupos) {
    for (let i = 0; i < PASSAGEM_AMOSTRAS; i++) amostra(i);
  } else {
    for (let g = 0; g < PASSAGEM_GRUPOS; g++) {
      const cx = f(qx - grupos[g * 4]);
      const cz = f(qz - grupos[g * 4 + 1]);
      if (f(Math.sqrt(f(f(cx * cx) + f(cz * cz)))) > grupos[g * 4 + 2]) continue;
      for (let j = 0; j < PASSAGEM_GRUPO; j++) amostra(g * PASSAGEM_GRUPO + j);
    }
  }
  return { sx, sz, bx, bz };
}

/** Passadas variadas: andando, correndo em curva, pulos (sem chão) e saltos de posição. */
function passadas(): Passagem[] {
  const lista: Passagem[] = [];
  for (const semente of [1, 2, 3, 4, 5, 6]) {
    const r = rng(semente);
    const p = new Passagem();
    // Longe da origem também (a janela é em coordenada de cena, até ~±200 u).
    let x = (r() - 0.5) * 400;
    let z = (r() - 0.5) * 400;
    let ang = r() * Math.PI * 2;
    const v = 1 + r() * 8;
    let t = 0;
    const quadros = 60 + Math.floor(r() * 120);
    for (let k = 0; k < quadros; k++) {
      t += 1 / 60;
      ang += (r() - 0.5) * 0.3;
      x += Math.cos(ang) * v / 60;
      z += Math.sin(ang) * v / 60;
      if (r() < 0.02) {
        // Salto (teleporte curto): amostras longe umas das outras no mesmo grupo.
        x += (r() - 0.5) * 6;
        z += (r() - 0.5) * 6;
      }
      p.atualizar(t, x, z, r() > 0.08);
    }
    lista.push(p);
  }
  // Uma passada montada (a captura usa `registrarEm`), sem o animal agora.
  const m = new Passagem();
  m.atualizar(5, 10, 10, false);
  for (let i = 0; i < 30; i++) m.registrarEm(10 + i * 0.31, 10 + Math.sin(i) * 0.4, -i * 0.05);
  lista.push(m);
  return lista;
}

describe('L1.12c — passagem por grupos de amostras', () => {
  it('os grupos cobrem as amostras vivas, com o centro em float32 e a folga', () => {
    for (const p of passadas()) {
      for (let g = 0; g < PASSAGEM_GRUPOS; g++) {
        const raio = p.grupos[g * 4 + 2];
        let vivas = 0;
        for (let j = 0; j < PASSAGEM_GRUPO; j++) {
          const i = g * PASSAGEM_GRUPO + j;
          if (p.dados[i * 4 + 3] < 0.5) continue;
          vivas++;
          const d = Math.hypot(p.dados[i * 4] - p.grupos[g * 4], p.dados[i * 4 + 1] - p.grupos[g * 4 + 1]);
          expect(raio - d).toBeGreaterThanOrEqual(PASSAGEM_RAIO[1] + PASSAGEM_FOLGA_GRUPO - 1e-5);
        }
        expect(p.grupos[g * 4 + 3]).toBe(vivas);
        if (vivas === 0) expect(raio).toBe(-1);
      }
    }
  });

  it('o grupo pulado só tinha amostras sem toque, mesmo com o erro do float32 (folga de sobra)', () => {
    const r = rng(77);
    let testados = 0;
    for (const p of passadas()) {
      for (let g = 0; g < PASSAGEM_GRUPOS; g++) {
        const raio = p.grupos[g * 4 + 2];
        if (raio < 0) continue;
        for (let k = 0; k < 400; k++) {
          // Logo fora do círculo (onde o corte é mais justo) e um pouco além.
          const a = r() * Math.PI * 2;
          const dist = raio + (k < 200 ? r() * 1e-4 : r() * 0.5);
          const qx = Math.fround(p.grupos[g * 4] + Math.cos(a) * dist);
          const qz = Math.fround(p.grupos[g * 4 + 1] + Math.sin(a) * dist);
          for (let j = 0; j < PASSAGEM_GRUPO; j++) {
            const i = g * PASSAGEM_GRUPO + j;
            if (p.dados[i * 4 + 3] < 0.5) continue;
            const dx = Math.fround(qx - p.dados[i * 4]);
            const dz = Math.fround(qz - p.dados[i * 4 + 1]);
            const rr = Math.fround(Math.sqrt(Math.fround(Math.fround(dx * dx) + Math.fround(dz * dz))));
            // Sobra ≥ 0,5e-3 u sobre o raio de contato: o toque é 0 com folga.
            expect(rr).toBeGreaterThan(PASSAGEM_RAIO[1] + 5e-4);
            testados++;
          }
        }
      }
    }
    expect(testados).toBeGreaterThan(10000);
  });

  it('o laço por grupos dá a mesma soma, bit a bit, que o laço antigo (double e float32)', () => {
    const r = rng(9);
    let tocados = 0;
    for (const p of passadas()) {
      for (let k = 0; k < 3000; k++) {
        // Perto de uma amostra viva (a maioria), ou em qualquer lugar.
        const i = Math.floor(r() * PASSAGEM_AMOSTRAS);
        const perto = p.dados[i * 4 + 3] > 0.5 && r() < 0.85;
        const bx = perto ? p.dados[i * 4] : p.caixa[0];
        const bz = perto ? p.dados[i * 4 + 1] : p.caixa[1];
        const qx = bx + (r() - 0.5) * (perto ? 1.6 : 12);
        const qz = bz + (r() - 0.5) * (perto ? 1.6 : 12);
        for (const f of [DOUBLE, F32]) {
          const antes = passagemGlsl(p.dados, null, f(qx), f(qz), f);
          const depois = passagemGlsl(p.dados, p.grupos, f(qx), f(qz), f);
          expect(Object.is(antes.sx, depois.sx)).toBe(true);
          expect(Object.is(antes.sz, depois.sz)).toBe(true);
          expect(Object.is(antes.bx, depois.bx)).toBe(true);
          expect(Object.is(antes.bz, depois.bz)).toBe(true);
          // A passada da baixa nunca sai −0 (o L1.12a conta com isso).
          expect(Object.is(depois.bx, -0) || Object.is(depois.bz, -0)).toBe(false);
          if (antes.sx !== 0 || antes.bx !== 0) tocados++;
        }
      }
    }
    // O caminho (a grama baixa) e a alta foram de fato exercitados.
    expect(tocados).toBeGreaterThan(5000);
  });

  it('o GLSL pula o grupo pelo círculo e percorre as amostras na ordem; os materiais ligam o uniforme', () => {
    expect(PASSAGEM_GRUPOS * PASSAGEM_GRUPO).toBe(PASSAGEM_AMOSTRAS);
    expect(GLSL_PASSAGEM).toContain(`uniform vec4 uPassagemGrupos[${PASSAGEM_GRUPOS}];`);
    expect(GLSL_PASSAGEM.match(/if \(distance\(q, c\.xy\) > c\.z\) continue;/g)?.length).toBe(2);
    expect(GLSL_PASSAGEM.match(new RegExp(`uPassagem\\[g \\* ${PASSAGEM_GRUPO} \\+ j\\]`, 'g'))?.length).toBe(2);
    // A grama publica o uniforme vazio (raio < 0) e a flora recebe o MESMO objeto.
    const sis = criarSistemaGrama({}, {});
    const g = sis.uniforms.uPassagemGrupos.value as Float32Array;
    expect(g.length).toBe(PASSAGEM_GRUPOS * 4);
    for (let i = 0; i < PASSAGEM_GRUPOS; i++) expect(g[i * 4 + 2]).toBe(-1);
    expect(criarUniformesPassagem().uPassagemGrupos.value[2]).toBe(-1);
  });
});

// --- (b) vagas do vento juntas -----------------------------------------------

describe('L1.12b — vagas do vento juntas no começo', () => {
  it('juntarVagas é estável, zera o resto e dá a mesma rajada e brisa (Object.is)', () => {
    const r = rng(3);
    for (let caso = 0; caso < 2000; caso++) {
      const raj = new Float32Array(RAJADAS_MAX * 4);
      const bri = new Float32Array(BRISAS_MAX * 4);
      for (let i = 0; i < RAJADAS_MAX; i++) {
        raj[i * 4] = (r() - 0.5) * 20;
        raj[i * 4 + 1] = r() < 0.5 ? 0 : r() * 1.5;
        raj[i * 4 + 2] = (r() - 0.5) * 0.3;
        raj[i * 4 + 3] = (r() - 0.5) * 0.3;
      }
      for (let i = 0; i < BRISAS_MAX; i++) {
        bri[i * 4] = (r() - 0.5) * 30;
        bri[i * 4 + 1] = (r() - 0.5) * 30;
        bri[i * 4 + 2] = r() < 0.5 ? 0 : r();
        bri[i * 4 + 3] = r() * 8;
      }
      const raj0 = Float32Array.from(raj);
      const bri0 = Float32Array.from(bri);
      const nr = juntarVagas(raj, 1, rajadaViva);
      const nb = juntarVagas(bri, 2, brisaViva);
      // As vivas, na mesma ordem, e depois só zeros.
      const vivasR = [...Array(RAJADAS_MAX).keys()].filter((i) => raj0[i * 4 + 1] > 0);
      expect(nr).toBe(vivasR.length);
      vivasR.forEach((i, k) => expect(Array.from(raj.subarray(k * 4, k * 4 + 4))).toEqual(Array.from(raj0.subarray(i * 4, i * 4 + 4))));
      expect(Array.from(raj.subarray(nr * 4)).every((v) => v === 0)).toBe(true);
      expect(Array.from(bri.subarray(nb * 4)).every((v) => v === 0)).toBe(true);
      for (let k = 0; k < 6; k++) {
        const x = (r() - 0.5) * 30;
        const z = (r() - 0.5) * 30;
        expect(Object.is(rajadaEm(raj, x, z), rajadaEm(raj0, x, z))).toBe(true);
        for (const h of [0.2, 0.6, 3]) {
          expect(Object.is(respostaBrisaEm(bri, x, z, h), respostaBrisaEm(bri0, x, z, h))).toBe(true);
          expect(Object.is(respostaBrisaEm(bri, x, z, h, 0.7), respostaBrisaEm(bri0, x, z, h, 0.7))).toBe(true);
        }
      }
    }
  });

  it('o Vento entrega as bandas e os sopros já juntos (o shader para no primeiro vazio)', () => {
    const v = new Vento(ventoJson);
    v.semente = 42;
    const aqui = { x: 131, y: -47 };
    v.centro = aqui;
    const raj = new Float32Array(RAJADAS_MAX * 4);
    const bri = new Float32Array(BRISAS_MAX * 4);
    let comRajada = 0;
    let comBrisa = 0;
    for (let k = 0; k < 3000; k++) {
      v.avancar(0.1);
      v.bandasDeRajada(raj, RAJADAS_MAX, aqui, 1.2);
      const nb = v.brisasPerto(bri, BRISAS_MAX, aqui);
      let fim = false;
      for (let i = 0; i < RAJADAS_MAX; i++) {
        const viva = !(raj[i * 4 + 1] <= 0);
        if (fim) expect(viva).toBe(false);
        if (!viva) fim = true;
        else comRajada++;
      }
      for (let i = 0; i < BRISAS_MAX; i++) expect(bri[i * 4 + 2] > 0).toBe(i < nb);
      comBrisa += nb;
    }
    expect(comRajada).toBeGreaterThan(50);
    expect(comBrisa).toBeGreaterThan(50);
  });

  it('o GLSL para na primeira vaga vazia (rajada e brisa) e só calcula a lei com sopro vivo', () => {
    expect(GLSL_VENTO_PORTE).toContain('if (b.y <= 0.0) break;');
    // Uma `brisaResposta` só (a da vegetação fina; a rígida das copas saiu: as copas leem o campo).
    expect(GLSL_RESPOSTA_ALTURA.match(/if \(!\(b\.z > 0\.0\)\) break;/g)?.length).toBe(1);
    expect(GLSL_RESPOSTA_ALTURA.match(/if \(uBrisas\[0\]\.z > 0\.0\) \{/g)?.length).toBe(1);
  });
});

// --- (a) gradiente da pegada só onde há pegada --------------------------------

/** `empurraBaixo` do GLSL (sim/trilha_baixa) em JS, operação por operação. */
function empurraBaixoGlsl(passa: [number, number], fora: [number, number], k: number, h: number, abre: number): [number, number] {
  const ponta = (ang: number): number => Math.min(ang, Math.asin(Math.min(1, DESLOCA_TRILHA / Math.max(h, 1e-3))));
  const ab = h * Math.sin(ponta(abre * DOBRA_TRILHA)) * RIGIDEZ_BAIXA;
  const segura = h * Math.sin(ponta(abre * DOBRA_TRILHA * k)) * (1 - Math.min(1, Math.hypot(passa[0], passa[1])));
  return [passa[0] * ab + fora[0] * segura, passa[1] * ab + fora[1] * segura];
}

describe('L1.12a — tufo: o gradiente da pegada só com pegada', () => {
  it('sem pegada (k = 0) a direção não entra: qualquer direção finita dá o mesmo, bit a bit', () => {
    const r = rng(11);
    for (let caso = 0; caso < 20000; caso++) {
      // A passada da baixa: +0 (fora do contato estreito) ou qualquer. Nunca
      // −0: ela nasce +0 e só soma (+0 + ±0 = +0; ver o teste do laço).
      const comp = (): number => (r() < 0.3 ? 0 : (r() - 0.5) * 2);
      const passa: [number, number] = [comp(), comp()];
      const h = 0.02 + r() * 1.2;
      // `abre` da superfície.json é 1 (limitado a [0, 1]). Com abre = 0 só o
      // sinal de um zero poderia mudar (x + ±0 = x: nenhuma posição muda).
      const abre = r() < 0.1 ? 1 : 1e-3 + r();
      const fora: [number, number] = [(r() - 0.5) * 2, (r() - 0.5) * 2];
      const a = empurraBaixoGlsl(passa, fora, 0, h, abre);
      const b = empurraBaixoGlsl(passa, [1, 0], 0, h, abre);
      expect(Object.is(a[0], b[0])).toBe(true);
      expect(Object.is(a[1], b[1])).toBe(true);
    }
  });

  it('o tufo lê as duas amostras do gradiente só dentro de if (gramaA > 0.0)', async () => {
    const fonte = await import('node:fs').then((fs) => fs.readFileSync(new URL('../src/grama_view.ts', import.meta.url), 'utf8'));
    const ini = fonte.indexOf('const GRAMA_VERTICE_CODIGO');
    const fim = fonte.indexOf('const GRAMA_FRAGMENTO_DECL');
    const tufo = fonte.slice(ini, fim);
    const se = tufo.indexOf('if (gramaA > 0.0) {');
    expect(se).toBeGreaterThan(0);
    const leituras = [...tufo.matchAll(/texture2D\(tSplat/g)].map((m) => m.index ?? 0);
    // Uma leitura na base (antes) e as duas do gradiente dentro do if.
    expect(leituras.length).toBe(3);
    expect(leituras[0]).toBeLessThan(se);
    expect(leituras[1]).toBeGreaterThan(se);
    expect(tufo.indexOf('gramaForaW2 = normalize(')).toBeGreaterThan(se);
  });
});
