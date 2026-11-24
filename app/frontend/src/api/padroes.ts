import { usePoll } from './hooks';

/** Seleções iniciais calculadas pelo backend a partir dos dados (equipamento de maior risco, sintoma de negócio). */
export interface Padroes {
  origem: string | null;
  sintoma: string | null;
  gemeo: string | null;
}

export function usePadroes() {
  return usePoll<Padroes>('/api/padroes', 0);
}
