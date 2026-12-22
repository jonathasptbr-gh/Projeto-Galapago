import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import camera3dJson from '../../../dados/camera3d.json';
import folhagemJson from '../../../dados/folhagem.json';
import type { ChaoUniforms } from '../../src/chao_view';
import { criarSistemaFlora, lerEstilo, montarFloraBase, montarFloraF1, type FloraAsset, type SistemaFlora } from '../../src/flora_detalhada';
import type { ContornosT3, MalhaT3 } from '../../src/copa_t3_view';
import { lerFloraT3 } from '../../src/flora_t3_bin';
import { criarFolhagem } from '../../src/folhagem_view';
import { criarOclusao } from '../../src/oclusao_view';

/** Um arquivo de `public/data`, lido do disco. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const lerDado = (arquivo: string): any => JSON.parse(readFileSync(`public/data/${arquivo}`, 'utf8'));

/** O `flora_t3.bin` como vem do servidor. */
export const ARQUIVO_T3 = readFileSync('public/data/flora_t3.bin');
/** As copas T3 e os contornos, lidos dele. */
export function lerT3(): { meshes: Record<string, MalhaT3>; contornos: ContornosT3 } {
  const t3 = lerFloraT3(gunzipSync(ARQUIVO_T3));
  return { meshes: Object.fromEntries(t3.nomes.map((n) => [n, t3.malha(n)!])), contornos: t3.contornos };
}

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
