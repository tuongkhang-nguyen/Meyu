import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Animal } from './art.jsx'
import './toy-desk.css'

const DeskRenderer = createContext(null)

function recent(at) {
  return at != null && performance.now() - at < 780
}

export function ToyDesk({ children, avatar, render3d, welcomeAt }) {
  const canvas = useRef(null)
  const scene = useRef(null)
  const welcome = useRef(welcomeAt)
  const [mount, setMount] = useState(null)

  useEffect(() => {
    welcome.current = welcomeAt
    scene.current?.present(welcomeAt)
  }, [welcomeAt])

  useEffect(() => {
    if (!render3d) return
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    let generation = 0
    async function display() {
      const ticket = ++generation
      scene.current?.destroy()
      scene.current = null
      setMount(null)
      if (preference.matches) return
      try {
        const { mountDeskScene } = await import('./desk-scene.js')
        if (ticket !== generation) return
        scene.current = mountDeskScene(canvas.current, 'desk', () => setMount(null))
        if (scene.current) {
          scene.current.present(welcome.current)
          setMount(() => mountDeskScene)
        }
      } catch {
        // The flat desk stays available when WebGL or its optional chunk fails.
        scene.current?.destroy()
        scene.current = null
      }
    }
    display()
    preference.addEventListener?.('change', display)
    return () => {
      generation++
      preference.removeEventListener?.('change', display)
      scene.current?.destroy()
      scene.current = null
    }
  }, [render3d])

  return <DeskRenderer.Provider value={mount}>
    <div className="toy-desk" data-renderer={mount ? '3d' : '2d'}>
      <canvas ref={canvas} className="toy-desk-canvas" aria-hidden="true" />
      <div className="toy-desk-rail" aria-hidden="true">
        <span className="toy-desk-mascot"><Animal animal={avatar || 'rabbit'} /></span>
      </div>
      <div className="toy-desk-tabletop">{children}</div>
    </div>
  </DeskRenderer.Provider>
}

function UmbrellaModel({ mount, kind, animationAt, fallback }) {
  const canvas = useRef(null)
  const scene = useRef(null)
  const animation = useRef(animationAt)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    animation.current = animationAt
    scene.current?.present(animationAt)
  }, [animationAt])
  useEffect(() => {
    if (!mount) return
    try {
      scene.current = mount(canvas.current, kind, () => setVisible(false))
      if (scene.current) {
        scene.current.present(animation.current)
        setVisible(true)
      }
    } catch {
      setVisible(false)
    }
    return () => {
      scene.current?.destroy()
      scene.current = null
    }
  }, [mount, kind])

  return <span className="toy-umbrella" data-model={mount && visible ? 'umbrella' : undefined}>
    <span className="toy-model-fallback">{fallback}</span>
    {mount && <canvas ref={canvas} aria-hidden="true" />}
  </span>
}

export function ToyCard({ picture, placeAt, word, children }) {
  const mount = useContext(DeskRenderer)
  const symbol = picture?.kind === 'EMOJI' && picture.value.replaceAll('\uFE0F', '')
  const model = symbol === '☂' ? 'umbrella' : symbol === '☔' ? 'rain' : null
  return <span className="toy-card" data-place={recent(placeAt)}>
    <span className="toy-card-face">
      {model ? <UmbrellaModel mount={mount} kind={model} animationAt={placeAt}
        fallback={children} /> : children}
    </span>
    {word && <strong className="toy-card-word" lang="en">{word}</strong>}
  </span>
}
