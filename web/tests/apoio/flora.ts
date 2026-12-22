import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import camera3dJson from '../../../dados/camera3d.json';
import folhagemJson from '../../../dados/folhagem.json';
import type { ChaoUniforms } from '../../src/chao_view';
import { criarSistemaFlora, lerEstilo, montarFloraBase, montarFloraF1, type FloraAsset, type SistemaFlora } from '../../src/flora_detalhada';
import { criarFolhagem } from '../../src/folhagem_view';
import { criarOclusao } from '../../src/oclusao_view';

/** Um arquivo de `public/data`, lido do disco. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const lerDado = (arquivo: string): any => JSON.parse(readFileSync(`public/data/${arquivo}`, 'utf8'));

/**
 * O asset da flora montado pelas funções do jogo, com os JSON do disco.
 * `estilo: false` é o jogo sem o `flora_estilo.json`: só as árvores F0 e F1,
 * sem as plantas da F2. `ler` troca a fonte (a oficina, em `copas_classicas`).
 */
export function floraDoJogo({ estilo = true, ler = lerDado } = {}): FloraAsset {
  return montarFloraF1(
    montarFloraBase(ler('flora.json')),
    ler('flora_f1.json'),
    estilo ? lerEstilo(ler('flora_estilo.json')) : null,
  );
}

/** O sistema da flora em Node: vento parado no tempo, folhagem e oclusão dos dados do jogo, chão vazio. */
export function criarFloraDeTeste(asset: FloraAsset): SistemaFlora {
  return criarSistemaFlora({
    asset,
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.3 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
  });
}
