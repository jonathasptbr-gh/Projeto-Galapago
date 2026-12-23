import { describe, expect, it } from 'vitest';
import aguaJson from '../../dados/agua.json';
import terrenosJson from '../../dados/terrenos.json';
import {
  aguaSobreSelo,
  campoAguaDaJanela,
  celulaInicial,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  origemDoSelo,
} from '../src/mundo_chunks';
import { Agua, FATOR_NADO, PROF_NADO, fatorVau } from '../src/sim/agua';
import { Mundo, SUPERFICIE, type Terrenos } from '../src/sim/mundo';
import { SEMENTE_MUNDO, TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { chunkDeCelula } from '../src/sim/mapa/chunk';
import {
  RAIO_SOLTURA,
  FAIXA_AGUA,
  pesoAguaEditavel,
  SELO_RELEVO,
  aplicarEdicoes,
  trechoSolto,
  type EdicaoRelevo,
} from '../src/sim/mapa/edicao_relevo';
import { gerarJanela, type MapaGerado } from '../src/sim/mapa/janela';
import { coberturaNaCheia } from '../src/sim/agua_poca';
import { aguaComBordaEm, aguaFixaEm } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';
import { geometriaPocas } from '../src/agua_relevo_view';

const S = SEMENTE_MUNDO;
const VIZ = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Todas as células de água a até `RAIO_SOLTURA` são de rio (sem lago perto)? */
function soRio(mapa: MapaGerado, x: number, z: number): boolean {
  // Inteiro: com RAIO_SOLTURA = 4,5 o laço andava em linhas fracionárias e não conferia nada.
  const R = Math.ceil(RAIO_SOLTURA);
  for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
    if (mapa.celulas[z + dz]?.[x + dx] !== '~') continue;
    if (aguaFixaEm(mapa.origem[0] + x + dx + 0.5, mapa.origem[1] + z + dz + 0.5, S)?.tipo !== 'rio') return false;
  }
  return true;
}

/**
 * Uma célula de RIO longe da borda e a margem seca ao lado dela; com
 * `trechoSimples`, num trecho só de rio (sem lago no raio solto). Só trecho
 * largo (A8: a nascente virou fio d'água de ~1 célula, onde aterro e costura
 * não têm o que medir): ≥ 12 células de água no 5×5 em volta.
 */
function trechoDeRio(mapa: MapaGerado, trechoSimples = false, aceita?: (x: number, z: number) => boolean) {
  for (let z = 14; z < mapa.altura - 14; z++) {
    for (let x = 14; x < mapa.largura - 14; x++) {
      if (mapa.celulas[z][x] !== '~') continue;
      const f = aguaFixaEm(mapa.origem[0] + x + 0.5, mapa.origem[1] + z + 0.5, S);
      if (f?.tipo !== 'rio') continue;
      if (trechoSimples && !soRio(mapa, x, z)) continue;
      let largura = 0;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (mapa.celulas[z + dz][x + dx] === '~') largura++;
      if (largura < 12) continue;
      if (aceita && !aceita(x, z)) continue;
      for (const [dx, dz] of VIZ) {
        const mx = x + dx, mz = z + dz;
        if (mapa.celulas[mz][mx] !== '~') return { rio: { x, y: z }, margem: { x: mx, y: mz }, nivel: f.nivel };
      }
    }
  }
  throw new Error('janela sem rio');
}

/** O canto da janela com um rio largo mais perto do começo do jogo. */
let comRio: readonly [number, number] | null = null;
function janela(dx = 0, dz = 0) {
  if (!comRio) {
    const [ox, oz] = origemDoSelo(S), voltas: [number, number][] = [];
    for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) voltas.push([i * 48, j * 48]);
    voltas.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    comRio = voltas.map(([a, b]) => [ox + a, oz + b] as const).find(([x, z]) => {
      try { return !!trechoDeRio(gerarJanela(x, z, S)); } catch { return false; }
    }) ?? [ox, oz];
  }
  return gerarJanela(comRio[0] + dx, comRio[1] + dz, S);
}

/**
 * Princípio procedural: o caso (trecho só de rio, com declive, com costura…)
 * é procurado pela regra em várias janelas em volta do selo, não numa
 * janela fixa — desde a N6 o rio do início passa por uma planície com
 * lagoas e o trecho simples pode estar em outra janela.
 */
const JANELAS = [[0, 0], [48, 0], [-48, 0], [0, 48], [0, -48], [48, 48], [-48, -48], [48, -48], [-48, 48]] as const;
function trechoNaRegra(trechoSimples: boolean, aceita: (mapa: MapaGerado) => (x: number, z: number) => boolean) {
  for (const [dx, dz] of JANELAS) {
    const mapa = janela(dx, dz);
    try {
      return { dx, dz, mapa, ...trechoDeRio(mapa, trechoSimples, aceita(mapa)) };
    } catch {
      // sem o caso nesta janela: a próxima
    }
  }
  throw new Error('nenhuma janela com o trecho');
}

const mundo = (m: MapaGerado, c: { x: number; y: number }) => [m.origem[0] + c.x + 0.5, m.origem[1] + c.y + 0.5] as const;

function rodar(agua: Agua, segundos: number) {
  for (let i = 0; i < segundos * 30; i++) agua.passo(1 / 30);
}

describe('água de grade — soltar e fronteira que alimenta', () => {
  it('a fronteira enche a vizinha mais baixa até o nível dela, sem perder água, e sorve a mais alta', () => {
    const a = new Agua(3, 1);
    for (const x of [0, 1, 2]) a.definirChao({ x, y: 0 }, x === 0 ? 1 : 0.5);
    a.rio({ x: 0, y: 0 }, 0.2, { x: 1, y: 0 }, 0.9); // superfície 1,2
    a.rio({ x: 2, y: 0 }, 0.1); // jusante: superfície 0,6
    expect(a.soltar({ x: 1, y: 0 })).toBe(false); // não era fixa
    a.alimentar({ x: 0, y: 0 });
    a.alimentar({ x: 1, y: 0 }); // célula comum: ignorado
    expect([...a.alimentadores]).toEqual([0]);
    for (let i = 0; i < 300; i++) a.passo(1 / 30);
    expect(a.agua[0]).toBeCloseTo(0.2, 6); // reservatório: nível constante
    expect(a.agua[1]).toBeGreaterThan(0.05); // recebe de montante
    expect(a.chao[1] + a.agua[1]).toBeLessThanOrEqual(1.2 + 0.05);
    expect(a.agua[2]).toBeCloseTo(0.1, 6); // jusante fixa: só sorve
    expect(a.soltar({ x: 2, y: 0 })).toBe(true);
    expect(a.rios.has(2)).toBe(false);
  });
});

describe('rio interativo — o trecho em volta do selo é água da grade', () => {
  it('sem selo o rio é todo fixo; com selo, solta o trecho e a fronteira alimenta', () => {
    const mapa = janela();
    const fixo = campoAguaDaJanela(mapa, aguaJson);
    expect(fixo.alimentadores.size).toBe(0);
    const { margem } = trechoDeRio(mapa);
    const [wx, wz] = mundo(mapa, margem);
    const selo: EdicaoRelevo = { x: wx, z: wz, ...SELO_RELEVO.cratera };
    aplicarEdicoes(mapa.relevo!, [selo]);
    const agua = campoAguaDaJanela(mapa, aguaJson);
    let soltas = 0;
    for (let z = 0; z < mapa.altura; z++) for (let x = 0; x < mapa.largura; x++) {
      if (mapa.celulas[z][x] !== '~') continue;
      const dentro = trechoSolto([selo], mapa.origem[0] + x + 0.5, mapa.origem[1] + z + 0.5);
      expect(agua.rios.has(z * mapa.largura + x)).toBe(!dentro);
      if (dentro) soltas++;
    }
    expect(soltas).toBeGreaterThan(5);
    expect(agua.alimentadores.size).toBeGreaterThan(0);
    for (const i of agua.alimentadores) expect(agua.rios.has(i)).toBe(true);
  });

  it('cratera na margem enche com o rio, e o trecho solto continua molhado', () => {
    const mapa = janela();
    const { rio, margem } = trechoDeRio(mapa);
    const [wx, wz] = mundo(mapa, margem);
    const selo: EdicaoRelevo = { x: wx, z: wz, ...SELO_RELEVO.cratera };
    aplicarEdicoes(mapa.relevo!, [selo]);
    const agua = campoAguaDaJanela(mapa, aguaJson);
    const i = agua.indice(margem);
    expect(agua.agua[i]).toBe(0);
    const antesRio = agua.agua[agua.indice(rio)];
    rodar(agua, 30);
    // A cratera rompeu a margem: a água do rio entra e fica.
    expect(agua.agua[i]).toBeGreaterThan(0.1);
    // O trecho solto não seca: a fronteira de cima continua alimentando.
    expect(agua.agua[agua.indice(rio)]).toBeGreaterThan(antesRio * 0.5);
  });

  it('aterro no leito represa: o trecho abaixo dele perde água', () => {
    // A7b: o trecho solto é o aterro + 1,5 célula; num rio quase plano a água
    // logo abaixo dele não tem nível mais baixo para comparar: um com declive.
    const { mapa, rio, nivel, dx, dz } = trechoNaRegra(true, (mapa) => (x, z) =>
      (aguaFixaEm(mapa.origem[0] + x + 0.5, mapa.origem[1] + z + 0.5, S)?.declive ?? 0) > 0.01);
    const [wx, wz] = mundo(mapa, rio);
    // Mesmo trecho solto: chão quase intacto (selo desprezível) × aterro.
    // Um aterro largo (raio 5): o selo de teste T6 (raio 3) cobre só o miolo
    // do leito, e a água contorna pela beira dele.
    const comparar = (altura: number) => {
      const m = janela(dx, dz);
      aplicarEdicoes(m.relevo!, [{ x: wx, z: wz, raio: 5, altura }]);
      const a = campoAguaDaJanela(m, aguaJson);
      rodar(a, 40);
      return a;
    };
    const livre = comparar(-0.001);
    const represa = comparar(1.2);
    // A7b: o trecho solto é só o aterro + 1,5 célula; abaixo dele o rio fixo
    // ao lado continua alimentando. O efeito da represa é medido no miolo do
    // aterro a jusante do centro: ali a água para de passar.
    let abaixo = 0, aguaLivre = 0, aguaRepresa = 0;
    for (let z = 0; z < mapa.altura; z++) for (let x = 0; x < mapa.largura; x++) {
      const k = z * mapa.largura + x;
      if (represa.rios.has(k) || mapa.celulas[z][x] !== '~') continue;
      const d = Math.hypot(x - rio.x, z - rio.y);
      if (d < 1.5 || d > 4) continue;
      const f = aguaFixaEm(mapa.origem[0] + x + 0.5, mapa.origem[1] + z + 0.5, S);
      if (!f || f.tipo !== 'rio' || f.nivel >= nivel - 0.005) continue;
      abaixo++;
      aguaLivre += livre.agua[k];
      aguaRepresa += represa.agua[k];
    }
    expect(abaixo).toBeGreaterThan(0);
    expect(aguaLivre).toBeGreaterThan(0);
    expect(aguaRepresa).toBeLessThan(aguaLivre * 0.8);
  });

  it('selo na janela viva e janela nova chegam ao mesmo trecho solto e ao mesmo chão', () => {
    const viva = janela();
    const vivaAgua = campoAguaDaJanela(viva, aguaJson);
    const { margem } = trechoDeRio(viva);
    const [wx, wz] = mundo(viva, margem);
    const selo: EdicaoRelevo = { x: wx, z: wz, ...SELO_RELEVO.cratera };
    aplicarEdicoes(viva.relevo!, [selo]);
    aguaSobreSelo(vivaAgua, viva, selo);
    const nova = janela();
    aplicarEdicoes(nova.relevo!, [selo]);
    const novaAgua = campoAguaDaJanela(nova, aguaJson);
    expect([...vivaAgua.rios.keys()].sort()).toEqual([...novaAgua.rios.keys()].sort());
    expect([...vivaAgua.alimentadores].sort()).toEqual([...novaAgua.alimentadores].sort());
    expect(Array.from(vivaAgua.chao)).toEqual(Array.from(novaAgua.chao));
  });

  it('o recorte visual é contínuo nas duas margens da faixa, sem mudar a física', () => {
    const selo = { x: 0, z: 0, ...SELO_RELEVO.cratera };
    expect(pesoAguaEditavel([selo], 0, 0)).toBe(1);
    expect(pesoAguaEditavel([selo], RAIO_SOLTURA, 0)).toBeCloseTo(0.5);
    expect(pesoAguaEditavel([selo], RAIO_SOLTURA + FAIXA_AGUA, 0)).toBe(0);
    expect(pesoAguaEditavel([selo], RAIO_SOLTURA - FAIXA_AGUA, 0)).toBe(1);
    expect(pesoAguaEditavel([], RAIO_SOLTURA, 0)).toBe(0);
    expect(trechoSolto([selo], RAIO_SOLTURA, 0)).toBe(false);
  });

  it('as lâminas fixa e editável compartilham nível e cobertura na costura', () => {
    // Um trecho cujo chunk ainda tem lâmina fixa fora do selo (há costura).
    const { mapa, rio } = trechoNaRegra(true, (mapa) => (x, z) => {
      const [ax, az] = mundo(mapa, { x, y: z });
      const s = { x: ax, z: az, ...SELO_RELEVO.cratera };
      const { cx, cz } = chunkDeCelula(Math.floor(ax), Math.floor(az));
      const g = geometriaAguaInterior(gerarChunkRelevo(cx, cz, S), (px, pz) => pesoAguaEditavel([s], px, pz));
      g?.dispose();
      return g !== null;
    });
    const [wx, wz] = mundo(mapa, rio);
    const selo = { x: wx, z: wz, ...SELO_RELEVO.cratera };
    aplicarEdicoes(mapa.relevo!, [selo]);
    const agua = campoAguaDaJanela(mapa, aguaJson);
    const { cx, cz } = chunkDeCelula(Math.floor(wx), Math.floor(wz));
    const c = gerarChunkRelevo(cx, cz, S, { fonte: mapa.relevo });
    const fixa = geometriaAguaInterior(c, (x, z) => pesoAguaEditavel([selo], x, z))!;
    // A7b: o trecho solto é só o selo + 1,5 célula; a costura fica perto da
    // cratera, que primeiro enche com o rio (o nível da grade volta ao do rio).
    rodar(agua, 30);
    const movel = geometriaPocas(agua, mapa);
    const pontos = new Map<string, { y: number; a: number }>();
    const posM = movel.getAttribute('position'), corM = movel.getAttribute('color');
    for (let i = 0; i < posM.count; i++) {
      pontos.set(`${posM.getX(i)},${posM.getZ(i)}`, { y: posM.getY(i), a: corM.getW(i) });
    }
    const posF = fixa.getAttribute('position'), corF = fixa.getAttribute('color');
    let pares = 0;
    for (let i = 0; i < posF.count; i++) {
      const x = posF.getX(i), z = posF.getZ(i);
      const p = pontos.get(`${x},${z}`);
      if (!p || p.a < 0.05 || corF.getW(i) < 0.05) continue;
      if (Math.hypot(x - wx, z - wz) < RAIO_SOLTURA - 0.6 ||
          Math.hypot(x - wx, z - wz) > RAIO_SOLTURA + 0.6) continue;
      // O nível só se compara onde há água fixa: no vértice seco da beira
      // (N2: a margem do rio calmo ondula e chega à várzea) as duas lâminas
      // só estendem a borda, cada uma com o seu chão.
      if (aguaFixaEm(x, z, S)) expect(Math.abs(posF.getY(i) - p.y)).toBeLessThan(0.08);
      // As duas somam 1 (a mistura), menos junto da linha d'água: o shader da
      // fixa acaba nela, e a da grade cobre de lá para fora (`coberturaNaCheia`).
      expect(p.a).toBeCloseTo(coberturaNaCheia(1 - corF.getW(i), aguaComBordaEm(x, z, S).borda), 2);
      pares++;
    }
    expect(pares).toBeGreaterThan(1);
    fixa.dispose(); movel.dispose();
  });

  it('a malha fixa esconde o trecho solto (a lâmina da grade o desenha)', () => {
    const mapa = janela();
    const { rio } = trechoDeRio(mapa);
    const [wx, wz] = mundo(mapa, rio);
    const selo: EdicaoRelevo = { x: wx, z: wz, ...SELO_RELEVO.cratera };
    const { cx, cz } = chunkDeCelula(Math.floor(wx), Math.floor(wz));
    const c = gerarChunkRelevo(cx, cz, S);
    const inteira = geometriaAguaInterior(c)!;
    const solta = geometriaAguaInterior(c, (x, z) => Number(trechoSolto([selo], x, z)));
    const tri = (g: typeof inteira | null) => (g ? g.getIndex()!.count / 3 : 0);
    expect(tri(solta)).toBeLessThan(tri(inteira));
    // Nenhum triângulo todo dentro do trecho solto (folga da borda: 1 célula).
    if (solta) {
      const pos = solta.getAttribute('position'), idx = solta.getIndex()!;
      for (let t = 0; t < idx.count; t += 3) {
        const dentro = [0, 1, 2].every((k) => {
          const v = idx.getX(t + k);
          return Math.hypot(pos.getX(v) - selo.x, pos.getZ(v) - selo.z) < RAIO_SOLTURA - 1;
        });
        expect(dentro).toBe(false);
      }
    }
    expect(cx * TAMANHO_CHUNK).toBeLessThanOrEqual(wx);
  });
});

describe('vau — a criatura entra no rio e no lago', () => {
  it('água é andável no mundo procedural, fora da janela não; mapas antigos seguem iguais', () => {
    const terrenos = terrenosJson as unknown as Terrenos;
    const mapa = janela();
    const mundo = mundoDaJanela(mapa, terrenos, gerarVegetacaoDaJanela(mapa));
    const { rio, margem } = trechoDeRio(mapa);
    expect(mundo.andavel(rio, SUPERFICIE)).toBe(true);
    expect(mundo.podeAndar(margem, rio, SUPERFICIE)).toBe(true);
    expect(mundo.andavel({ x: -1, y: 0 }, SUPERFICIE)).toBe(false);
    expect(mundo.andavel({ x: mapa.largura, y: 0 }, SUPERFICIE)).toBe(false);
    // A legenda original (mapas de teste NATUREZA) não muda.
    const antigo = new Mundo({ celulas: ['~,'] }, terrenos);
    expect(antigo.andavel({ x: 0, y: 0 }, SUPERFICIE)).toBe(false);
    // O início continua em seco.
    const ini = celulaInicial(mapa, mundo, S);
    expect(mapa.celulas[ini.y][ini.x]).not.toBe('~');
  });

  it('a marcha cai com a profundidade e para de cair onde não dá pé', () => {
    expect(fatorVau(0)).toBe(1);
    expect(fatorVau(0.03)).toBe(1);
    const meio = fatorVau(PROF_NADO / 2);
    expect(meio).toBeLessThan(1);
    expect(meio).toBeGreaterThan(FATOR_NADO);
    expect(fatorVau(PROF_NADO)).toBe(FATOR_NADO);
    expect(fatorVau(2)).toBe(FATOR_NADO);
    expect(fatorVau(Number.NaN)).toBe(1);
    for (let p = 0; p < 1; p += 0.01) expect(fatorVau(p + 0.01)).toBeLessThanOrEqual(fatorVau(p));
  });
});
