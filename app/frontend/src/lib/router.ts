import { useEffect, useState } from 'react';

// Roteamento por hash (#/visao, #/gemeo/C-201 ...) — funciona servido pelo FastAPI em "/" sem fallback de SPA.
export type Route = { page: 'visao' | 'gemeo' | 'grafo' | 'agentes' | 'genie'; param?: string };

const PAGES: Route['page'][] = ['visao', 'gemeo', 'grafo', 'agentes', 'genie'];

export function parseHash(h: string): Route {
  const [, page, param] = h.replace(/^#/, '').split('/');
  const p = (PAGES as string[]).includes(page) ? (page as Route['page']) : 'visao';
  return { page: p, param: param ? decodeURIComponent(param) : undefined };
}

export function navigate(page: Route['page'], param?: string) {
  window.location.hash = `/${page}${param ? '/' + encodeURIComponent(param) : ''}`;
}

export function useRoute(): Route {
  const [r, setR] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const f = () => setR(parseHash(window.location.hash));
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return r;
}
