import { describe, expect, it } from 'vitest';
import terrenosJson from '../../dados/terrenos.json';
import floraJson from '../public/data/flora.json';
import type { FloraAsset } from '../src/flora_detalhada';
import { planejarFlora } from '../src/sim/flora_plano';
import {
  gerarVegetacaoDaJanela,
  limparCrateraDaJanela,
  mundoDaJanela,
  origemDoSelo,
} from '../src/mundo_chunks';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { chunkDeCelula } from '../src/sim/mapa/chunk';
import {
  SELO_RELEVO,
  aplicarEdicoes,
  crateras,
  fundoDeCratera,
  removerArvoresDasCrateras,
  terraDeCratera,
  type CampoEditavel,
  type EdicaoRelevo,
} from '../src/sim/mapa/edicao_relevo';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { descreverBacia } from '../src/sim/mapa/hidrografia';
import { baciaEm } from '../src/sim/mapa/bacia';
import { gerarJanela } from '../src/sim/mapa/janela';
import { baseJogo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { gerarRegiao } from '../src/sim/mapa/regiao';
import { SUPERFICIE, type Terrenos } from '../src/sim/mundo';

const SEMENTE = 42;
const ASSET = floraJson as unknown as FloraAsset;
const terrenos = terrenosJson as unknown as Terrenos;

/** Uma cratera de teste sobre a primeira árvore da janela do início. */
function cenario() {
  const origem = origemDoSelo(SEMENTE);
  const mapa = gerarJanela(origem[0], origem[1], SEMENTE);
  const antes = gerarVegetacaoDaJanela(mapa);
  const alvo = antes.arvores.find((a) => {
    const lx = a.x - origem[0], lz = a.z - origem[1];
    return lx > 20 && lz > 20 && lx < 60 && lz < 60;
  })!;
  const selo: EdicaoRelevo = { x: alvo.x, z: alvo.z, ...SELO_RELEVO.cratera };
  return { origem, mapa, antes, alvo, selo };
}

describe('T6 — fundo de cratera sem vegetação, chão de terra e escombros', () => {
  it('terra e fundo seguem o rebaixo: miolo sim, borda e fora não', () => {
    const e: EdicaoRelevo = { x: 0, z: 0, ...SELO_RELEVO.cratera };
    expect(terraDeCratera([e], 0, 0)).toBe(1);
    expect(fundoDeCratera([e], 0, 0)).toBe(true);
    expect(fundoDeCratera([e], 2.9, 0)).toBe(false);
    expect(terraDeCratera([e], 3.2, 0)).toBe(0);
    // Aterro não vira terra revolvida.
    expect(terraDeCratera([{ x: 0, z: 0, ...SELO_RELEVO.aterro }].filter((s) => s.altura < 0), 0, 0)).toBe(0);
  });

  it('o chão do chunk vira terra no fundo e fica igual longe da cratera', () => {
    const { selo } = cenario();
    const { cx, cz } = chunkDeCelula(Math.floor(selo.x), Math.floor(selo.z));
    const limpo = gerarChunkRelevo(cx, cz, SEMENTE);
    const cratera = gerarChunkRelevo(cx, cz, SEMENTE, { edicoes: [selo] });
    const r = limpo.campo.resolucao, lado = TAMANHO_CHUNK * r + 1;
    const v = (x: number, z: number) => (Math.round((z - cz * TAMANHO_CHUNK) * r) * lado + Math.round((x - cx * TAMANHO_CHUNK) * r)) * 4;
    expect(cratera.pesos[v(selo.x, selo.z)]).toBeGreaterThan(240);
    let iguais = 0, longe = 0;
    for (let i = 0; i < lado * lado; i++) {
      const x = cx * TAMANHO_CHUNK + (i % lado) / r, z = cz * TAMANHO_CHUNK + Math.floor(i / lado) / r;
      if (Math.hypot(x - selo.x, z - selo.z) < selo.raio + 0.5) continue;
      longe++;
      if ([0, 1, 2, 3].every((k) => cratera.pesos[i * 4 + k] === limpo.pesos[i * 4 + k])) iguais++;
    }
    expect(iguais).toBe(longe);
  });

  it('leito de lago é terra com um pouco do bioma, nunca a areia pura de antes', () => {
    const { gx, gz } = baciaEm(0, 0, SEMENTE);
    const b = descreverBacia(gx, gz, SEMENTE, baseJogo);
    const { cx, cz } = chunkDeCelula(Math.floor(b.lagoX), Math.floor(b.lagoZ));
    const c = gerarChunkRelevo(cx, cz, SEMENTE);
    const r = c.campo.resolucao, lado = TAMANHO_CHUNK * r + 1;
    const ix = Math.round((Math.floor(b.lagoX) + 0.5 - cx * TAMANHO_CHUNK) * r);
    const iz = Math.round((Math.floor(b.lagoZ) + 0.5 - cz * TAMANHO_CHUNK) * r);
    const k = (iz * lado + ix) * 4;
    expect(c.pesos[k]).toBeGreaterThan(150);
    expect(c.pesos[k]).toBeLessThan(255);
    expect(c.pesos[k + 1] + c.pesos[k + 2] + c.pesos[k + 3]).toBeGreaterThan(30);
  });

  it('grama sai do fundo da cratera e fica em volta', () => {
    const { mapa, selo } = cenario();
    const { cx, cz } = chunkDeCelula(Math.floor(selo.x), Math.floor(selo.z));
    const conta = (campo: CampoEditavel | undefined) => {
      const lote = gramaDosChunks([[cx, cz]], SEMENTE, undefined, campo)[0].lote;
      let fundo = 0, total = 0;
      for (const [m, n] of [[lote.matrizesCartoes, lote.cartoes], [lote.matrizesTufos, lote.tufos], [lote.matrizesFlores, lote.flores]] as const) {
        for (let i = 0; i < n; i++) {
          total++;
          if (fundoDeCratera([selo], m[i * 16 + 12], m[i * 16 + 14])) fundo++;
        }
      }
      return { fundo, total };
    };
    const semCratera = conta(mapa.relevo);
    const campo = structuredClone(mapa.relevo!) as CampoEditavel;
    aplicarEdicoes(campo, [selo]);
    expect(campo.crateras).toEqual([selo]);
    const comCratera = conta(campo);
    expect(semCratera.fundo).toBeGreaterThan(0);
    expect(comCratera.fundo).toBe(0);
    expect(comCratera.total).toBeGreaterThan(semCratera.total * 0.8);
  });

  it('árvore e sub-bosque saem do fundo; nascem escombros', () => {
    const { antes, selo } = cenario();
    const { cx, cz } = chunkDeCelula(Math.floor(selo.x), Math.floor(selo.z));
    const regiao = gerarRegiao(cx * TAMANHO_CHUNK - 1, cz * TAMANHO_CHUNK - 1, 18, 18, SEMENTE);
    const sem = planejarFlora(regiao, antes, ASSET);
    const com = planejarFlora(regiao, antes, ASSET, { crateras: [selo] });
    const noFundo = (p: typeof sem) => p.itens.filter((i) => i.tipo !== 'rocha' && fundoDeCratera([selo], i.x, i.z));
    expect(noFundo(sem).length).toBeGreaterThan(0);
    expect(noFundo(com)).toEqual([]);
    const escombros = com.itens.filter((i) => i.tipo === 'rocha' && fundoDeCratera([selo], i.x, i.z) && i.escala[0] < 0.3);
    expect(escombros.length).toBeGreaterThanOrEqual(3);
    // A7b: os escombros vêm marcados (a água não desenha anel em volta deles).
    const marcados = com.itens.filter((i) => i.escombro);
    expect(marcados.length).toBeGreaterThanOrEqual(3);
    for (const e of marcados) expect(e.tipo).toBe('rocha');
    expect(sem.itens.some((i) => i.escombro)).toBe(false);
  });

  it('a janela viva perde a árvore (lista e colisão) e a janela nova já nasce sem ela', () => {
    const { origem, mapa, alvo, selo } = cenario();
    const veg = gerarVegetacaoDaJanela(mapa);
    const mundo = mundoDaJanela(mapa, terrenos, veg);
    const celula = { x: Math.floor(alvo.x - origem[0]), y: Math.floor(alvo.z - origem[1]) };
    expect(mundo.bloqueio(celula, SUPERFICIE)).toBe('objeto');
    expect(limparCrateraDaJanela(mapa, veg, mundo, [selo])).toBeGreaterThan(0);
    expect(veg.arvores.some((a) => fundoDeCratera([selo], a.x, a.z))).toBe(false);
    expect(mundo.bloqueio(celula, SUPERFICIE)).not.toBe('objeto');
    // Janela nova com o campo editado: a vegetação pura já vem sem a árvore.
    const nova = gerarJanela(origem[0], origem[1], SEMENTE);
    aplicarEdicoes(nova.relevo!, [selo]);
    const vegNova = gerarVegetacaoDaJanela(nova);
    expect(vegNova.arvores.some((a) => fundoDeCratera([selo], a.x, a.z))).toBe(false);
    expect(vegNova.arvores.length).toBe(veg.arvores.length);
  });

  it('B2: o preparo do Worker tira a árvore do fundo como o caminho síncrono', () => {
    const { origem, selo } = cenario();
    // `prepararJanela` sem chunks: só mapa e vegetação (a parte que importa).
    const pre = prepararJanela(origem[0], origem[1], SEMENTE, [], [selo]);
    expect(pre.vegetacao.arvores.some((a) => fundoDeCratera([selo], a.x, a.z))).toBe(false);
    const sinc = gerarJanela(origem[0], origem[1], SEMENTE);
    aplicarEdicoes(sinc.relevo!, [selo]);
    const vegSinc = gerarVegetacaoDaJanela(sinc);
    expect(pre.vegetacao.arvores).toEqual(vegSinc.arvores);
  });

  it('B2: selo feito com o pedido no Worker sai na construção da Mundo (sem árvore fantasma)', () => {
    // A corrida: o Worker preparou SEM o selo; o `main` remove as árvores das
    // crateras de todas as edições antes da `Mundo` (`construir.mundo`).
    const { origem, alvo, selo } = cenario();
    const pre = prepararJanela(origem[0], origem[1], SEMENTE, [], []);
    expect(pre.vegetacao.arvores.some((a) => fundoDeCratera([selo], a.x, a.z))).toBe(true);
    removerArvoresDasCrateras(pre.vegetacao, crateras([selo]));
    const mundo = mundoDaJanela(pre.mapa, terrenos, pre.vegetacao);
    const celula = { x: Math.floor(alvo.x - origem[0]), y: Math.floor(alvo.z - origem[1]) };
    expect(mundo.bloqueio(celula, SUPERFICIE)).not.toBe('objeto');
  });
});
