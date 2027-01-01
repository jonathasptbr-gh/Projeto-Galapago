import * as THREE from 'three';
import estiloJson from '../../../dados/estilo.json';
import superficieJson from '../../../dados/superficie.json';
import { criarChao } from '../../src/chao_view';
import { lerEstilo } from '../../src/estilo';
import { criarFundoVivo } from '../../src/fundo_vivo_view';
import { criarSistemaGrama } from '../../src/grama_view';
import { criarMontagemDeChunk, type CriarChunk } from '../../src/montagem_chunk';
import { criarNuvens } from '../../src/nuvens';
import { criarMaterialRelevo } from '../../src/relevo_view';
import { resumoDaFlora } from '../../src/sim/flora_plano';
import type { EdicaoRelevo } from '../../src/sim/mapa/edicao_relevo';
import { criarFloraDeTeste, floraDoJogo } from './flora';

/** A montagem de um chunk do jogo, sem a cena em volta: um chunk no lugar dos 25 do boot. */
export function montagemDeTeste(edicoes: readonly EdicaoRelevo[] = []): CriarChunk {
  const nuvens = criarNuvens(), chaoMat = new THREE.MeshLambertMaterial(), chao = criarChao(chaoMat, superficieJson, nuvens), asset = floraDoJogo(), resumo = resumoDaFlora(asset);
  return criarMontagemDeChunk({
    chao,
    chaoMat,
    nuvens,
    materialRelevo: criarMaterialRelevo(chao.uniforms, superficieJson, nuvens),
    materialRelevoBeira: criarMaterialRelevo(chao.uniforms, superficieJson, nuvens),
    matAguaInterior: new THREE.MeshBasicMaterial(),
    fundoVivo: criarFundoVivo(chao.uniforms, nuvens, { uBeiraCheia: { value: 0 }, uBeiraSecura: { value: 0 } }),
    sistemaGrama: criarSistemaGrama(chao.uniforms, superficieJson, nuvens),
    sistemaFlora: criarFloraDeTeste(asset),
    estiloChao: lerEstilo(estiloJson).chao,
    edicoes: () => edicoes,
    resumoFlora: () => resumo,
  });
}
