/**
 * COR DO CAMINHO (operador, pedido na 0.1.77): o pontilhado, o anel e o
 * diamante do destino eram ouro saturado (`ANTIGA`, 0xffe066) e chamavam
 * atenção demais. Três tons menos saturados, todos com o contorno escuro do
 * B33 por trás (lê na neve e na grama clara) e claros o bastante para a água
 * e a noite (o caminho não recebe luz): A creme claro, B bege acinzentado,
 * C dourado apagado. O botão COR DO CAMINHO (⚙ › MEDIÇÃO E TESTES › TESTES
 * DA VERSÃO) troca A → B → C → ANTIGA → A, em tempo real; `?corCaminho=a|b|c|antiga`
 * vence o guardado. Desde 2026-12-17 o caminho nasce SEM contorno
 * (`OTIM.caminhoContorno`): os tons precisam ler sozinhos. Sem `three`: o
 * teste roda no Node.
 */
export type CorCaminho = 'a' | 'b' | 'c' | 'antiga';

export const CORES_CAMINHO: Readonly<Record<CorCaminho, number>> = {
  a: 0xf0e4c2,
  b: 0xc8bea6,
  c: 0xd6bf78,
  antiga: 0xffe066,
};

export const ORDEM_CORES_CAMINHO: readonly CorCaminho[] = ['a', 'b', 'c', 'antiga'];

/** O tom de fábrica (o relatório da entrega diz qual e por quê). */
export const COR_CAMINHO_PADRAO: CorCaminho = 'a';

export const CHAVE_COR_CAMINHO = 'galapago-teste-cor-caminho';

/**
 * O estado vigente; o `PathView` lê a cada quadro (troca sem recompilar).
 * `soDestino`: opção do jogador CAMINHO: PONTILHADO / SÓ DESTINO (⚙ ›
 * CONTROLE E CÂMERA, operador 2026-12-17) — oculta o pontilhado enquanto o
 * traço se forma e depois de pronto; o marcador do destino fica.
 */
export const ESTILO_CAMINHO: { cor: CorCaminho; soDestino: boolean } = { cor: COR_CAMINHO_PADRAO, soDestino: false };

export const CHAVE_CAMINHO_SO_DESTINO = 'galapago-caminho-so-destino';

/** Guardado `'1'` = SÓ DESTINO; qualquer outra coisa (ou nada) = PONTILHADO, o padrão. */
export function soDestinoInicial(salvo: string | null): boolean {
  return salvo === '1';
}

export function rotuloModoCaminho(soDestino: boolean): string {
  return `CAMINHO: ${soDestino ? 'SÓ DESTINO' : 'PONTILHADO'}`;
}

export function ehCorCaminho(v: string | null | undefined): v is CorCaminho {
  return v === 'a' || v === 'b' || v === 'c' || v === 'antiga';
}

/** A → B → C → ANTIGA → A. */
export function proximaCorCaminho(atual: CorCaminho): CorCaminho {
  const i = ORDEM_CORES_CAMINHO.indexOf(atual);
  return ORDEM_CORES_CAMINHO[(i + 1) % ORDEM_CORES_CAMINHO.length];
}

/** URL (`?corCaminho=`) vence o guardado; senão o padrão. Valor estranho é ignorado. */
export function corCaminhoInicial(busca: string, salvo: string | null): CorCaminho {
  const daUrl = new URLSearchParams(busca).get('corCaminho')?.toLowerCase();
  if (ehCorCaminho(daUrl)) return daUrl;
  const s = salvo?.toLowerCase();
  if (ehCorCaminho(s)) return s;
  return COR_CAMINHO_PADRAO;
}

export function rotuloCorCaminho(c: CorCaminho): string {
  return `COR DO CAMINHO: ${c.toUpperCase()}`;
}
