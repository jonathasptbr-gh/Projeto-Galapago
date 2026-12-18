/**
 * Item 3 (F2) — arbustos e plantas de chão provados pela regra: nicho por
 * bioma, colônia, teto de espécies por chunk, fora da água e das clareiras,
 * a mesma planta em janelas diferentes, o calendário de flor e fruto nas
 * estações declaradas, o tóxico marcado e o material com vento e passagem.
 * Nenhuma coordenada fixa: sementes e janelas variadas, procurando o caso.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import registro from '../../dados/flora_especies.json';
import { gerarJanela, type MapaGerado } from '../src/sim/mapa/janela';
import { gerarVegetacao, type VegetacaoMapa } from '../src/sim/mapa/vegetacao';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import { planejarFlora, resumoDaFlora, type ItemFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { comRaizes, criarMateriaisFlora, f2DoEstilo, FORMAS_F2, type FloraAsset } from '../src/flora_detalhada';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import { criarUniformesPassagem } from '../src/flora_vento';
import type { ChaoUniforms } from '../src/chao_view';
import {
  ancorasDoCaido, BLOCO_F2, COGUMELOS_F2, ESPECIES_F2, MAX_F2_POR_BLOCO, biomaNoPonto, especieDaMalhaF2, especiesDoBloco, malhaDaEspecieF2,
} from '../src/sim/flora_f2';
import {
  ancorasDoAsset, estadoDoFruto, fenologiaDe, indiceDaEspecie, novosBuffersFruto, PASSO_FRUTO, preencherFrutos, contagemVazia,
  type FaseFruto,
} from '../src/sim/frutos';

const ler = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const base = ler('public/data/flora.json') as FloraAsset;
const f1 = ler('public/data/flora_f1.json') as FloraAsset;
const estilo = ler('public/data/flora_estilo.json');
const F2 = f2DoEstilo({ meshes: estilo.meshes, ancoras: estilo.meta.ancoras });
const TODAS = comRaizes({ meshes: { ...base.meshes, ...f1.meshes, ...F2.meshes } });
/** As âncoras do ostra na casca de cada tronco caído (a malha do estilo, como o jogo). */
const CAIDOS: Record<string, number[][]> = {};
for (const nome of Object.keys(TODAS.meshes)) {
  if (nome.startsWith('Troncos_caidos')) CAIDOS[nome] = ancorasDoCaido(estilo.meshes[nome] ?? TODAS.meshes[nome]);
}
const ANCORAS = { ...ancorasDoAsset((f1.meta as { ancoras: Record<string, number[][]> }).ancoras, f1.meshes), ...F2.ancoras, ...CAIDOS };
const RESUMO = resumoDaFlora({ ...TODAS, ancoras: ANCORAS } as never);

/** Janelas: a 1234 tem serra (mirtilo), a 7 é campo (amora, rosa); a 7 deslocada confere a costura. */
const JANELAS: ReadonlyArray<[number, number, number]> = [[7, 48, 48], [1234, -64, 32], [7, 80, 48]];
const janelas = new Map<string, { mapa: MapaGerado; veg: VegetacaoMapa; plano: PlanoFlora }>();
function janela(s: number, x: number, z: number) {
  const k = `${s},${x},${z}`;
  if (!janelas.has(k)) {
    const mapa = gerarJanela(x, z, s);
    const veg = gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO, semTufos: true, perfilFlora: 'f1' });
    janelas.set(k, { mapa, veg, plano: planejarFlora(mapa, veg, RESUMO, { alturaChao: (px, pz) => alturaJogoEm(px, pz, s) }) });
  }
  return janelas.get(k)!;
}
const plano = (s: number, x: number, z: number): PlanoFlora => janela(s, x, z).plano;
/** As moitas da regra da F2 (a camada a mais do FL1, espalhada por igual, tem o teste dela: `fl1_chao_mata`). */
const arbustos = (p: PlanoFlora): ItemFlora[] => p.itens.filter((i) => i.tipo === 'arbusto' && !i.fl1);

const ESTACAO: Record<string, [number, number]> = {
  primavera: [0, 0.25], verao: [0.25, 0.5], outono: [0.5, 0.75], inverno: [0.75, 1],
  verao_outono: [0.25, 0.75], outono_inverno: [0.5, 1], primavera_verao: [0.15, 0.4],
};
const dentro = (t: number, [a, b]: [number, number]) => t >= a && t < b;

function anoDaEspecie(especie: string, passos = 224, frutos = 200): Map<FaseFruto, number[]> {
  const fen = fenologiaDe(especie)!;
  const porFase = new Map<FaseFruto, number[]>();
  for (let p = 0; p < passos; p++) {
    const t = p / passos;
    for (let i = 0; i < frutos; i++) {
      const e = estadoDoFruto(fen, t, (i * 0.618034) % 1, (i * 0.414214 + 0.1) % 1, (i * 0.732051 + 0.3) % 1);
      if (e.fase === 'nada') continue;
      const l = porFase.get(e.fase) ?? [];
      l.push(t);
      porFase.set(e.fase, l);
    }
  }
  return porFase;
}

describe('item 3 — espécies F2 (dados e malhas)', () => {
  it('cada espécie tem malha do estilo com normais, âncoras na moita e fenologia', () => {
    expect(ESPECIES_F2.map((e) => e.chave).sort()).toEqual(['amora', 'azevinho', 'cenoura', 'framboesa', 'mirtilo', 'morango', 'rosa_mosqueta']);
    for (const e of ESPECIES_F2) {
      const nome = malhaDaEspecieF2(e);
      const m = F2.meshes[nome] as { v: number[]; n?: number[]; tri?: number };
      expect(m, nome).toBeTruthy();
      expect(m.n?.length, nome).toBe(m.v.length);
      expect(m.tri!, nome).toBeLessThanOrEqual(260);
      expect(especieDaMalhaF2(nome)).toBe(e);
      expect(fenologiaDe(e.chave), e.chave).toBeTruthy();
      // As âncoras ficam dentro da moita (na altura e no alcance dela).
      let h = 0, r = 0;
      for (let i = 0; i < m.v.length; i += 3) { h = Math.max(h, m.v[i + 1]); r = Math.max(r, Math.hypot(m.v[i], m.v[i + 2])); }
      const anc = F2.ancoras[nome];
      expect(anc.length, nome).toBeGreaterThanOrEqual(3);
      for (const a of anc) {
        expect(a[1]).toBeGreaterThan(0);
        expect(a[1]).toBeLessThan(h + 0.05);
        expect(Math.hypot(a[0], a[2])).toBeLessThan(r + 0.12);
      }
    }
  });

  it('o azevinho é tóxico e perene; os outros, comestíveis; o mirtilo sobe à tundra (GL3)', () => {
    const f2 = (registro as unknown as { f2: Record<string, { comida: { scanner: string }; estacoes: { folha: string } }> }).f2;
    expect(f2.azevinho.comida.scanner).toBe('toxico');
    expect(f2.azevinho.estacoes.folha).toBe('perene');
    for (const k of ['amora', 'framboesa', 'mirtilo', 'rosa_mosqueta', 'morango', 'cenoura']) expect(f2[k].comida.scanner, k).toBe('comestivel');
    // Da cenoura-selvagem come-se a raiz (sem a cicuta por ora, decisão do operador).
    expect((f2.cenoura.comida as { parte?: string }).parte).toBe('raiz');
    expect(ESPECIES_F2.find((e) => e.chave === 'mirtilo')!.faixas).toContain('tundra');
    for (const e of ESPECIES_F2) expect(e.faixas, e.chave).toContain('temperada');
  });

  it.each(ESPECIES_F2.map((e) => e.chave))('%s: flor e fruto nas estações declaradas', (especie) => {
    const decl = (registro as unknown as { f2: Record<string, { estacoes: { flor: string; fruto: string } }> }).f2[especie].estacoes;
    const ano = anoDaEspecie(especie);
    const flor = ano.get('flor') ?? [];
    expect(flor.filter((t) => dentro(t, ESTACAO[decl.flor])).length / flor.length).toBeGreaterThan(0.95);
    const maduro = ano.get('maduro')!;
    expect(maduro.filter((t) => dentro(t, ESTACAO[decl.fruto])).length / maduro.length).toBeGreaterThan(0.85);
  });
});

describe('item 3 — a regra no mapa', () => {
  it('no máximo duas espécies por chunk, sempre com nicho nele (várias sementes)', () => {
    // Os blocos perto das janelas do teste (o campo ali já está aquecido).
    for (const s of [7, 1234]) {
      for (let bx = -4; bx < 8; bx += 2) {
        for (let bz = 2; bz < 9; bz += 3) {
          const doBloco = especiesDoBloco(bx, bz, s);
          expect(doBloco.length).toBeLessThanOrEqual(MAX_F2_POR_BLOCO);
          expect(especiesDoBloco(bx, bz, s)).toEqual(doBloco);
          const q = BLOCO_F2 / 4;
          const biomas = [[2, 2], [1, 1], [3, 1], [1, 3], [3, 3]].map(([a, b]) => biomaNoPonto(Math.floor(bx * BLOCO_F2 + a * q), Math.floor(bz * BLOCO_F2 + b * q), s));
          for (const e of doBloco) expect(biomas.some((b) => (e.nicho[b] ?? 0) > 0), `${s} ${bx},${bz} ${e.chave}`).toBe(true);
        }
      }
    }
  });

  it.each(JANELAS)('semente %i em (%i, %i): nicho, fora da água e da clareira, teto por chunk', (s, x, z) => {
    const { mapa, veg, plano: p } = janela(s, x, z);
    const itens = arbustos(p);
    expect(itens.length).toBeGreaterThan(30);
    const porBloco = new Map<string, Set<string>>();
    for (const it of itens) {
      const e = especieDaMalhaF2(it.malha)!;
      const lx = Math.floor(it.x) - mapa.origem[0], lz = Math.floor(it.z) - mapa.origem[1];
      const bioma = mapa.biomas[lz][lx];
      expect(e.nicho[bioma] ?? 0, `${e.chave} em ${bioma}`).toBeGreaterThan(0);
      expect(aguaComBordaEm(it.x, it.z, s).borda).toBeLessThanOrEqual(-0.4);
      expect(it.escala[0]).toBeGreaterThanOrEqual(e.escala[0] - 1e-9);
      expect(it.escala[0]).toBeLessThanOrEqual(e.escala[1] + 1e-9);
      expect(it.sombra).toBe(e.sombra);
      const k = `${Math.floor(it.x / BLOCO_F2)},${Math.floor(it.z / BLOCO_F2)}`;
      if (!porBloco.has(k)) porBloco.set(k, new Set());
      porBloco.get(k)!.add(it.malha);
    }
    for (const [k, set] of porBloco) expect(set.size, k).toBeLessThanOrEqual(MAX_F2_POR_BLOCO);
    // Nenhuma moita dentro de uma clareira de POI nem na célula de uma árvore.
    const celulas = new Set(veg.arvores.map((a) => `${Math.floor(a.x)},${Math.floor(a.z)}`));
    for (const it of itens) {
      expect(celulas.has(`${Math.floor(it.x)},${Math.floor(it.z)}`)).toBe(false);
      for (const poi of veg.pois) expect(Math.hypot(it.x - poi.x, it.z - poi.z)).toBeGreaterThanOrEqual(poi.raio);
    }
  });

  it('o mirtilo sobe à serra e a amora fica no campo e na beira', () => {
    const { mapa, plano: pSerra } = janela(1234, -64, 32);
    const serra = arbustos(pSerra);
    const mirtiloNaSerra = serra.filter((i) => i.malha === 'F2_Mirtilo_0'
      && mapa.biomas[Math.floor(i.z) - mapa.origem[1]][Math.floor(i.x) - mapa.origem[0]] === 'montanha');
    expect(mirtiloNaSerra.length).toBeGreaterThan(20);
    const campo = arbustos(plano(7, 48, 48));
    expect(campo.filter((i) => i.malha === 'F2_Amora_0').length).toBeGreaterThan(10);
    expect(campo.filter((i) => i.malha === 'F2_Rosa_mosqueta_0').length).toBeGreaterThan(10);
  });

  it('a mesma moita nas duas janelas que se sobrepõem (regra por célula, não por janela)', () => {
    const chave = (i: ItemFlora) => `${i.malha}@${i.x.toFixed(4)},${i.z.toFixed(4)},${i.escala[1].toFixed(4)}`;
    const a = arbustos(plano(7, 48, 48)), b = arbustos(plano(7, 80, 48));
    // A faixa comum, longe da margem de 1 célula de cada janela.
    const comum = (i: ItemFlora) => i.x >= 82 && i.x < 126 && i.z >= 50 && i.z < 126;
    const ka = new Set(a.filter(comum).map(chave)), kb = new Set(b.filter(comum).map(chave));
    expect(ka.size).toBeGreaterThan(10);
    expect([...kb].sort()).toEqual([...ka].sort());
  });

  it('frutos da F2 no plano: verão cheio, inverno só o azevinho e a rosa-mosqueta', () => {
    const p = plano(1234, -64, 32);
    const n = p.frutos.length / PASSO_FRUTO;
    const f2 = new Set(ESPECIES_F2.map((e) => indiceDaEspecie(e.chave)));
    const porEspecie = (fracao: number) => {
      const conta = new Map<number, number>();
      const buf = novosBuffersFruto(1);
      for (let i = 0; i < n; i++) {
        const o = i * PASSO_FRUTO;
        if (!f2.has(p.frutos[o + 10])) continue;
        const um = p.frutos.slice(o, o + PASSO_FRUTO);
        const c = contagemVazia();
        if (preencherFrutos(um, fracao, buf, c) && c.maduro) conta.set(p.frutos[o + 10], (conta.get(p.frutos[o + 10]) ?? 0) + 1);
      }
      return conta;
    };
    expect(porEspecie(0.36).get(indiceDaEspecie('mirtilo')) ?? 0).toBeGreaterThan(50);
    const inverno = porEspecie(0.85);
    for (const e of ['amora', 'framboesa', 'mirtilo']) expect(inverno.get(indiceDaEspecie(e)) ?? 0, e).toBe(0);
    expect(inverno.get(indiceDaEspecie('azevinho')) ?? 0).toBeGreaterThan(20);
    // O fruto da moita balança pouco: a escala do vento no buffer é uma fração da moita.
    for (let i = 0; i < n; i++) {
      const o = i * PASSO_FRUTO;
      if (f2.has(p.frutos[o + 10])) expect(p.frutos[o + 9]).toBeLessThan(0.3);
    }
  });
});

describe('item 3 — material das moitas', () => {
  it('uma forma por material, com o vento pela altura (V2c) e a passagem; o azevinho sem a cor do outono', () => {
    const passagem = criarUniformesPassagem();
    const m = criarMateriaisFlora({
      wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
      folhagem: criarFolhagem(folhagemJson),
      oclusao: criarOclusao(camera3dJson),
      chao: {} as ChaoUniforms,
      passagem,
    }, true);
    const mats = Object.values(m.f2);
    expect(new Set(mats).size).toBe(4);
    for (const [nome, mat] of Object.entries(m.f2)) {
      const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
      mat.onBeforeCompile(sh as never, null as never);
      const forma = FORMAS_F2[nome as keyof typeof FORMAS_F2];
      expect(sh.vertexShader).toContain('float ventoPorte(vec2 p, float fase, float ritmo, float altura)');
      expect(sh.vertexShader).toContain('/ sqrt(plantaAltura), plantaAltura)');
      expect(sh.vertexShader).toContain('passagemEm(plantaRepouso.xz)');
      expect(sh.vertexShader).toContain(`* ${forma.abre.toFixed(3)};`);
      expect(sh.uniforms.uPassagem).toBe(passagem.uPassagem);
      if (nome === 'perene') expect((sh.uniforms.uQueda as { value: number }).value).toBe(0);
    }
  });
});

describe('item 3 — cogumelos por nicho', () => {
  it('boleto e ostra comestíveis, mata-moscas tóxico; todos só no outono', () => {
    expect(COGUMELOS_F2.map((c) => c.chave).sort()).toEqual(['boleto', 'mata_moscas', 'ostra']);
    const por = Object.fromEntries(COGUMELOS_F2.map((c) => [c.chave, c]));
    expect(por.mata_moscas.comida.scanner).toBe('toxico');
    expect(por.boleto.comida.scanner).toBe('comestivel');
    expect(por.ostra.comida.scanner).toBe('comestivel');
    expect(por.ostra.em).toBe('tronco_caido');
    for (const c of COGUMELOS_F2) {
      const ano = anoDaEspecie(c.chave);
      expect(ano.get('flor') ?? []).toHaveLength(0);
      expect(ano.get('chao') ?? []).toHaveLength(0); // murcha no lugar, não cai
      const visto = [...(ano.get('verde') ?? []), ...(ano.get('maduro') ?? [])];
      expect(visto.length).toBeGreaterThan(0);
      expect(visto.filter((t) => t >= 0.43 && t < 0.92).length, c.chave).toBe(visto.length);
      const maduro = ano.get('maduro')!;
      // O ostra (no tronco caído) entra no começo do inverno, como na natureza.
      const janela: [number, number] = c.chave === 'ostra' ? [0.5, 0.92] : ESTACAO.outono;
      expect(maduro.filter((t) => dentro(t, janela)).length / maduro.length, c.chave).toBeGreaterThan(0.9);
    }
  });

  it('todo tronco caído tem âncoras de ostra no flanco, ao longo do comprimento', () => {
    for (const [nome, anc] of Object.entries(CAIDOS)) {
      expect(anc.length, nome).toBeGreaterThanOrEqual(4);
      const xs = anc.map((a) => a[0]);
      expect(Math.max(...xs) - Math.min(...xs), nome).toBeGreaterThan(1.5);
      // Dos dois lados do tronco (+Z e −Z da malha).
      expect(anc.some((a) => a[2] > 0) && anc.some((a) => a[2] < 0), nome).toBe(true);
    }
  });

  it.each([[1234, -64, 32], [7, 48, 48]] as const)('semente %i em (%i, %i): no outono, junto das árvores e dos caídos, fora da água; nada na primavera', (s, x, z) => {
    const { veg, plano: p } = janela(s, x, z);
    const ie = new Map(COGUMELOS_F2.map((c) => [indiceDaEspecie(c.chave), c] as const));
    const caidos = p.itens.filter((i) => i.tipo === 'tronco_caido');
    let contados = 0;
    for (let o = 0; o < p.frutos.length; o += PASSO_FRUTO) {
      const c = ie.get(p.frutos[o + 10]);
      if (!c) continue;
      contados++;
      const [fx, fz] = [p.frutos[o], p.frutos[o + 2]];
      expect(p.frutos[o + 9]).toBe(0); // sem vento
      expect(aguaComBordaEm(fx, fz, s).borda).toBeLessThan(0);
      if (c.em === 'tronco_caido') {
        expect(caidos.some((t) => Math.hypot(fx - t.x, fz - t.z) < 5.5 * t.escala[0] + 0.3), 'ostra longe de caído').toBe(true);
      } else {
        const perto = veg.arvores.some((a) => c.perto.includes(a.especieF1 ?? a.especie) && Math.hypot(fx - a.x, fz - a.z) < 2.3);
        expect(perto, `${c.chave} longe da árvore dele`).toBe(true);
      }
    }
    if (s === 1234) expect(contados).toBeGreaterThan(30);
    const buf = novosBuffersFruto(Math.max(1, p.frutos.length / PASSO_FRUTO));
    expect(preencherFrutos(p.frutos, 0.1, buf, undefined, true)).toBe(0);
    if (s === 1234) expect(preencherFrutos(p.frutos, 0.58, buf, undefined, true)).toBeGreaterThan(20);
  });
});
