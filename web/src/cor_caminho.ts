/**
 * COR DO CAMINHO (operador, pedido na 0.1.77): o pontilhado, o anel e o
 * diamante do destino eram ouro saturado (`ANTIGA`, 0xffe066) e chamavam
 * atenção demais. Três tons menos saturados, todos com o contorno escuro do
 * B33 por trás (lê na neve e na grama clara) e claros o bastante para a água
 * e a noite (o caminho não recebe luz): A creme claro, B bege acinzentado,
 * C dourado apagado. O botão COR DO CAMINHO (⚙ › MEDIÇÃO E TESTES › TESTES
 * DA VERSÃO) troca A → B → C → ANTIGA → A, em tempo real; `?corCaminho=a|b|c|antiga`
 * vence o guardado. Sem `three`: o teste roda no Node.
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

/** O estado vigente; o `PathView` lê a cada quadro (troca sem recompilar). */
export const ESTILO_CAMINHO: { cor: CorCaminho } = { cor: COR_CAMINHO_PADRAO };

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
