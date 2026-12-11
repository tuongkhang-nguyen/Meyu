import React, { lazy, useEffect, useRef, useState } from 'react'
import { QuestMascot } from './mascot.jsx'
import { ErrorState } from './error-state.jsx'
import { reloadWorkspace } from './navigation.js'

class FeatureDownloadError extends Error {}

export function lazyFeature(load) {
  return lazy(() => load().catch(error => {
    if (/^(?:Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS)/i.test(error?.message))
      throw new FeatureDownloadError()
    throw error
  }))
}

function DownloadError() {
  const [online, setOnline] = useState(() => navigator.onLine)
  const retrying = useRef(false)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return <ErrorState home disabled={!online} onRetry={() => {
    if (!navigator.onLine || retrying.current) return
    // A new document clears the browser's failed module import.
    retrying.current = reloadWorkspace()
  }} description={online ? 'Cô thử tải lại để mở nội dung này nhé.' : 'Thiết bị đang mất kết nối. Cô kết nối Internet rồi thử tải lại nhé.'} />
}

export class ErrorBoundary extends React.Component {
  state = { failed: false, error: null }

  static getDerivedStateFromError(error) {
    return { failed: true, error }
  }

  render() {
    const { error } = this.state
    if (!this.state.failed) return this.props.children
    const { child, editable, root, workspace, fallbackHeader } = this.props
    const fallback = error instanceof FeatureDownloadError ? <DownloadError /> : <ErrorState
      title={child ? 'MeYu chưa mở được màn chơi' : 'MeYu chưa hiển thị được màn hình này.'}
      description={child ? 'Con nhờ cô kiểm tra giúp nhé!' : editable ? 'Phần nhập chưa lưu trên màn hình này có thể đã mất.'
        : 'Cô thử mở lại màn hình nhé.'}
      retryLabel={child ? 'Mở lại màn chơi' : 'Mở lại màn hình'} onRetry={() => this.setState({ failed: false, error: null })}>
      {child ? <QuestMascot size="small" speechBubble={false} alt="" /> : undefined}
    </ErrorState>
    return root || workspace ? <>{fallbackHeader}<main className="shell workspace-shell room-content">{fallback}</main></> : fallback
  }
}
