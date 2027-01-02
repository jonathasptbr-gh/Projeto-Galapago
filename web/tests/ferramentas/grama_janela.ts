import * as THREE from 'three';
import type { NuvensUniforms } from '../../src/nuvens';
import type { ChaoUniforms } from '../../src/chao_view';
import { criarSistemaGrama, type Grama } from '../../src/grama_view';
import type { GramaOpcoes } from '../../src/sim/grama_lote';
import { instanciarGrama, prepararCamposGrama } from '../apoio/de_uma_vez';
import { lerGrama } from '../../src/sim/vegetacao';

/**
 * A GRAMA DE UMA JANELA, só para os testes: prepara os campos do mapa inteiro,
 * semeia e monta as malhas sobre um sistema próprio, com a máscara ligada no
 * chão (`tMascaraGrama`) e a paleta da primavera. O jogo monta a grama por
 * chunk (`criarSistemaGrama().malhas`, em `mundo_chunks.ts`); aqui a prova
 * fica num mapa pequeno e conhecido.
 *
 * `chao` são os uniforms do `chao_view` (o canto do mundo vem de
 * `uChaoOrigem`, como no chão); `cfg` é o `dados/superficie.json` inteiro.
 */
export function criarGrama(
  celulas: string[],
  chao: ChaoUniforms,
  cfg: unknown,
  nuvens?: NuvensUniforms,
  opcoes: GramaOpcoes = {}
): Grama {
  const g = lerGrama(cfg);
  const v = chao?.uChaoOrigem?.value as THREE.Vector2 | undefined;
  const origem: [number, number] =
    v && Number.isFinite(v.x) && Number.isFinite(v.y) ? [v.x, v.y] : [g.origem[0], g.origem[1]];
  const campos = prepararCamposGrama(celulas, {
    origem,
    terrenos: opcoes.terrenos,
    yNivel1: opcoes.yNivel1,
    niveis: opcoes.niveis,
  });
  const lote = instanciarGrama(campos, cfg);
  const sistema = criarSistemaGrama(chao, cfg, nuvens);
  const mascara = sistema.mascara(campos.mascara, campos.largura, campos.altura);
  if (chao.tMascaraGrama) chao.tMascaraGrama.value = mascara;
  else chao.tMascaraGrama = { value: mascara };
  const m = sistema.malhas(lote, campos.origem);
  sistema.atualizar(0, null);
  return {
    mesh: m.grupo,
    camadas: m.camadas,
    mascara,
    atualizar: sistema.atualizar,
    uniforms: sistema.uniforms,
    quenteEm: sistema.quenteEm,
    coberto: sistema.coberto,
    alturaEm: sistema.alturaEm,
    terraSolta: sistema.terraSolta,
    pisar: sistema.pisar,
    tufos: lote.tufos,
    cartoes: lote.cartoes,
    flores: lote.flores,
    dispose: () => {
      mascara.dispose();
      m.dispose();
    },
  };
}
