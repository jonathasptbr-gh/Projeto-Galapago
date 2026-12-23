/** As opções do MAPA DE TESTES (`opcoes` do JSON) ligadas em Node, para a varredura e os testes. */
import { TESTES_LIGA_DESLIGA } from '../src/testes_versao';

export function ligarOpcoesDoMundo(opcoes: readonly string[]): () => void {
  const antes = TESTES_LIGA_DESLIGA.map((t) => [t, t.ler()] as const);
  for (const t of TESTES_LIGA_DESLIGA) if (opcoes.includes(t.param)) t.escrever(true);
  return () => { for (const [t, on] of antes) t.escrever(on); };
}
