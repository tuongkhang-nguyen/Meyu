import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BRAND_NAME } from './brand.js'
import { mascotArtworkFor, mascotExpressionFor } from './mascot.js'
import './mascot.css'

export function MascotSpeechBubble({ message, lang = 'en', tail = 'start' }) {
  if (!message) return null
  return <span className="mascot-bubble" data-tail={tail} lang={lang}>{message}</span>
}

const defaultArtwork = mascotArtworkFor('default')

function MascotImage({ artwork, alt, animation, animationKey }) {
  const [failed, setFailed] = useState(() => new Set())
  const [display, setDisplay] = useState({})
  const frame = useRef(null)
  const target = !failed.has(artwork.src) ? artwork : !failed.has(defaultArtwork.src) ? defaultArtwork : null
  const { shown, previous } = display
  const fading = Boolean(previous && target && shown?.src === target.src)
  const images = !target ? [] : fading ? [previous, shown] : shown && shown.src !== target.src ? [shown, target] : [target]
  const motion = target && !fading && shown?.src === target.src ? animation : undefined

  useLayoutEffect(() => {
    if (target && target.src === previous?.src) setDisplay({ shown: previous, previous: shown })
  }, [target?.src, previous, shown])

  useEffect(() => {
    if (!previous) return
    const timer = setTimeout(() => setDisplay(current => ({ shown: current.shown })), 220)
    return () => clearTimeout(timer)
  }, [previous])

  useLayoutEffect(() => {
    if (!motion || animationKey == null) return
    for (const effect of frame.current.getAnimations({ subtree: true })) {
      effect.currentTime = 0
      effect.play()
    }
  }, [motion, animationKey])

  return <span ref={frame} className="quest-mascot-frame" data-animation={motion}>
    {images.map(image => {
      const loaded = image.src === shown?.src
      return <img key={image.src} src={image.src} alt={loaded ? alt : ''} decoding="async"
        data-loaded={loaded || undefined} data-compact={image.compact || undefined}
        data-pending={image.src === target.src && !loaded || undefined}
        data-transition={fading ? loaded ? 'enter' : 'exit' : undefined}
        onLoad={async event => {
          const node = event.currentTarget
          try {
            await node.decode()
          } catch {
            if (node.isConnected && node.dataset.pending) setFailed(current => new Set([...current, image.src]))
            return
          }
          if (node.isConnected && node.dataset.pending) setDisplay(current => current.shown?.src === image.src
            ? current : { shown: image, previous: current.shown })
        }}
        onError={() => setFailed(previous => new Set([...previous, image.src]))} />
    })}
  </span>
}

const lobbyGreetings = [
  ['welcome', null],
  ['happy', 'Ready to learn English?'],
  ['wink', "Let's have fun!"],
  ['heart', 'Are you ready?'],
]

export function LobbyMascot({ name, connected, preview, members, capacity, gameName }) {
  const [greeting, setGreeting] = useState({ step: 0, joined: false })
  const lastCount = useRef(members)
  useEffect(() => {
    if (members > lastCount.current && connected && !preview) {
      setGreeting(value => ({ ...value, joined: true }))
    }
    lastCount.current = members
  }, [members, connected, preview])

  const { step, joined } = greeting
  useEffect(() => {
    if (!connected || preview || (!joined && step === lobbyGreetings.length - 1)) return
    let timer
    function schedule() {
      clearTimeout(timer)
      if (!document.hidden) timer = setTimeout(() => setGreeting(value => value.joined
        ? { ...value, joined: false } : { step: value.step + 1, joined: false }), 18_000)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [connected, preview, step, joined, members])

  const [expression, message] = lobbyGreetings[step]
  const ready = capacity > 1 && members >= capacity
  const waiting = capacity === 1 ? 'Con vào phòng rồi. Mình đợi cô nhé!'
    : members === 1 ? 'Con vào phòng rồi. Mình đợi các bạn nhé!' : 'Mình đợi cô bắt đầu nhé!'
  const status = !connected ? 'Mình chờ kết nối lại nhé!'
    : ready ? 'Phòng đã đủ bạn. Mình đợi cô bắt đầu nhé!'
    : joined ? 'Có thêm bạn vào phòng rồi!' : waiting
  const line = !connected ? "Let's wait a moment." : joined ? 'A friend is here!'
    : message ?? (name ? `Hello, ${name}!` : 'Hello!')
  return <QuestMascot variant="guide" className="lobby-companion"
    expression={joined && connected ? 'cheering' : expression} animation={joined && connected ? 'bounce' : step === 0 ? 'fade' : 'none'}
    message={line}>
    <span className="lobby-game-name">Sắp chơi · {gameName}</span>
    <p className="lobby-wait-status" role="status">{status}</p>
  </QuestMascot>
}

export function QuestMascot({ expression = 'default', size = 'medium', message, animation, animationKey,
  align = 'start', speechBubble = true, visible = true, className = '', alt = 'Bạn đồng hành của ' + BRAND_NAME,
  variant, thumbnail = false, artSide = 'start', children }) {
  if (!visible) return null
  const originalArtwork = mascotArtworkFor(expression)
  const artwork = thumbnail ? { ...originalArtwork, src: originalArtwork.src.replace('/mascots/', '/mascots/rewards/').replace('.webp', '.png') } : originalArtwork
  const bubble = speechBubble && <MascotSpeechBubble message={message} tail={variant === 'reaction' ? 'top' : artSide} />
  return <div className={`quest-mascot ${className}`.trim()} data-size={size} data-align={align}
    data-mascot-role={variant} data-art-side={artSide}>
    <MascotImage artwork={artwork} alt={alt} animation={animation ?? mascotExpressionFor(expression).animation} animationKey={animationKey} />
    {children ? <div className="quest-mascot-copy">{children}{bubble}</div> : bubble}
  </div>
}

export function MascotReaction(props) {
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 3200)
    return () => clearTimeout(timer)
  }, [])
  return <QuestMascot {...props} variant="reaction" alt="" visible={visible} />
}
