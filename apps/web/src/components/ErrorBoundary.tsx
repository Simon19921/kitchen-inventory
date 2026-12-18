import { Component, type ErrorInfo, type ReactNode } from 'react'
import i18n from '../i18n'
import { reportCrash } from '../lib/errorLog'

type Props = { children: ReactNode; /** Changes when the user moves to another screen: the error is cleared. */ resetKey?: string }
type State = { failed: boolean }

/**
 * Catches a crash in a screen so the app shows a message with a way out instead of a blank page
 * (M9). The error log gets one line with the error's type and where it happened in the app's
 * code (never its message); the full details only go to this phone's console.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen crashed', error, info.componentStack)
    reportCrash(error)
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    const t = i18n.t.bind(i18n)
    return (
      <div role="alert" className="flex flex-col items-center gap-4 rounded-card bg-card p-6 text-center">
        <h1 className="text-xl font-bold">{t('crash.title')}</h1>
        <p className="text-muted">{t('crash.body')}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => window.location.reload()} className="min-h-touch rounded-pill bg-accent px-5 font-semibold text-on-accent">
            {t('crash.reload')}
          </button>
          <a href="/" className="flex min-h-touch items-center rounded-pill border border-accent px-5 font-semibold text-accent">
            {t('crash.home')}
          </a>
        </div>
      </div>
    )
  }
}
