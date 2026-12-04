import React from 'react'
import { SceneObjects } from './scene-objects.jsx'
import './classroom.css'

export function IndoorScene({ scene, touchStage, ...props }) {
  const { template } = scene
  const viewport = <div className="classroom-scene" role="group" aria-label={'Sân ' + (template.name ?? 'Classroom')}
    style={{ '--classroom-ratio': template.aspectRatio, aspectRatio: template.aspectRatio }}>
    <img className="classroom-art" src={template.backgroundRef} alt="" draggable="false" />
    <SceneObjects {...props} scene={scene} className="classroom-objects" objectClass="classroom-object"
      exhibitClass="classroom-exhibit" />
  </div>
  return touchStage ? <div className="classroom-player-stage">
    <small className="classroom-pan-hint">Vuốt ngang để xem hết sân chơi.</small>
    <div className="classroom-pan">{viewport}</div>
  </div> : viewport
}
