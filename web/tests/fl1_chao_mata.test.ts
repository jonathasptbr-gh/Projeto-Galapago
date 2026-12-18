/**
 * FL1 — sub-bosque: a mata com chão vivo (`sim/chao_mata`). Provado pela
 * regra, em várias sementes e janelas: o 1× é o chão de antes (idêntico), o
 * 2× e o 3× somam ~1 e ~2 vezes o chão de hoje na mata, só com plantas que já
 * existem, em mais tamanhos (também menores), espalhado por igual; na beira
 * dos rios mais moitas, e menores; as flores e a folhagem rasteira do
 * cenário vivo crescem na mata.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gerarJanela, type MapaGerado } from '../src/sim/mapa/janela';
import { gerarVegetacao, type VegetacaoMapa } from '../src/sim/mapa/vegetacao';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO } from '../src/sim/mapa/preparo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { floraTipada, planejarFlora, resumoDaFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { comRaizes, f2DoEstilo, type FloraAsset } from '../src/flora_detalhada';
import { ancorasDoCaido } from '../src/sim/flora_f2';
import { ancorasDoAsset } from '../src/sim/frutos';
import { ESPECIES_F2, malhaDaEspecieF2 } from '../src/sim/flora_f2';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { plantasDaBeiraDoRelevo, aguaComBordaEm, moitasDaMataDoRelevo } from '../src/sim/mapa/relevo';
import { mataEm, MATA_CAMPO } from '../src/sim/mapa/beira_plantas';
import { CenarioVivo, DEFS_CENA, type MundoCena } from '../src/sim/cenario_vivo';
import { lugarNaMata, BEIRA_FAIXA, MEIO_LONGE_AGUA } from '../src/sim/mapa/lugares_mata';
import {
  BEIRA_EXTRA, CHAO_MATA, ESCALA_EXTRA, FATOR_CHAO_MATA_PADRAO, camadasExtras, definirFatorChaoMata, fatorChaoMataInicial, lerFatorChaoMata,
  proximoFatorChaoMata,
} from '../src/sim/chao_mata';

const ler = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const base = ler('public/data/flora.json') as FloraAsset;
const f1 = ler('public/data/flora_f1.json') as FloraAsset;
const estilo = ler('public/data/flora_estilo.json');
const F2 = f2DoEstilo({ meshes: estilo.meshes, ancoras: estilo.meta.ancoras });
const TODAS = comRaizes({ meshes: { ...base.meshes, ...f1.meshes, ...F2.meshes } });
const CAIDOS: Record<string, number[][]> = {};
for (const nome of Object.keys(TODAS.meshes)) {
  if (nome.startsWith('Troncos_caidos')) CAIDOS[nome] = ancorasDoCaido(estilo.meshes[nome] ?? TODAS.meshes[nome]);
}
const ANCORAS = { ...ancorasDoAsset((f1.meta as { ancoras: Record<string, number[][]> }).ancoras, f1.meshes), ...F2.ancoras, ...CAIDOS };
const RESUMO = resumoDaFlora({ ...TODAS, ancoras: ANCORAS } as never);

const JANELAS: ReadonlyArray<[number, number, number]> = [[42, 96, 144], [7, 48, 48], [1234, -64, 32], [99, 160, -96]];
const mapas = new Map<string, { mapa: MapaGerado; veg: VegetacaoMapa }>();
function janela(s: number, x: number, z: number) {
  const k = `${s},${x},${z}`;
  if (!mapas.has(k)) {
    const mapa = gerarJanela(x, z, s);
    mapas.set(k, { mapa, veg: gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO, semTufos: true, perfilFlora: 'f1' }) });
  }
  return mapas.get(k)!;
}
const planos = new Map<string, PlanoFlora>();
function plano(s: number, x: number, z: number, fator: number): PlanoFlora {
  const k = `${s},${x},${z},${fator}`;
  if (!planos.has(k)) {
    const { mapa, veg } = janela(s, x, z);
    planos.set(k, planejarFlora(mapa, veg, RESUMO, {
      densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: (px, pz) => alturaJogoEm(px, pz, s), fatorChaoMata: fator,
    }));
  }
  return planos.get(k)!;
}
const PLANTA = new Set(['samambaia', 'sub_bosque', 'arbusto']);
afterEach(() => definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO));

/** O bioma da célula de um item. */
function biomaDe(mapa: MapaGerado, x: number, z: number): string | undefined {
  return mapa.biomas?.[Math.floor(z) - mapa.origem[1]]?.[Math.floor(x) - mapa.origem[0]];
}
/** Plantas do chão (sem a margem viva) nas células de floresta. */
function plantasDaMata(s: number, x: number, z: number, fator: number) {
  const { mapa } = janela(s, x, z);
  return plano(s, x, z, fator).itens.filter((i) => PLANTA.has(i.tipo) && !i.margem && biomaDe(mapa, i.x, i.z) === 'floresta');
}
const chave = (i: { tipo: string; malha: string; x: number; z: number }) => `${i.tipo}|${i.malha}|${i.x}|${i.z}`;
/** FL1c: as moitas de esconder da mata (cartões da moita da beira) nas células de floresta. */
function moitasDaMataNaFloresta(s: number, x: number, z: number, fator: number): number {
  const { mapa } = janela(s, x, z);
  definirFatorChaoMata(fator);
  const ms = moitasDaMataDoRelevo(mapa.origem[0], mapa.origem[1], mapa.origem[0] + mapa.largura, mapa.origem[1] + mapa.altura, s);
  definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO);
  return ms.filter((p) => biomaDe(mapa, p.x, p.z) === 'floresta').length;
}

describe('FL1: o fator', () => {
  it('lê 1, 2 e 3; URL vence a preferência; o botão gira 1 → 2 → 3 → 1', () => {
    expect(FATOR_CHAO_MATA_PADRAO).toBe(2);
    expect(lerFatorChaoMata('3')).toBe(3);
    expect(lerFatorChaoMata('2×'.replace('×', 'x'))).toBe(2);
    expect(lerFatorChaoMata('7')).toBeNull();
    expect(lerFatorChaoMata('abc')).toBeNull();
    expect(fatorChaoMataInicial('?subBosque=1', '3')).toBe(1);
    expect(fatorChaoMataInicial('', '3')).toBe(3);
    expect(fatorChaoMataInicial('', 'lixo')).toBe(2);
    expect([1, 2, 3].map(proximoFatorChaoMata)).toEqual([2, 3, 1]);
    expect([1, 2, 3].map((f) => camadasExtras(f))).toEqual([0, 1, 2]);
  });
});

describe('FL1: a camada a mais da flora', () => {
  it.each(JANELAS)('semente %i (%i, %i): 1× é o chão de antes; 2× e 3× só somam por cima', (s, x, z) => {
    const um = plano(s, x, z, 1);
    expect(um.itens.some((i) => i.fl1)).toBe(false);
    const base = um.itens.map(chave);
    for (const f of [2, 3]) {
      const p = plano(s, x, z, f);
      // As de antes, na mesma ordem e no mesmo lugar (as árvores, as caídas, a margem…).
      expect(p.itens.filter((i) => !i.fl1).map(chave)).toEqual(base);
      expect(p.contagens.tronco).toBe(um.contagens.tronco);
      expect(p.contagens.rocha).toBe(um.contagens.rocha);
      expect(p.contagens.tronco_caido).toBe(um.contagens.tronco_caido);
      expect(p.contagens.galho).toBe(um.contagens.galho);
    }
  });

  it('quantidade: o 2× e o 3× têm ~2 e ~3 vezes o chão de hoje na mata (somando as janelas; FL1c: com a moita da mata)', () => {
    const tot = [1, 2, 3].map((f) => JANELAS.reduce((n, [s, x, z]) => n + plantasDaMata(s, x, z, f).length + moitasDaMataNaFloresta(s, x, z, f), 0));
    process.stdout.write(`FL1 chão da floresta (4 janelas): 1× ${tot[0]} · 2× ${tot[1]} (${(tot[1] / tot[0]).toFixed(2)}) · 3× ${tot[2]} (${(tot[2] / tot[0]).toFixed(2)})\n`);
    expect(tot[0]).toBeGreaterThan(500);
    expect(tot[1] / tot[0]).toBeGreaterThan(1.8);
    expect(tot[1] / tot[0]).toBeLessThan(2.5);
    expect(tot[2] / tot[0]).toBeGreaterThan(2.6);
    expect(tot[2] / tot[0]).toBeLessThan(3.8);
  });

  it('só as plantas que já existem: samambaia, sub-bosque, moitas da F2 (com mirtilo e morango); nenhuma espécie nova', () => {
    const permitidas = new Set<string>();
    for (const n of Object.keys(RESUMO.meshes)) if (/^(Samambaias|Sub_bosque)/.test(n)) permitidas.add(n);
    for (const e of ESPECIES_F2) permitidas.add(malhaDaEspecieF2(e));
    const vistas = new Set<string>();
    let mirtilo = 0, morango = 0;
    for (const [s, x, z] of JANELAS) {
      for (const i of plano(s, x, z, 3).itens.filter((it) => it.fl1)) {
        expect(PLANTA.has(i.tipo), i.tipo).toBe(true);
        expect(permitidas.has(i.malha), i.malha).toBe(true);
        // A malha já existe no asset (o plano não cria malha).
        expect(RESUMO.meshes[i.malha]).toBeDefined();
        vistas.add(i.tipo);
        if (i.malha === 'F2_Mirtilo_0') mirtilo++;
        if (i.malha === 'F2_Morango_0') morango++;
      }
    }
    expect([...vistas].sort()).toEqual(['arbusto', 'samambaia', 'sub_bosque']);
    expect(mirtilo).toBeGreaterThan(20);
    expect(morango).toBeGreaterThan(20);
  });

  it('mais tamanhos: a camada a mais desce abaixo do menor de hoje e varia a altura à parte', () => {
    for (const tipo of ['samambaia', 'sub_bosque'] as const) {
      const hoje: number[] = [], mais: number[] = [];
      for (const [s, x, z] of JANELAS) {
        for (const i of plano(s, x, z, 2).itens) {
          if (i.tipo !== tipo || i.margem) continue;
          (i.fl1 ? mais : hoje).push(i.escala[0]);
        }
      }
      const min = (v: number[]) => Math.min(...v);
      const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
      expect(min(mais)).toBeLessThan(min(hoje) - 0.15);
      expect(min(mais)).toBeGreaterThanOrEqual(ESCALA_EXTRA[tipo][0] - 1e-9);
      expect(media(mais)).toBeLessThan(media(hoje));
    }
    const razoes = plano(42, 96, 144, 2).itens.filter((i) => i.fl1).map((i) => i.escala[1] / i.escala[0]);
    expect(Math.min(...razoes)).toBeLessThan(0.9);
    expect(Math.max(...razoes)).toBeGreaterThan(1.15);
  });

  it('espalhado por igual: a camada a mais não faz mancha (dispersão de Poisson por bloco de 8 u)', () => {
    for (const [s, x, z] of [[42, 96, 144], [99, 160, -96]] as const) {
      const { mapa } = janela(s, x, z);
      // Blocos 8×8 inteiros de floresta.
      const B = 8;
      const contagem = new Map<string, number>();
      for (let bz = 1; bz + B < mapa.altura - 1; bz += B) {
        for (let bx = 1; bx + B < mapa.largura - 1; bx += B) {
          let todo = true;
          for (let k = 0; k < B && todo; k++) for (let j = 0; j < B && todo; j++) todo = mapa.biomas?.[bz + k]?.[bx + j] === 'floresta';
          if (todo) contagem.set(`${bx},${bz}`, 0);
        }
      }
      for (const i of plano(s, x, z, 2).itens) {
        if (!i.fl1) continue;
        const bx = Math.floor(i.x) - mapa.origem[0], bz = Math.floor(i.z) - mapa.origem[1];
        const k = `${1 + Math.floor((bx - 1) / B) * B},${1 + Math.floor((bz - 1) / B) * B}`;
        if (contagem.has(k)) contagem.set(k, contagem.get(k)! + 1);
      }
      const v = [...contagem.values()];
      expect(v.length).toBeGreaterThan(15);
      const m = v.reduce((a, b) => a + b, 0) / v.length;
      const varianca = v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length;
      // Poisson: variância ≈ média (a árvore tira a célula dela; a mancha daria muito mais).
      expect(m).toBeGreaterThan(3);
      expect(varianca / m).toBeLessThan(1.8);
    }
  });

  it('fora da água, da célula da árvore e da clareira, como o de hoje', () => {
    for (const [s, x, z] of JANELAS) {
      const { veg } = janela(s, x, z);
      const celulas = new Set(veg.arvores.map((a) => `${Math.floor(a.x)},${Math.floor(a.z)}`));
      for (const i of plano(s, x, z, 3).itens.filter((it) => it.fl1)) {
        expect(aguaComBordaEm(i.x, i.z, s).borda).toBeLessThanOrEqual(-0.4);
        expect(celulas.has(`${Math.floor(i.x)},${Math.floor(i.z)}`)).toBe(false);
        for (const poi of veg.pois) expect(Math.hypot(i.x - poi.x, i.z - poi.z)).toBeGreaterThanOrEqual(poi.raio);
      }
    }
  });

  it('a camada a mais fica no fim de cada grupo (a etapa do TESTE DE GPU desenha só as de antes)', () => {
    const p = plano(42, 96, 144, 2);
    const t = floraTipada(p);
    let comFl1 = 0;
    for (const g of t.grupos) {
      const itens = p.itens.filter((i) => i.malha === g.malha);
      expect(g.fl1 ?? 0).toBe(itens.filter((i) => i.fl1).length);
      if (g.fl1) comFl1++;
    }
    expect(comFl1).toBeGreaterThan(3);
    // Sem camada a mais o grupo não leva o campo (o plano de antes atravessa igual).
    expect(floraTipada(plano(42, 96, 144, 1)).grupos.some((g) => 'fl1' in g)).toBe(false);
  });
});

describe('FL1: a beira dos rios', () => {
  /** As plantas da beira em volta de rios: a mata (42) e o campo. */
  const AREAS: ReadonlyArray<[number, number, number, number]> = [[42, 96, 144, 80], [42, 131, 190, 40], [42, 184, 122, 40]];
  function beira(f: number) {
    definirFatorChaoMata(f);
    const out = AREAS.flatMap(([s, cx, cz, r]) => plantasDaBeiraDoRelevo(cx - r, cz - r, cx + r, cz + r, s).filter((p) => p.tipo === 'arbusto'));
    definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO);
    return out;
  }
  it('1× é a beira de antes; no 2× mais moitas, e menores; também na beira da mata', () => {
    const um = beira(1), dois = beira(2), tres = beira(3);
    expect(um.some((p) => p.fl1)).toBe(false);
    const k = (p: { x: number; z: number }) => `${p.x},${p.z}`;
    expect(dois.filter((p) => !p.fl1).map(k)).toEqual(um.map(k));
    process.stdout.write(`FL1 beira: moitas 1× ${um.length} · 2× ${dois.length} · 3× ${tres.length}\n`);
    expect(dois.length).toBeGreaterThan(1.6 * um.length);
    expect(tres.length).toBeGreaterThan(dois.length);
    const novas = dois.filter((p) => p.fl1);
    for (const p of novas) {
      expect(p.escala).toBeGreaterThanOrEqual(BEIRA_EXTRA.escala[0] - 1e-9);
      expect(p.escala).toBeLessThanOrEqual(BEIRA_EXTRA.escala[1] + 1e-9);
      expect(-aguaComBordaEm(p.x, p.z, 42).borda).toBeGreaterThan(0.6);
    }
    const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    expect(media(novas.map((p) => p.escala))).toBeLessThan(Math.min(...um.map((p) => p.escala)));
    // Na beira da mata (onde antes não havia moita da beira).
    const naMata = novas.filter((p) => mataEm(Math.floor(p.x / 2) * 2 + 1, Math.floor(p.z / 2) * 2 + 1, 42) > MATA_CAMPO);
    expect(naMata.length).toBeGreaterThan(10);
  });
});

describe('FL1: flores e folhagem rasteira na mata', () => {
  /** Mata seca em toda parte (z > 100 é floresta), sem água. */
  const mata: MundoCena = {
    prof: () => 0, bioma: (_x: number, z: number) => (z > 100 ? 'floresta' : 'planicie'), junco: () => null,
    tronco: () => null,
  } as unknown as MundoCena;
  function contar(f: number, z: number): number {
    definirFatorChaoMata(f);
    const c = new CenarioVivo(5);
    c.refazer(0, z, mata, { posicao: 1, noite: false });
    const n = c.plantas.length;
    definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO);
    return n;
  }
  it('na mata o 2× e o 3× somam rasteira espalhada; no campo nada muda', () => {
    const [m1, m2, m3] = [1, 2, 3].map((f) => contar(f, 400));
    process.stdout.write(`FL1 rasteira na mata (anel de ${DEFS_CENA.manchas.raio_m} m, verão): 1× ${m1} · 2× ${m2} · 3× ${m3}\n`);
    expect(m2 / m1).toBeGreaterThan(1.6);
    expect(m3).toBeGreaterThan(m2);
    expect(contar(2, -400)).toBe(contar(1, -400));
  });
});

describe('FL1: os lugares do teste guiado', () => {
  it('o meio da mata é floresta longe da água; a beira na mata fica rente a um rio', () => {
    const { mapa } = janela(42, 96, 144);
    const meio = lugarNaMata(mapa, 'meio', 136, 184)!;
    expect(meio).not.toBeNull();
    expect(biomaDe(mapa, meio.x, meio.z)).toBe('floresta');
    expect(aguaComBordaEm(meio.x, meio.z, 42).borda).toBeLessThanOrEqual(-MEIO_LONGE_AGUA);
    const beira = lugarNaMata(mapa, 'beira', 136, 184)!;
    expect(beira).not.toBeNull();
    const d = -aguaComBordaEm(beira.x, beira.z, 42).borda;
    expect(d).toBeGreaterThanOrEqual(BEIRA_FAIXA[0]);
    expect(d).toBeLessThanOrEqual(BEIRA_FAIXA[1]);
  });
});

describe('FL1: custo por chunk (o caminho do jogo: preparo do Worker)', () => {
  it('plantas, triângulos e chamadas a mais no 1×, 2× e 3×', () => {
    const linhas: string[] = [];
    const res: Record<number, { plantas: number; tri: number; chamadas: number; chunks: number }> = {};
    for (const f of [1, 2, 3]) {
      definirFatorChaoMata(f);
      let plantas = 0, tri = 0, chamadas = 0, chunks = 0;
      for (const [s, x, z] of [[42, 96, 144], [99, 160, -96]] as const) {
        const d = prepararJanela(x, z, s, chunksDaJanela(x, z), [], 'f1', RESUMO);
        for (const fl of d.floras!) {
          chunks++;
          tri += fl.flora.triangulos;
          plantas += (fl.flora.contagens.samambaia ?? 0) + (fl.flora.contagens.sub_bosque ?? 0) + (fl.flora.contagens.arbusto ?? 0);
          // Cada grupo é uma chamada na tela e, com sombra, outra no mapa de sombra.
          for (const g of fl.flora.grupos) chamadas += g.sombra ? 2 : 1;
        }
      }
      res[f] = { plantas, tri, chamadas, chunks };
    }
    definirFatorChaoMata(FATOR_CHAO_MATA_PADRAO);
    for (const f of [2, 3]) {
      const n = res[f].chunks;
      linhas.push(`${f}×: +${((res[f].plantas - res[1].plantas) / n).toFixed(1)} plantas/chunk · +${Math.round((res[f].tri - res[1].tri) / n)} tri/chunk (+${(100 * (res[f].tri / res[1].tri - 1)).toFixed(1)} % da flora) · +${((res[f].chamadas - res[1].chamadas) / n).toFixed(2)} chamadas/chunk`);
    }
    process.stdout.write(`FL1 custo (${res[1].chunks} chunks, 42/96,144 e 99/160,-96, F1): 1× ${(res[1].plantas / res[1].chunks).toFixed(1)} plantas/chunk, ${Math.round(res[1].tri / res[1].chunks)} tri/chunk, ${(res[1].chamadas / res[1].chunks).toFixed(2)} chamadas/chunk\n  ${linhas.join('\n  ')}\n`);
    expect(res[2].plantas).toBeGreaterThan(res[1].plantas);
    // Tetos do FL1 (a otimização é o FL1b): a flora no 2× até +20 %, no 3× até +40 %.
    expect(res[2].tri / res[1].tri).toBeLessThan(1.2);
    expect(res[3].tri / res[1].tri).toBeLessThan(1.4);
    // Quase nenhum grupo novo: a camada usa as malhas que o chunk já tem, mais mirtilo e morango.
    expect((res[2].chamadas - res[1].chamadas) / res[1].chunks).toBeLessThan(2.5);
    expect(CHAO_MATA.fator).toBe(2);
    // Seis preparos de janela inteira (~9 s aqui; o runner do CI é ~3× mais lento).
  }, 120_000);
});
