import React, { useEffect, useMemo, useState } from 'react'
import { Icon } from './art.jsx'
import { curriculumApi } from './curriculum-data.js'
import { maxLessonCards } from './lesson.js'
import { fetchJson } from './room.js'
import { RevealOptions } from './reveal-options.jsx'
import { defaultObjectCount, eligibleObjects, isUploadedImageId, objectCounts } from './playground-scene.js'
import { useVocabularyClassification, VocabularyClassification } from './vocabulary-classification.jsx'
import { SceneObjects } from './scene-objects.jsx'
import { IndoorScene } from './classroom-scene.jsx'
import './playground.css'

export const playgroundGame = 'FIND_OBJECTS'

function batch(values, size = maxLessonCards) {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) =>
    values.slice(index * size, (index + 1) * size))
}

function useImageChecks(items, attempt) {
  const references = JSON.stringify([...new Set(items.flatMap(item =>
    item.imageKey ? ['key:' + item.imageKey] : isUploadedImageId(item.imageId) ? ['id:' + item.imageId] : []))].sort())
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function check() {
      const values = JSON.parse(references)
      const imageKeys = values.filter(value => value.startsWith('key:')).map(value => value.slice(4))
      const assets = new Map()
      for (const keys of batch(imageKeys)) {
        const query = new URLSearchParams(keys.map(key => ['keys', key]))
        const listed = await fetchJson(curriculumApi + '/images?' + query, undefined, signal)
        listed.forEach(asset => assets.set(asset.key, asset.id))
      }
      const ids = [...new Set([...values.filter(value => value.startsWith('id:')).map(value => value.slice(3)), ...assets.values()])]
      const quality = {}
      for (const batchIds of batch(ids)) {
        Object.assign(quality, await fetchJson('/api/lessons/images/mystery-quality', { ids: batchIds, fingerprints: true }, signal))
      }
      const ready = { references, attempt, assets, quality }
      if (signal.aborted) return
      setResult({ ...ready, preparing: Object.keys(quality).length > 0 })
      let optimized = {}
      for (const ids of batch(Object.keys(quality), 6)) {
        try {
          const prepared = await fetchJson('/api/lessons/images/objects', { ids }, signal)
          optimized = { ...optimized, ...prepared }
        } catch {
          if (signal.aborted) return
          // Keep the originals for this batch if preparation is unavailable.
        }
      }
      if (!signal.aborted) setResult({ ...ready, optimized })
    }
    check().catch(() => {
      if (!signal.aborted) setResult({ references, attempt, error: true })
    })
    return () => controller.abort()
  }, [references, attempt])
  return result?.references === references && result?.attempt === attempt ? result : null
}

const sceneRenderers = new Map([['MAGIC_PLAYGROUND', MagicPlaygroundScene], ['CLASSROOM', IndoorScene], ['INDOOR', IndoorScene]])

export function PlaygroundScene(props) {
  const Renderer = sceneRenderers.get(props.scene.template?.renderer ?? 'MAGIC_PLAYGROUND')
  return Renderer ? <Renderer {...props} /> : <p role="status">Cô tải lại trang để xem sân chơi nhé.</p>
}

function MagicPlaygroundScene({ scene, ...props }) {
  return <div className="magic-playground" data-pointer-board="board:find" role="group" aria-label="Magic Playground"
    style={{ '--playground-rows': scene.rowCount }}>
    <SceneObjects {...props} scene={scene} className="magic-objects" objectClass="magic-object" exhibitClass="magic-exhibit" />
  </div>
}

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
const autoLabel = 'Tự động lựa chọn'
const magicLabel = 'Sân chơi phép thuật'
const fallbackMessages = {
  INCOMPATIBLE: 'Nội dung chưa phù hợp với bối cảnh trong nhà.',
  UNAVAILABLE: 'Bối cảnh đã chọn đang không khả dụng.',
  DECORATION_CONFLICT: 'Một từ trùng với chi tiết có sẵn trong bối cảnh.',
  CAPACITY: 'Bối cảnh không đủ chỗ cho cảnh này.',
  NO_COMPATIBLE_SLOT: 'Có đồ vật chưa vừa vị trí trong bối cảnh.',
  COLLISION_OR_CAPACITY: 'Chưa đủ vị trí an toàn cho các đồ vật.',
  SEARCH_LIMIT: 'Chưa tìm được bố cục an toàn.',
}

export function PlaygroundPreview({ items, renderRoom, settings, onSettingsChange, classification, sceneSource,
  defaultEnvironment = 'AUTO', disabled = false }) {
  const [localSettings, setLocalSettings] = useState({})
  const current = settings ?? localSettings
  const { revealMode = 'TEACHER_CONTROLLED', mode = 'LISTEN_READ', confirmed,
    count: requestedCount = defaultObjectCount, environment = defaultEnvironment, forceMagicPlayground = false } = current
  const edit = change => (onSettingsChange ?? setLocalSettings)({ ...current, ...change })
  const [seed, setSeed] = useState(() => current.sceneSeed == null ? newSeed() : current.sceneSeed >>> 0)
  const [picked, setPicked] = useState(null)
  const [unavailable, setUnavailable] = useState(() => new Set())
  const [failedCutouts, setFailedCutouts] = useState(() => new Set())
  const [attempt, setAttempt] = useState(0)
  const [templates, setTemplates] = useState(null)
  const [planned, setPlanned] = useState(null)
  const [sceneIndex, setSceneIndex] = useState(0)
  const checks = useImageChecks(items, attempt)
  const classified = useVocabularyClassification(items.length ? classification : null)
  const objects = useMemo(() => {
    if (!checks?.quality) return []
    return eligibleObjects(items.map(item => ({
      ...item, imageId: item.imageId ?? checks.assets.get(item.imageKey),
    })), checks.quality).map(object => ({
      ...object, asset: checks.optimized?.[object.imageId]?.key, status: checks.optimized?.[object.imageId]?.status,
    }))
  }, [items, checks])
  const canPreview = Boolean(sceneSource && checks?.optimized && objects.length >= 2)
  const previewRequest = canPreview ? JSON.stringify({ ...sceneSource,
    settings: { count: requestedCount, environment, forceMagicPlayground, sceneSeed: seed | 0, acceptFewer: true },
  }) : null
  const previewKey = previewRequest && JSON.stringify([previewRequest, checks.references, attempt])
  useEffect(() => {
    const controller = new AbortController()
    fetchJson('/api/scene-templates', undefined, controller.signal).then(data => {
      if (!controller.signal.aborted) setTemplates(data)
    }).catch(() => { if (!controller.signal.aborted) setTemplates([]) })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!previewRequest) return
    const controller = new AbortController()
    fetchJson('/api/scene-templates/find-preview', JSON.parse(previewRequest), controller.signal).then(data => {
      if (!controller.signal.aborted) setPlanned({ key: previewKey, data })
    }).catch(error => { if (!controller.signal.aborted) setPlanned({ key: previewKey, error }) })
    return () => controller.abort()
  }, [previewKey, previewRequest])
  const result = planned?.key === previewKey ? planned : null
  const plan = result?.data
  const selectedIndex = Math.min(sceneIndex, (plan?.scenes.length ?? 1) - 1)
  const scene = useMemo(() => {
    const official = plan?.scenes[selectedIndex]
    return official ? { ...official, objects: official.objects.map(object => ({ ...object, word: plan.words[object.imageId] })) }
      : { objects: [] }
  }, [plan, selectedIndex])
  const selected = scene.objects.find(object => object.id === picked)
  const inScene = scene.objects.filter(object => object.asset && !failedCutouts.has(object.asset))
  const transparent = inScene.filter(object => checks.optimized[object.imageId]?.status === 'ORIGINAL_TRANSPARENT').length
  const processed = inScene.length - transparent
  const excluded = items.length - objects.length
  const eligibleCount = plan?.totalVocabulary ?? objects.length
  const objectsPerScene = Math.min(eligibleCount, requestedCount)
  const needsConfirmation = eligibleCount < requestedCount
  const confirmationKey = JSON.stringify([requestedCount, plan ? Object.keys(plan.words) : objects.map(object => object.imageId)])
  const accepted = confirmed === confirmationKey || (confirmed === undefined && current.acceptFewer === true)
  const chosenTemplate = templates?.find(template => template.value === environment)
  const plannedChoice = templates?.find(template => template.id === scene.template?.id)
  const thumbnail = forceMagicPlayground ? templates?.find(template => template.value === 'MAGIC_PLAYGROUND')?.thumbnail
    : chosenTemplate?.thumbnail ?? (environment === 'AUTO' ? plannedChoice?.thumbnail : null)
  const mustConfirmFallback = environment !== 'AUTO' && environment !== 'MAGIC_PLAYGROUND' && Boolean(plan?.fallback)
  const hasMissingImages = Boolean(plan?.scenes.some(item => item.objects.some(object => unavailable.has(object.imageId))))
  const canOpen = Boolean(plan && eligibleCount >= 2 && (!needsConfirmation || accepted)
    && !mustConfirmFallback && !hasMissingImages)

  function regenerate() {
    setSeed(previous => {
      const next = newSeed()
      return next === previous ? (previous + 1) >>> 0 : next
    })
    setPicked(null)
    setUnavailable(new Set())
    setFailedCutouts(new Set())
  }

  return <section className="playground-preview" aria-labelledby="playground-preview-title">
    <header className="playground-heading">
      <div>
        <h2 id="playground-preview-title">Xem trước sân chơi</h2>
        <p>Xem trước sân chơi.</p>
      </div>
      <div className="playground-controls">
        <label>{thumbnail && <img className="scene-thumbnail" src={thumbnail} alt="" width="56" height="35" />} Bối cảnh trò chơi
          <select aria-label="Bối cảnh trò chơi" value={environment} disabled={disabled || !templates?.length}
            onChange={event => { edit({ environment: event.target.value }); setSceneIndex(0); setPicked(null) }}>
            <option value="AUTO">{autoLabel}</option>
            {templates?.map(template => <option key={template.value} value={template.value}>{template.label}</option>)}
            {!chosenTemplate && environment !== 'AUTO' && <option value={environment}>
              {environment === 'MAGIC_PLAYGROUND' ? magicLabel : 'Bối cảnh đang lưu'}
            </option>}
          </select>
        </label>
        {renderRoom && <label>Chế độ câu hỏi
          <select value={mode} disabled={disabled} onChange={event => edit({ mode: event.target.value })}>
            <option value="LISTEN_READ">Listen &amp; Read</option>
            <option value="LISTENING">Listening</option>
            <option value="READING">Reading</option>
          </select>
        </label>}
        <label>Số đồ vật
          <select value={requestedCount} disabled={disabled} onChange={event => { edit({ count: Number(event.target.value), acceptFewer: false }); setSceneIndex(0); setPicked(null) }}>
            {objectCounts.map(count => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <button type="button" className="button secondary" disabled={disabled || objects.length < 2} onClick={regenerate}>
          <Icon name="retry" size={18} /> Tạo lại bố cục
        </button>
      </div>
    </header>
    {renderRoom && <RevealOptions autoReveal={revealMode === 'AUTO'} disabled={disabled}
      setAutoReveal={autoReveal => edit({ revealMode: autoReveal ? 'AUTO' : 'TEACHER_CONTROLLED' })} />}
    {!checks ? <p role="status">Đang kiểm tra ảnh đã chọn…</p> : checks.error ?
      <div className="playground-notice"><p role="alert">Chưa kiểm tra được ảnh. Cô thử tải lại ảnh nhé.</p>
        <button type="button" className="button secondary"
          onClick={() => { setUnavailable(new Set()); setFailedCutouts(new Set()); setAttempt(value => value + 1) }}>Thử lại</button></div>
      : <p className="playground-notice" role="status">
        <strong>{objects.length} từ có ảnh hợp lệ</strong>
        {checks.preparing && <span> · Đang chuẩn bị ảnh cho sân chơi…</span>}
        {excluded > 0 && <span> · Bỏ qua {excluded} mục thiếu ảnh, ảnh lỗi hoặc trùng.</span>}
        {objectsPerScene < requestedCount && <span> · Có {objectsPerScene}/{requestedCount} đồ vật. Cần thêm {requestedCount - objectsPerScene} ảnh.</span>}
      </p>}
    {previewRequest && !result && <p role="status">Đang chuẩn bị bố cục sân chơi…</p>}
    {result?.error && <p role="alert">{result.error.message} Cô bấm Tạo lại bố cục để thử lại nhé.</p>}
    {plan && <div className="playground-controls">
      <strong>{plannedChoice?.label ?? scene.template.name ?? magicLabel} · {scene.objects.length} đồ vật trong cảnh · {plan.totalVocabulary} từ</strong>
      {plan.scenes.length > 1 && <label>Cảnh xem trước
        <select aria-label="Cảnh xem trước" value={selectedIndex} onChange={event => { setSceneIndex(Number(event.target.value)); setPicked(null) }}>
          {plan.scenes.map((item, index) => <option key={item.id} value={index}>Cảnh {index + 1}</option>)}
        </select>
      </label>}
    </div>}
    {plan?.fallback && <p role="status">{fallbackMessages[plan.fallback]} Sân xem trước là Sân chơi phép thuật.</p>}
    <label className="playground-confirm">
      <input type="checkbox" disabled={disabled} checked={forceMagicPlayground}
        onChange={event => { edit({ forceMagicPlayground: event.target.checked }); setPicked(null) }} />
      Dùng Sân chơi phép thuật cho lượt này
    </label>
    {hasMissingImages && <p role="alert">Có ảnh chưa hiển thị được. Cô bấm Tạo lại bố cục để thử tải lại nhé.</p>}
    {plan && scene.objects.length > 0 && <p className="playground-selection" role="status">
      Ảnh trong sân này · {transparent} có nền trong suốt · {processed} đã tách nền · {scene.objects.length - inScene.length} giữ nguyên
    </p>}
    {plan && scene.objects.length > 0 && <>
      <PlaygroundScene scene={scene} selectedId={picked} onSelect={setPicked} unavailableImages={[...unavailable]}
        onAssetFailure={asset => setFailedCutouts(previous => new Set([...previous, asset]))}
        onImageFailure={id => setUnavailable(before => before.has(id) ? before : new Set([...before, id]))} />
      <p className="playground-selection" role="status">{selected
        ? <>Đã chọn <strong lang="en">{selected.word}</strong></> : 'Bấm một đồ vật để xem thử.'}</p>
    </>}
    <VocabularyClassification result={classified} />
    {renderRoom && eligibleCount >= 2 && needsConfirmation && <label className="playground-confirm">
      <input type="checkbox" disabled={disabled} checked={accepted}
        onChange={event => edit({ confirmed: event.target.checked ? confirmationKey : null })} />
      Dùng {objectsPerScene} đồ vật trong mỗi sân
    </label>}
    {renderRoom && checks?.quality && objects.length < 2 && <p role="status">Cần ít nhất 2 từ có ảnh khác nhau để mở phòng.</p>}
    {renderRoom?.({ count: requestedCount, mode, revealMode, acceptFewer: accepted, environment, forceMagicPlayground,
      sceneSeed: seed | 0, sceneProof: plan?.proof }, canOpen, eligibleCount)}
  </section>
}
