import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  titulo?: string;
}
interface State {
  erro: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { erro: null };
  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }
  componentDidCatch(e: Error) {
    console.error('[ErrorBoundary]', e);
  }
  render() {
    if (this.state.erro) {
      return (
        <div className="center-msg">
          <div style={{ maxWidth: 420 }}>
            <div className="eyebrow" style={{ color: 'var(--coral)' }}>Algo saiu do esperado</div>
            <div className="h-title" style={{ margin: '6px 0 8px' }}>{this.props.titulo ?? 'Não foi possível exibir esta visão'}</div>
            <div className="muted" style={{ fontSize: 13, marginBottom: 14 }}>
              {this.state.erro.message || 'Erro inesperado'} — os dados continuam sendo coletados em segundo plano.
            </div>
            <button className="btn" onClick={() => this.setState({ erro: null })}>Tentar novamente</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
