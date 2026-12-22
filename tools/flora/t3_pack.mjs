// T3: o pacote da folhagem E — `web/public/data/flora_t3.json` (as copas
// `Folhas_*` em ramos + billboards) e `flora_t3_atlas.png` (o atlas). Gerado
// junto com o estilo por `node tools/flora/cli-estilo.mjs`.
import { emRamos } from './geometry.mjs';
import { ARVORES, generate } from './cli.mjs';
import { generateF1 } from './cli-f1.mjs';
import { generateFrias } from './frias.mjs';
import { ATLAS, CONTORNO_T3, T3, contornosT3, copaT3, especieDaCopa, gerarAtlas, png } from './t3.mjs';

/**
 * As copas de todas as árvores (F0 e F1), mesmas sementes e nomes dos assets
 * do jogo; com `frias`, só as de abeto e pinheiro (GL3a), que vão no
 * `flora_frias.json` (o jogo ainda não as usa e não as baixa).
 */
export function copasT3(registro, { frias = false } = {}) {
  const todas = emRamos(() => {
    if (frias) return generateFrias(registro, undefined, { plantas: false }).meshes;
    const meshes = {};
    for (const especie of ARVORES) Object.assign(meshes, generate(especie));
    Object.assign(meshes, generateF1(registro).meshes);
    return meshes;
  });
  const copas = {};
  for (const nome of Object.keys(todas).filter(n => n.startsWith('Folhas_')).sort((a, b) => a.localeCompare(b, 'en'))) {
    const especie = especieDaCopa(nome);
    if (especie) copas[nome] = copaT3(todas[nome], especie);
    else console.warn(`t3: ${nome} fica fora do pacote (espécie fora do atlas ${frias ? 'frio' : 'do jogo'})`);
  }
  return copas;
}

/** `atlas`: o do jogo já gerado, para quem também grava ou confere o PNG. */
export function empacotarT3(registro, atlas = gerarAtlas()) {
  const meshes = copasT3(registro);
  let triangulos = 0;
  for (const m of Object.values(meshes)) triangulos += m.tri;
  return {
    _leia: 'Folhagem E (T3) gerada por `node tools/flora/cli-estilo.mjs`: as copas Folhas_* em cartões de ramo (uv no atlas flora_t3_atlas.png) e billboards de volume (b = canto x, canto y, lado, sorteio da queda; lado 0 = cartão) e, em contornos, o polígono ajustado de cada célula de ramo e de tufo (AC7b: x, y na célula; o jogo troca o cartão por ele). Substitui as copas do estilo nas qualidades alta e média. Não editar à mão.',
    meta: { origem: 'oficina F0 + F1 em ramos (tools/flora/t3.mjs)', t3: T3, atlas: { arquivo: 'flora_t3_atlas.png', largura: ATLAS.largura, altura: ATLAS.altura, ganho: ATLAS.ganho }, contorno: CONTORNO_T3, malhas: Object.keys(meshes).length, triangulos },
    // AC7b: o polígono ajustado de cada célula de ramo e de tufo (o jogo troca o cartão por ele: `ajustarCartoesT3`).
    contornos: contornosT3(atlas),
    meshes,
  };
}

export function atlasPng(atlas = gerarAtlas()) { return png(atlas); }
