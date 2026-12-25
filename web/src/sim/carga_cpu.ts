/**
 * A CARGA FIXA da CPU: uma conta que não é do jogo e nunca muda, par da `carga_gpu`, para comparar aparelhos.
 * É do tipo que pesa no quadro: multiplicar matrizes 4×4 guardadas num vetor. Só soma e multiplica, então o
 * resultado é o mesmo em toda máquina. Mudar qualquer número daqui faz de cada resultado antigo outra régua:
 * `vazao.test.ts` guarda a assinatura.
 */
import { sorteio } from './rng';

const MATRIZES = 1024;
const VOLTAS = 24;
/** O menor tempo de tantas contas seguidas é o da CPU sem interrupção. */
const REPETE = 3;
/** Contas antes da primeira medida: o motor de JS ainda está compilando. */
const ESQUENTA = 40;

const novas = (): Float64Array => {
  const s = sorteio(20261226);
  return Float64Array.from({ length: MATRIZES * 16 }, () => s() * 2 - 1);
};

/** Cada matriz vira a média dela com o produto dela pela vizinha: os números nunca crescem nem somem. */
export function contaFixa(m = novas()): number {
  const fora = new Float64Array(16);
  for (let v = 0; v < VOLTAS; v++) {
    for (let k = 0; k < MATRIZES; k++) {
      const a = k * 16, b = ((k + 1) % MATRIZES) * 16;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          fora[i * 4 + j] = m[a + i * 4] * m[b + j] + m[a + i * 4 + 1] * m[b + 4 + j] + m[a + i * 4 + 2] * m[b + 8 + j] + m[a + i * 4 + 3] * m[b + 12 + j];
        }
      }
      for (let i = 0; i < 16; i++) m[a + i] = m[a + i] * 0.5 + fora[i] * 0.125 + 0.01;
    }
  }
  let soma = 0;
  for (let i = 0; i < m.length; i++) soma += m[i];
  return soma;
}

export class CargaCpu {
  private readonly inicial = novas();
  private readonly m = new Float64Array(this.inicial.length);
  private pronta = false;

  constructor(private readonly agora: () => number) {}

  /** Sempre a mesma conta, do mesmo começo. */
  private uma(): number {
    this.m.set(this.inicial);
    const t = this.agora();
    contaFixa(this.m);
    return this.agora() - t;
  }

  preparar(): void {
    if (this.pronta) return;
    this.pronta = true;
    for (let k = 0; k < ESQUENTA; k++) this.uma();
  }

  /** ms da conta fixa no relógio de agora. */
  amostra(): number {
    this.preparar();
    let menor = Infinity;
    for (let k = 0; k < REPETE; k++) menor = Math.min(menor, this.uma());
    return menor;
  }
}
