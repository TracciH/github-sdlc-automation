import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/** Keeps a rendering failure in one section from blanking the whole page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('UI error', { message: error.message, componentStack: info.componentStack });
  }

  render() {
    if (this.state.failed) {
      return <p role="alert">This section could not be displayed.</p>;
    }
    return this.props.children;
  }
}
