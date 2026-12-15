/**
 * CHAVES DAS OTIMIZAÇÕES DO QUADRO (L0.1, estudo de 2026-12-15).
 *
 * Cada otimização tem o caminho antigo e o novo no mesmo build: a captura
 * (`__GALAPAGO__.otim`) desliga uma chave, desenha o MESMO quadro e compara
 * byte a byte. Ligadas por padrão; o jogo nunca as mexe. Fatias novas
 * acrescentam a sua chave aqui, lida no ponto da mudança.
 */
export const OTIM = {
  /** L1.9: sem passe de sombra com o sol (ou a sombra) em intensidade 0 e os feixes sem ler o mapa. */
  pularSombraApagada: true,
  /** L1.10: profundidade da sombra sem escrever cor (`colorWrite`) e a cor do mapa descartada. */
  sombraSemCor: true,
  /** L1.3a: material de profundidade compartilhado por variante (sem troca de programa no passe). */
  profundidadePorVariante: true,
  /** L1.8: sem os `clear()` que o fundo da cena e o `autoClear` já fazem. */
  semClearsRepetidos: true,
  /** L1.3b: malha instanciada com 0 instâncias fica invisível (fogo, caminho). */
  esconderVazias: true,
  /** L1.7: poças sem triângulo ficam invisíveis (e não copiam o fundo da água). */
  pocasVaziasInvisiveis: true,
  /**
   * L1.11 [C]: os feixes leem a matriz e o mapa da sombra DEPOIS do passe dela
   * (os do próprio quadro). Desligada, volta a cópia de antes do passe (a
   * matriz do quadro anterior: desalinha em movimento).
   */
  matrizFeixesDoQuadro: true,
  // --- CPU: checagens repetidas por quadro (todas com o mesmo número) ---
  /** L1.1/L1.5/N3: o teto do nível da água pula a hidrografia (câmera, chão, corpo, respingo). */
  tetoDaAgua: true,
  /** L1.5: memória de 1 entrada da água fixa por ponto (correnteza, cada pata) e chave das bocas sem texto. */
  memoDaAgua: true,
  /** L1.5: os marcadores do corpo só leem a altura do chão quando algum aparece. */
  alturaSoComMarcador: true,
  /** L1.13b: patas e peito pela matriz de mundo já feita no quadro (sem refazer a cadeia). */
  ossosDoQuadro: true,
  /** L1.13c: o estado do relógio depois do avanço é calculado uma vez. */
  estadoUmaVez: true,
  /** L1.13d: com céu, só o `ceu.atualizar` põe o sol no foco. */
  umSolSo: true,
  /** L1.4: a altura do chão de cada pontinho da rota é guardada. */
  cacheCaminho: true,
  /** L1.6: fogo apagado sem montar o ambiente nem subir os buffers vazios. */
  fogoApagado: true,
  /** L1.2: cena e contêineres sem `matrixAutoUpdate` (sem recalcular ~980 matrizes por quadro). */
  congelarCena: true,
  /** N1: obstáculos da água achatados uma vez por janela e os mais perto só quando o ponto muda. */
  obstaculosMemo: true,
  /** N2: janela seca não refaz a malha vazia das poças a cada região da câmera. */
  pocasSecas: true,
  /** N4: respingos sem gota viva não preenchem os buffers. */
  respingosVazios: true,
  /** L1.13f: cobertura de copa das partículas por grade de 4 u e memória do foco. */
  copaEmGrade: true,
  /** L1.13a: a varredura do splat para a casca sai assim que a resposta já é "aparece". */
  cascaSaiCedo: true,
};

export type ChaveOtim = keyof typeof OTIM;
