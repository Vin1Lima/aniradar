import { Component, type ReactNode } from 'react'

interface State {
  failed: boolean
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="page">
        <div className="error-box" role="alert">
          <p>Algo quebrou nesta tela. Recarregar costuma resolver.</p>
          <button className="btn" onClick={() => window.location.reload()}>
            Recarregar
          </button>
        </div>
      </div>
    )
  }
}
