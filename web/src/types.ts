export interface MeshData {
  v: number[];
  n: number[];
  c: string[];
  i: number[];
  tri: number;
}

export interface Batch {
  nome: string;
  malha: string;
  transformacoes: number[][];
  cores: number[][];
  projeta_sombra: boolean;
  visivel: boolean;
}

export interface Mundo {
  celulas: string[];
  inicio: [number, number];
  adversarios: { celula: [number, number]; semente: number }[];
  objetos: { tipo: string; celula: [number, number]; [k: string]: unknown }[];
}

export interface Cena {
  meta: {
    gerado: string;
    mapa: string;
    estatisticas: Record<string, number | string>;
    meshes: number;
    batches: number;
  };
  mundo: Mundo;
  meshes: Record<string, MeshData>;
  batches: Batch[];
}

export const MAP = { X0: -23, Z0: -39, W: 46, H: 62 } as const;
