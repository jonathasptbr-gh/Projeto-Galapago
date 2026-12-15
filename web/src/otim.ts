/**
 * CHAVES DAS OTIMIZAÇÕES DO QUADRO (L0.1, estudo de 2026-12-15).
 *
 * Cada otimização tem o caminho antigo e o novo no mesmo build: a captura
 * (`__GALAPAGO__.otim`) desliga uma chave, desenha o MESMO quadro e compara
 * byte a byte. Ligadas por padrão (salvo as marcadas [reserva], caminhos
 * alternativos prontos que nascem desligados); o jogo nunca as mexe. Fatias novas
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
  // --- Lote 2: grama ---
  /**
   * L2.1: recorte da grama por TRECHO do chunk (até 8 pedaços contíguos da
   * ordem de antes, `sim/mapa/grama_chunk`). A esfera (ordem dos opacos) e a
   * ordem das instâncias são as de antes nos dois lados da chave. Desligada:
   * todos os trechos usam a caixa do chunk de 16 u (o recorte de antes).
   */
  subBaldesGrama: true,
  /** L2.1/C7: a caixa do trecho é a real (Worker + escala do estilo + folga do shader), não a folga fixa de 1,5 u. */
  caixaRealGrama: true,
  /**
   * L2.1/C8 [reserva, desligada]: os buffers de instância da grama sobem na
   * montagem do chunk, e não no quadro em que o trecho entra na tela. Sobe
   * TODOS os trechos montados (os que nunca entram na tela também): mais
   * memória de GPU e job de montagem mais longo, não medidos no aparelho.
   */
  subirGramaNaMontagem: false,
  /**
   * L2.3: o vértice do cartão e da cerda lê o estilo estático da instância
   * (`aEstilo` = quente, terra; feito no preparo do lote, `sim/grama_estilo`)
   * em vez de recalcular os 17 hashes por vértice. Desligada: o shader volta a
   * calcular (troca de programa no próximo desenho). As instâncias que a
   * clareira apaga já saem do lote nos dois casos.
   */
  estiloPorInstancia: true,
  /**
   * L2.2: pré-passe de profundidade dos cartões. Uma gêmea de cada malha de
   * cartão (mesma geometria, mesmo buffer de instância, `renderOrder` −2) grava
   * só a profundidade com o MESMO vértice e o mesmo teste de alfa; o cartão
   * pinta depois com `EqualDepth` e sem gravar profundidade. O chão e as
   * camadas de cartão escondidas deixam de ser sombreados. Os dois programas
   * têm `invariant gl_Position` (sem isso o EQUAL abre furos pontilhados).
   * Desligada: sem gêmea, cartão em `LessEqual` e sem `invariant` (o de antes).
   * [reserva, desligada]: o ganho (−30%) é do SwiftShader, limitado por
   * fragmento; no aparelho o gargalo da grama é o vértice, que o pré-passe
   * dobra. Ligar só depois de medir ms/quadro e procurar furos no celular.
   */
  prepasseCartoes: false,
  /**
   * L2.2 [reserva, desligada]: as quatro camadas de grama com `renderOrder` −1
   * (antes do chão) e o chão em `LessDepth`. Para o caso de um driver não
   * respeitar o `invariant` do pré-passe; ligada junto com ele não soma nada.
   */
  gramaAntesDoChao: false,
  // --- Medição (não muda a imagem) ---
  /**
   * Registro detalhado de desempenho (`registro_desempenho.ts`): fases do
   * quadro, envios à GPU, histograma, quadros lentos com causa, janelas de
   * troca e série de 10 s no GRAVAR DADOS / COPIAR REGISTRO. Desligada: o
   * registro volta ao de antes (quadros lentos > 50 ms, 12 últimos).
   */
  registroDetalhado: true,
};

export type ChaveOtim = keyof typeof OTIM;
