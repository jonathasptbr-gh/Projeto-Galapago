// Trava (regra do operador): sessão nova só abre com modelo e esforço escritos.
import { readFileSync } from 'node:fs';

const pedido = JSON.parse(readFileSync(0, 'utf8')).tool_input ?? {};
const falta = ['model', 'effort'].filter(c => typeof pedido[c] !== 'string' || !pedido[c].trim());
if (falta.length) {
  console.error(`Sessão recusada: falta ${falta.join(' e ')} no create_session. Escolha pela tarefa `
    + '(docs/PROTOCOLO-AGENTES.md, §Executar ou delegar) e chame de novo.');
  process.exit(2);
}
