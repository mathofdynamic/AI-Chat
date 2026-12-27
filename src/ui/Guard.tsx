import { Component, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

/** Keeps an error in one part of the app from emptying the whole page. */
export class Guard extends Component<{ children: ReactNode; quiet?: boolean; small?: boolean; onReset?: () => void }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(e: Error) { console.error(e); if (this.props.quiet) { this.props.onReset?.(); setTimeout(() => this.setState({ error: null }), 50); } }
  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.quiet) return null;
    const again = <button type="button" className="btn plain" onClick={() => { this.props.onReset?.(); this.setState({ error: null }); }}><RotateCcw />Try again</button>;
    return this.props.small ? <div className="broken"><span>This part could not be shown.</span>{again}</div> : <div className="empty"><h2>Something went wrong here</h2><p>Your chats are safe. Try again, or open another page.</p>{again}</div>;
  }
}
