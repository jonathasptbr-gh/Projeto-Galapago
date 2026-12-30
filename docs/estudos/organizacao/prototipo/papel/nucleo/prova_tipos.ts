import type { AguaLida, Gancho, Janela, Linha } from './tipos.js';
// Tudo aqui TEM de falhar (@ts-expect-error reprova se compilar).

// @ts-expect-error frase vazia não é motivo
export const vazio: Gancho = '';
// @ts-expect-error fase que não existe
export const fase: Linha = ['agu', () => {}];
export function f(j: Janela, a: AguaLida): void {
  // @ts-expect-error leitor não escreve na grade
  a.agua[0] = 1;
  // @ts-expect-error leitor não dá passo
  j.agua.passo(1);
}
// A proposta v1 ("tipo só de leitura, campos readonly") NÃO protege: isto compila.
interface GradeV1 { readonly agua: Float32Array; readonly passo: (dt: number) => void; readonly origem: { x: number } }
export function v1(g: Readonly<GradeV1>): void { g.agua[0] = 9; g.passo(1); g.origem.x = 3; }
// E a v1 aceita frase vazia:
type GanchoV1 = (() => void) | string; export const nada: GanchoV1 = '';
