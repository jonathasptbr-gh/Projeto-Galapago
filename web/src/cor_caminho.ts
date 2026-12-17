/**
 * COR DO CAMINHO (operador, pedido na 0.1.77): o pontilhado, o anel e o
 * diamante do destino eram ouro saturado (0xffe066) e chamavam atenção
 * demais. Escolha do teste guiado do T1 (operador, 2026-12-17; fixa no T1b):
 * o tom A, creme claro, SEM contorno — saíram os botões COR DO CAMINHO e
 * CONTORNO DO CAMINHO, os outros tons e o contorno escuro do B33. Sem
 * `three`: o teste roda no Node.
 */
export const COR_CAMINHO = 0xf0e4c2;

/**
 * O estado vigente; o `PathView` lê a cada quadro.
 * `soDestino`: opção do jogador CAMINHO: PONTILHADO / SÓ DESTINO (⚙ ›
 * CONTROLE E CÂMERA, operador 2026-12-17) — oculta o pontilhado enquanto o
 * traço se forma e depois de pronto; o marcador do destino fica.
 */
export const ESTILO_CAMINHO: { soDestino: boolean } = { soDestino: false };

export const CHAVE_CAMINHO_SO_DESTINO = 'galapago-caminho-so-destino';

/** Guardado `'1'` = SÓ DESTINO; qualquer outra coisa (ou nada) = PONTILHADO, o padrão. */
export function soDestinoInicial(salvo: string | null): boolean {
  return salvo === '1';
}

export function rotuloModoCaminho(soDestino: boolean): string {
  return `CAMINHO: ${soDestino ? 'SÓ DESTINO' : 'PONTILHADO'}`;
}

