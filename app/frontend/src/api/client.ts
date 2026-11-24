// Cliente HTTP único. Em modo mock (VITE_USE_MOCKS=true ou ?mocks=1 na URL)
// todas as chamadas são resolvidas por src/mocks/handlers.ts, sem rede.

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function resolveMockMode(): boolean {
  try {
    const q = new URLSearchParams(window.location.search);
    if (q.get('mocks') === '1') return true;
    if (q.get('mocks') === '0') return false;
  } catch {
    /* noop */
  }
  return String(import.meta.env.VITE_USE_MOCKS ?? 'false') === 'true';
}

export const USE_MOCKS = resolveMockMode();

type Method = 'GET' | 'POST';

let mockModule: Promise<typeof import('../mocks/handlers')> | null = null;
function mocks() {
  if (!mockModule) mockModule = import('../mocks/handlers');
  return mockModule;
}

async function request<T>(method: Method, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  if (USE_MOCKS) {
    const m = await mocks();
    return m.handle<T>(method, path, body, signal);
  }
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'Sem conexão com o backend');
  }
  if (!res.ok) {
    let msg = res.status >= 500 ? `Serviço indisponível no momento (HTTP ${res.status})` : res.status === 404 ? 'Recurso não encontrado' : `Erro ${res.status}`;
    try {
      const j = await res.json();
      msg = j.detail || j.message || msg;
    } catch {
      /* noop */
    }
    throw new ApiError(res.status, typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  return (await res.json()) as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => request<T>('GET', path, undefined, signal),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
};
