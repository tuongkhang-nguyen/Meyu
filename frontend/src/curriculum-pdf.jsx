import { enhanceImage } from './image-enhance.js'
import { LoadingSpinner } from './loading-state.jsx'
import { useNavigationGuard } from './navigation.js'
import React, { useEffect, useRef, useState } from 'react'
import { CardImage } from './card-image.jsx'
import { recoverySizeComparison } from './image-recovery.js'
import { candidateKey, canAcceptTogether, goodBackground, isTrusted, partLanded, reviewGroup, savingParts, tooSlowToSharpen } from './pdf-review.js'
import { assetUrl, curriculumApi, labelOf, pdfUploadLimit, rowsOf } from './curriculum-data.js'
import { CurriculumDialog } from './curriculum-editor.jsx'
import { actionErrorMessage, fetchJson, generationOf, isCurriculumBook, isUnconfirmedMutation, messageFor, rememberGeneration, requestJson, RequestError, storageGenerationHeader } from './room.js'

const labels = { pending: 'Cần xem lại', accepted: 'Sẽ lưu', rejected: 'Không dùng', missing: 'Chưa có ảnh' }
const groups = [['pending', 'Cần xem lại'], ['accepted', 'Sẽ lưu'], ['missing', 'Chưa có ảnh'], ['', 'Tất cả']]

const cropNotes = {
  UNVERIFIED: 'Chưa chắc đúng bản PDF này. Cô nhìn lại ảnh giúp nhé.',
  SOURCE_MISMATCH: 'PDF khác phiên bản của vùng cắt đã lưu.',
  INVALID: 'Vùng cắt từ Excel chưa đầy đủ hoặc nằm ngoài trang.',
  UNAVAILABLE: 'Chưa cắt được vùng này.',
}

const bounded = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const pageSize = 20

function PictureSize({ size, previous }) {
  if (size === null) return <small role="status">Không tải được ảnh gốc</small>
  if (!size?.width) return null
  return <><small>{size.width} × {size.height}px</small>
    {previous && recoverySizeComparison(previous, size) === 'not-larger' && <small>Ảnh mới không nét hơn ảnh cũ.</small>}</>
}

export function CurriculumPdfImport({ book, assets, recovery, onClose, onSaved }) {
  const recoveryMode = Boolean(recovery)
  const recoveryByCode = new Map((recovery ?? []).map(item => [item.row.fields.vocabulary_code, item]))
  const recoveryParts = savingParts(recovery ?? [])
  const [part, setPart] = useState(0)
  const [file, setFile] = useState(null)
  const [currentBook, setCurrentBook] = useState(book)
  const [timedOut, setTimedOut] = useState(false)
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [preview, setPreview] = useState(null)
  const [finished, setFinished] = useState(false)
  const [tally, setTally] = useState({ pictures: 0, cover: false })
  const [choices, setChoices] = useState(() => new Map())
  const [sizes, setSizes] = useState(() => new Map())
  const [backgrounds, setBackgrounds] = useState(() => new Map())
  const [imageVersions, setImageVersions] = useState(() => new Map())
  const [decisions, setDecisions] = useState(() => new Map())
  const [manual, setManual] = useState(() => new Map())
  const [pickedGroup, setGroup] = useState('')
  const [query, setQuery] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [detail, setDetail] = useState(null)
  const [page, setPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [region, setRegion] = useState(null)
  const [pageLoaded, setPageLoaded] = useState(false)
  const [pageFailed, setPageFailed] = useState(false)
  const [pageRequest, setPageRequest] = useState(0)
  const [showPage, setShowPage] = useState(false)
  const [busy, setBusy] = useState('')
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [unconfirmedCommit, setUnconfirmedCommit] = useState(false)
  useNavigationGuard(Boolean(busy || unconfirmedCommit || !finished && (file || preview)))
  const [sharpening, setSharpening] = useState(false)
  const sharpener = useRef(null)
  const session = useRef(null)
  const generation = useRef(null)
  const drawing = useRef(null)
  const editor = useRef(null)
  const missingRows = rowsOf(currentBook, 'Vocabulary').filter(row => !row.fields.image_key)
  const wanted = recoveryMode ? recovery.length : missingRows.length
  const withPage = missingRows.some(row => /^[0-9]{1,6}$/.test(row.fields.pdf_page))
  const askPages = timedOut || !recoveryMode && !withPage
  const bookUrl = curriculumApi + '/' + encodeURIComponent(book.info.fields.curriculum_code)
  const endpoint = bookUrl + '/pdf-imports'
  const importUrl = preview && endpoint + '/' + preview.id
  const matches = (preview?.matches ?? []).filter(match => match.status !== 'ALREADY_HAS_IMAGE')
  const candidateUrl = candidate => importUrl + '/images/' + candidate.id
  const backgroundUrl = version => importUrl + '/backgrounds/' + version
  const oldImage = (key, code) => {
    const asset = recoveryByCode.get(code)?.asset ?? assets.get(key)
    return asset ? assetUrl(asset) : null
  }
  const candidatesFor = match => [...(manual.get(match.term.code) ?? []), ...match.candidates]
  const pickFor = match => choices.get(match.term.code) ?? match.candidates[0]
  const backgroundFor = (match, candidate = pickFor(match), known = backgrounds) =>
    candidate && known.get(candidateKey(match.term.code, candidate.id))
  const versionFor = (match, candidate = pickFor(match), known = backgrounds) => {
    const background = backgroundFor(match, candidate, known)
    if (!background?.version) return null
    const selected = imageVersions.get(candidateKey(match.term.code, candidate.id))
    return (selected ?? goodBackground(background.status)) ? background.version : null
  }
  const imageFor = (match, candidate = pickFor(match), known = backgrounds) => {
    const version = versionFor(match, candidate, known)
    return version ? backgroundUrl(version) : candidateUrl(candidate)
  }
  const sizeFor = match => sizes.get(imageFor(match))
  const reviewState = match => {
    const candidate = pickFor(match)
    if (!candidate) return 'missing'
    const decision = decisions.get(match.term.code)
    if (decision) return decision
    if (!isTrusted(match, candidate)) return 'pending'
    // A replacement must be readable and really larger than the picture it replaces.
    return !recoveryMode || sizeFor(match) && recoverySizeComparison(recoveryByCode.get(match.term.code), sizeFor(match)) !== 'not-larger'
      ? 'accepted' : 'pending'
  }
  const chosen = matches.filter(match => reviewState(match) === 'accepted' && (!recoveryMode || sizeFor(match)))
  const counts = { pending: 0, accepted: 0, missing: 0, '': matches.length }
  for (const match of matches) counts[reviewGroup(reviewState(match))]++
  // Once nothing waits for the teacher, everything is shown again.
  const group = pickedGroup === 'pending' && !counts.pending ? '' : pickedGroup
  const filtered = matches.filter(match => (!group || reviewGroup(reviewState(match)) === group) &&
    (match.term.word + ' ' + match.term.meaning).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const lastIndex = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const current = Math.min(pageIndex, lastIndex)
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize)
  const together = filtered.filter(match => reviewState(match) === 'pending' && canAcceptTogether(match, pickFor(match)) && (!recoveryMode || sizeFor(match)))
  const useCover = Boolean(!recoveryMode && preview?.coverAvailable && !preview.hasCover)
  const canSave = Boolean((chosen.length || useCover) && !busy && !unconfirmedCommit)
  const currentCandidate = detail && pickFor(detail)
  const currentBackground = currentCandidate && backgroundFor(detail, currentCandidate)
  const nextPart = recoveryMode && part + 1 < recoveryParts.length

  useEffect(() => () => {
    sharpener.current?.abort()
    if (session.current) void fetchJson(session.current + '/cancel', {}).catch(() => {})
  }, [])

  useEffect(() => {
    if (detail && window.matchMedia('(max-width: 829px)').matches) editor.current?.scrollIntoView({ block: 'nearest' })
  }, [detail, showPage])

  // Replacements are measured up front, also those in a group that is not on screen.
  const measured = recoveryMode && preview ? matches.filter(pickFor).map(match => imageFor(match)).join('\n') : ''
  useEffect(() => {
    let active = true
    for (const src of measured.split('\n').filter(Boolean)) {
      if (sizes.has(src)) continue
      const image = new Image()
      image.onload = () => { if (active) setSizes(old => new Map(old).set(src, { width: image.naturalWidth, height: image.naturalHeight })) }
      image.onerror = () => { if (active) setSizes(old => new Map(old).set(src, null)) }
      image.src = src
    }
    return () => { active = false }
  }, [measured])

  async function analyze({ nextIndex = part, from = currentBook } = {}) {
    if (!session.current && !file) return
    if (!session.current && file.size > pdfUploadLimit) {
      setError(new RequestError('PDF_SIZE').message)
      return
    }
    setError('')
    setBusy(session.current ? 'Đang đối chiếu từ vựng…' : 'Đang tải PDF và tìm ảnh cho từng từ…')
    const scope = { unit: null, replace: recoveryMode, removeBackground: true,
      first: askPages && first ? Number(first) : null, last: askPages && last ? Number(last) : null }
    const params = new URLSearchParams(Object.entries(scope).filter(([, value]) => value !== null))
    if (recoveryMode) {
      scope.vocabulary = recoveryParts[nextIndex].map(item => item.row.fields.vocabulary_code)
      scope.recoveryRevision = from.revision
      for (const code of scope.vocabulary) params.append('vocabulary', code)
      params.set('recoveryRevision', String(scope.recoveryRevision))
    }
    const requestId = crypto.randomUUID?.()
    if (requestId) params.set('requestId', requestId)
    const progressController = new AbortController()
    let progressTimer
    async function pollProgress() {
      try {
        const response = await fetch(endpoint + '/progress/' + requestId, { signal: progressController.signal })
        if (response.ok) {
          const data = await response.json()
          if (!progressController.signal.aborted && data.totalPages > 0) setProgress(data)
        }
      } catch { /* Progress is optional when the connection is interrupted. */ }
      if (!progressController.signal.aborted) progressTimer = setTimeout(pollProgress, 1000)
    }
    if (requestId) progressTimer = setTimeout(pollProgress, 700)
    try {
      const destination = session.current
        ? session.current + '/analyze' + (requestId ? '?requestId=' + requestId : '') : endpoint + '?' + params
      const data = await requestJson(destination, {
        method: 'POST',
        body: session.current ? JSON.stringify(scope) : file,
        headers: { 'Content-Type': session.current ? 'application/json' : 'application/pdf',
          [storageGenerationHeader]: generationOf(from) },
      }, { timeout: 240_000, readOnly: true, codes: { 413: 'PDF_SIZE', 504: 'PDF_TIMEOUT' },
        expected: data => typeof data?.id === 'string' && Number.isInteger(data.revision) && Array.isArray(data.matches) })
      resetReview()
      session.current = endpoint + '/' + data.id
      generation.current = generationOf(data)
      setPart(nextIndex)
      setFinished(false)
      setBackgrounds(new Map((data.backgrounds ?? []).map(item => [candidateKey(item.ref.vocabulary, item.ref.candidate), item])))
      setGroup(!recoveryMode && data.matches.some(match => match.candidates.length && !isTrusted(match, match.candidates[0])) ? 'pending' : '')
      setPreview(data)
      return true
    } catch (failure) {
      if (failure.code === 'PDF_SESSION') session.current = null
      const slow = failure.kind === 'timeout' || failure.code === 'PDF_TIMEOUT'
      if (slow) setTimedOut(true)
      setError(slow ? messageFor('PDF_TIMEOUT') : actionErrorMessage(failure))
    } finally {
      clearTimeout(progressTimer)
      progressController.abort()
      setProgress(null)
      setBusy('')
    }
  }

  // An expired review goes back to the first step, where the same file can be read again.
  function fail(failure) {
    if (failure.code === 'PDF_SESSION') {
      session.current = null
      setPreview(null)
      setDetail(null)
    }
    setError(actionErrorMessage(failure))
  }

  // A picture the teacher turned down stays turned down when the same file is searched again.
  function resetReview() {
    setChoices(new Map())
    setSizes(new Map())
    setImageVersions(new Map())
    setDecisions(previous => new Map([...previous].filter(([, value]) => value === 'rejected')))
    setManual(new Map())
    setDetail(null)
    setQuery('')
    setPageIndex(0)
  }

  function changePage(next, currentRegion = null) {
    setPage(next)
    setPageInput(String(next))
    setRegion(currentRegion)
    if (next !== page || !showPage || !detail || pageFailed) {
      setPageLoaded(false)
      setPageFailed(false)
    }
    drawing.current = null
  }

  function openDetail(match, viewPage = !pickFor(match)) {
    setDetail(match)
    setShowPage(viewPage)
    const candidate = pickFor(match)
    const hintedPage = Number(match.term.hints?.page)
    const target = candidate?.page ?? (hintedPage >= 1 && hintedPage <= preview.pages ? hintedPage : preview.first)
    changePage(target, candidate?.region ?? null)
  }

  function decide(matching, decision) {
    setDecisions(previous => {
      const next = new Map(previous)
      for (const match of matching) next.set(match.term.code, decision)
      return next
    })
  }

  function choose(match, candidate) {
    setChoices(previous => new Map(previous).set(match.term.code, candidate))
    decide([match], 'accepted')
  }

  function selectImageVersion(match, processed) {
    const candidate = pickFor(match)
    if (!candidate || busy) return
    setImageVersions(previous => new Map(previous).set(candidateKey(match.term.code, candidate.id), processed))
    decide([match], 'accepted')
  }

  function pointerPosition(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: bounded((event.clientX - rect.x) / rect.width), y: bounded((event.clientY - rect.y) / rect.height) }
  }

  function startCrop(event) {
    if (!pageLoaded || busy || !event.isPrimary || event.button !== 0) return
    const action = event.target.closest('[data-crop-action]')?.dataset.cropAction ?? 'draw'
    drawing.current = { start: pointerPosition(event), original: region, action }
    if (action === 'draw') setRegion(null)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveCrop(event) {
    if (!drawing.current || !event.isPrimary) return
    const end = pointerPosition(event)
    const { start, original, action } = drawing.current
    const dx = end.x - start.x
    const dy = end.y - start.y
    if (action === 'draw') {
      setRegion({ x: Math.min(start.x, end.x), y: Math.min(start.y, end.y), width: Math.abs(dx), height: Math.abs(dy) })
    } else if (action === 'move') {
      setRegion({ ...original, x: bounded(original.x + dx, 0, 1 - original.width),
        y: bounded(original.y + dy, 0, 1 - original.height) })
    } else {
      const right = Math.min(1, original.x + original.width)
      const bottom = Math.min(1, original.y + original.height)
      const minWidth = Math.min(.01, original.width)
      const minHeight = Math.min(.01, original.height)
      const x = action.endsWith('w') ? bounded(original.x + dx, 0, right - minWidth) : original.x
      const y = action.startsWith('n') ? bounded(original.y + dy, 0, bottom - minHeight) : original.y
      setRegion({ x, y, width: (action.endsWith('e') ? bounded(right + dx, x + minWidth) : right) - x,
        height: (action.startsWith('s') ? bounded(bottom + dy, y + minHeight) : bottom) - y })
    }
  }

  async function cut() {
    if (!detail || !region || busy) return
    setBusy('Đang cắt ảnh…')
    setError('')
    try {
      const result = await fetchJson(importUrl + '/crop', {
        vocabulary: detail.term.code, region: { ...region, page },
      }, undefined, undefined, { timeout: 60_000, readOnly: true, expected: data => typeof data?.id === 'string' })
      const { background, ...cropped } = result
      const candidate = { ...cropped, manual: true }
      const previousCrop = manual.get(detail.term.code)?.[0]
      const previousKey = previousCrop && candidateKey(detail.term.code, previousCrop.id)
      setBackgrounds(previous => {
        const next = new Map(previous)
        next.delete(previousKey)
        if (background) next.set(candidateKey(detail.term.code, candidate.id), background)
        return next
      })
      setImageVersions(previous => { const next = new Map(previous); next.delete(previousKey); return next })
      setManual(previous => new Map(previous).set(detail.term.code, [candidate]))
      choose(detail, candidate)
      setRegion(null)
      setShowPage(false)
      setPageLoaded(false)
    } catch (failure) {
      if (failure.code === 'PDF_LIMIT') setError('Cô đã cắt khá nhiều ảnh. Cô bấm Lưu trước rồi cắt tiếp nhé.')
      else fail(failure)
    } finally { setBusy('') }
  }

  // Backgrounds that did not fit the first pass are cleaned just before saving. Without one, the original is kept.
  async function preparePapers(targets, known) {
    let result = known
    for (let round = 0; round < 3; round++) {
      const waiting = targets.filter(match => backgroundFor(match, pickFor(match), result)?.status === 'PENDING')
      if (!waiting.length) break
      try {
        const items = await requestJson(importUrl + '/backgrounds', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ candidates: waiting.map(match => ({ vocabulary: match.term.code, candidate: pickFor(match).id })), strength: 'AUTO' }) },
        { timeout: 90_000, readOnly: true, expected: data => Array.isArray(data) && data.every(item => item?.ref && typeof item.status === 'string') })
        result = new Map([...result, ...items.map(item => [candidateKey(item.ref.vocabulary, item.ref.candidate), item])])
        if (items.every(item => item.status === 'PENDING')) break
      } catch (failure) {
        if (failure.code === 'PDF_SESSION') throw failure
        break
      }
    }
    return result
  }

  // Sharpens small pictures one at a time. Skipping or failing keeps the reviewed picture.
  async function sharpenPart(targets, known, done, controller) {
    const sharper = new Set()
    if (controller.signal.aborted) return sharper
    setSharpening(true)
    try {
      for (const [index, match] of targets.entries()) {
        setBusy('Đang làm nét ảnh nhỏ ' + (done + index + 1) + '/' + chosen.length + '…')
        const started = performance.now()
        try {
          const candidate = pickFor(match)
          const version = versionFor(match, candidate, known)
          const image = await enhanceImage(imageFor(match, candidate, known), controller.signal)
          if (image) {
            const body = new FormData()
            body.set('image', image)
            const query = new URLSearchParams({ vocabulary: match.term.code, candidate: candidate.id })
            if (version) query.set('version', version)
            await fetchJson(importUrl + '/enhanced?' + query, body, controller.signal)
            sharper.add(match.term.code)
          }
        } catch (failure) {
          if (failure?.code === 'PDF_SESSION') throw failure
          if (failure?.code === 'PDF_LIMIT') break
        }
        // A few pictures may take their time; on a slow computer a long list keeps its originals instead of holding up the save.
        if (tooSlowToSharpen(performance.now() - started, chosen.length - done - index - 1, done + index === 0)) controller.abort()
        if (controller.signal.aborted) break
      }
    } finally { setSharpening(false) }
    return sharper
  }

  // When the answer is lost, the curriculum itself tells whether this part was saved.
  async function commitPart(body, codes, before) {
    try {
      const result = await fetchJson(importUrl + '/commit', body, undefined, generation.current,
        { timeout: 90_000, expected: data => isCurriculumBook(data?.book) })
      return rememberGeneration(result.book, generationOf(result))
    } catch (failure) {
      const lost = isUnconfirmedMutation(failure)
      if (!lost && failure.code !== 'CURRICULUM_CHANGED') throw failure
      const now = await fetchJson(bookUrl, undefined, undefined, undefined, { expected: isCurriculumBook }).catch(() => null)
      if (partLanded(codes, before, now, body.useCover)) return now
      if (lost && now?.revision === before.revision) throw new RequestError('PDF_SAVE_LOST')
      throw failure
    }
  }

  async function save() {
    if (!canSave) return
    setError('')
    setDetail(null)
    const controller = sharpener.current = new AbortController()
    const parts = savingParts(chosen)
    const more = !recoveryMode && preview.limited && chosen.length > 0
    let latest = { ...currentBook, revision: preview.revision }
    let known = backgrounds
    let done = 0
    try {
      for (const [index, targets] of parts.entries()) {
        const codes = targets.map(match => match.term.code)
        setBusy('Đang chuẩn bị ảnh…')
        known = await preparePapers(targets, known)
        setBackgrounds(known)
        const sharper = await sharpenPart(targets, known, done, controller)
        setBusy(chosen.length ? 'Đang lưu ảnh ' + (done + targets.length) + '/' + chosen.length + '…' : 'Đang lưu ảnh bìa…')
        latest = await commitPart({ revision: latest.revision, replace: recoveryMode, useCover: useCover && index === 0,
          picks: targets.map(match => ({ vocabulary: match.term.code, candidate: pickFor(match).id,
            version: versionFor(match, pickFor(match), known), enhanced: sharper.has(match.term.code) })),
          more: index + 1 < parts.length }, codes, latest)
        done += targets.length
        const saved = latest
        setCurrentBook(saved)
        setTally(old => ({ pictures: old.pictures + codes.length, cover: old.cover || useCover }))
        setPreview(old => ({ ...old, revision: saved.revision, hasCover: old.hasCover || useCover,
          matches: old.matches.map(match => codes.includes(match.term.code) ? { ...match, status: 'ALREADY_HAS_IMAGE', candidates: [] } : match) }))
        onSaved(saved)
      }
      const going = more ? await analyze({ from: latest }) : nextPart && await analyze({ nextIndex: part + 1, from: latest })
      if (!going) setFinished(true)
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUnconfirmedCommit(true)
      else fail(failure)
    } finally { setBusy('') }
  }

  const remaining = matches.length
  const reviewing = preview && !finished
  return <CurriculumDialog title={recoveryMode ? 'Sửa ảnh từ PDF' : 'Import ảnh từ PDF'} wide closeButton busy={Boolean(busy)} onClose={() => { if (!busy) onClose() }}>
    <p className="pdf-import-book">{labelOf(book.info)}</p>
    {!preview && <form className="curriculum-form pdf-import-form" onSubmit={event => { event.preventDefault(); if (!busy) void analyze() }}>
      <label>Tệp PDF của giáo trình <input type="file" accept="application/pdf,.pdf" required={!file} disabled={Boolean(busy)}
        onChange={event => {
          const next = event.target.files[0]
          setFile(next ?? null)
          setError(next?.size > pdfUploadLimit ? new RequestError('PDF_SIZE').message : '')
        }} />{file && <small>Đang dùng tệp {file.name}</small>}</label>
      <p>{wanted ? 'MeYu sẽ tự tìm trang, cắt ảnh, xóa nền trắng và làm nét cho ' + wanted + (recoveryMode ? ' từ cần sửa.' : ' từ chưa có ảnh.')
        : 'Mọi từ trong giáo trình đã có ảnh.'}</p>
      {askPages && <fieldset className="pdf-import-tools pdf-import-pages" disabled={Boolean(busy)}>
        <legend>{timedOut ? 'Cô chọn ít trang hơn để tìm nhanh hơn' : 'Excel chưa có số trang. Cô có thể chỉ chỗ để tìm nhanh hơn, hoặc để trống.'}</legend>
        <label>Từ trang <input type="number" min="1" max="300" placeholder="Đầu tệp" value={first} required={Boolean(last)}
          onChange={event => setFirst(event.target.value)} /></label>
        <label>Đến trang <input type="number" min={Number(first) || 1} max={Math.min(300, (Number(first) || 1) + 99)} placeholder="Cuối tệp" value={last} required={Boolean(first)}
          onChange={event => setLast(event.target.value)} /></label>
      </fieldset>}
      <small>Tệp tối đa 100 MB và 300 trang.</small>
      <div className="create-actions">
        <button type="button" className="button quiet" onClick={onClose} disabled={Boolean(busy)}>Hủy</button>
        <button className="button primary" disabled={!session.current && !file || file?.size > pdfUploadLimit || Boolean(busy) || !wanted}>Tìm ảnh</button>
      </div>
    </form>}
    {reviewing && <div className="pdf-review-workspace">
      <div className="pdf-review-scroll">
        <p className="pdf-review-guide" role="status">
          {recoveryParts.length > 1 && recoveryMode && <strong>Đợt {part + 1}/{recoveryParts.length}. </strong>}
          {tally.pictures > 0 && <strong>Đã lưu {tally.pictures} ảnh. </strong>}
          {counts.accepted ? 'MeYu đã chọn sẵn ' + counts.accepted + ' ảnh. Cô chỉ cần bấm Sai ở ảnh chưa đúng rồi Lưu.'
            : counts.pending ? 'Cô xem giúp ' + counts.pending + ' ảnh MeYu chưa chắc nhé.' : 'MeYu chưa tìm thấy ảnh. Cô có thể tự cắt từ trang PDF.'}
          {preview.limited && ' Giáo trình dài nên MeYu sẽ tìm tiếp các từ còn lại sau khi cô lưu.'}
        </p>
        {useCover && <div className="pdf-cover-preview">
          <CardImage src={importUrl + '/cover'} alt="Ảnh bìa từ trang đầu PDF" />
          <p>Giáo trình chưa có ảnh bìa nên trang đầu PDF sẽ làm ảnh bìa.</p>
        </div>}
        {matches.some(match => match.cropStatus === 'SOURCE_MISMATCH') &&
          <p role="status">PDF này khác phiên bản ghi trong Excel, nên MeYu tìm ảnh theo chữ trên trang. Cô xem lại kỹ hơn nhé.</p>}
        {!!preview.skippedPages && <p>{preview.skippedPages} trang chưa đọc được. Ảnh từ các trang còn lại vẫn dùng được.</p>}
        <div className="pdf-import-tools">
          <div className="pdf-review-groups" role="group" aria-label="Nhóm ảnh">{groups.map(([value, label]) =>
            <button type="button" key={value} className="button quiet" aria-pressed={group === value}
              onClick={() => { setGroup(value); setPageIndex(0) }}>{label} ({counts[value]})</button>)}</div>
          <label>Tìm từ<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPageIndex(0) }} /></label>
          {group === 'pending' && together.length > 1 && <button type="button" className="button secondary" disabled={Boolean(busy)}
            onClick={() => { decide(together, 'accepted'); setGroup('accepted'); setPageIndex(0) }}>Dùng cả {together.length} ảnh này</button>}
        </div>
        <div className="pdf-import-review" data-detail={Boolean(detail)}>
          <div>
            <ul className="pdf-import-list">
              {visible.map(match => {
                const { code, word, meaning, units, imageKey, hints } = match.term
                const candidate = pickFor(match)
                const state = reviewState(match)
                const src = candidate && imageFor(match, candidate)
                return <li key={code} data-review={state}>
                  <div className="pdf-import-thumbs">
                    {recoveryMode && imageKey && <figure><CardImage className="pdf-image-matte" src={oldImage(imageKey, code)} alt={'Ảnh hiện tại của ' + word} />
                      <PictureSize size={recoveryByCode.get(code)} /><figcaption>Ảnh hiện tại</figcaption></figure>}
                    {candidate && <figure><CardImage className="pdf-image-matte" src={src} loading="lazy" alt={'Ảnh đề xuất cho ' + word} />
                      {recoveryMode && <><PictureSize size={sizes.get(src)} previous={recoveryByCode.get(code)} /><figcaption>Ảnh mới</figcaption></>}</figure>}
                  </div>
                  <div className="pdf-review-title"><strong lang="en">{word}</strong><span className="pdf-review-state">{labels[state]}</span></div>
                  {meaning && <span>{meaning}</span>}
                  <small>{units.map(item => item.title || item.number).join(' / ')}
                    {(candidate?.page || hints.page) && ' · Trang ' + (candidate?.page || hints.page)}</small>
                  {!candidate?.manual && state !== 'accepted' && cropNotes[match.cropStatus] && <small>{cropNotes[match.cropStatus]}</small>}
                  <div className="pdf-import-row-actions">
                    {candidate && (state === 'accepted'
                      ? <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => decide([match], 'rejected')}>Sai</button>
                      : <button type="button" className="button secondary" disabled={Boolean(busy) || recoveryMode && !sizeFor(match)}
                          onClick={() => decide([match], 'accepted')}>Dùng ảnh này</button>)}
                    {state === 'pending' && <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => decide([match], 'rejected')}>Sai</button>}
                    <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => openDetail(match)}>{candidate ? 'Sửa ảnh' : 'Cắt ảnh từ PDF'}</button>
                  </div>
                </li>
              })}
            </ul>
            {!filtered.length && <p>{query ? 'Không tìm thấy từ phù hợp.' : 'Không có từ nào trong nhóm này.'}</p>}
            {lastIndex > 0 && <nav className="create-actions" aria-label="Trang kết quả">
              <button type="button" className="button quiet" disabled={current === 0} onClick={() => setPageIndex(current - 1)}>Trước</button>
              <span>{current + 1}/{lastIndex + 1}</span>
              <button type="button" className="button quiet" disabled={current === lastIndex} onClick={() => setPageIndex(current + 1)}>Sau</button>
            </nav>}
          </div>
          {detail && <aside ref={editor} className="pdf-import-detail" aria-label={'Ảnh cho ' + detail.term.word}>
            <div className="pdf-import-tools">
              <strong lang="en">{detail.term.word}</strong>
              {(!showPage || currentCandidate) && <button type="button" className="button secondary" disabled={Boolean(busy)} onClick={() => openDetail(detail, !showPage)}>
                {showPage ? 'Xem ảnh đã cắt' : 'Cắt lại từ trang PDF'}
              </button>}
              <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => setDetail(null)}>Xong</button>
            </div>
            {showPage ? <>
              <div className="pdf-import-tools">
                <button type="button" className="button quiet" disabled={page <= 1 || Boolean(busy) || (!pageLoaded && !pageFailed)} onClick={() => changePage(page - 1)}>Trang trước</button>
                <form className="pdf-page-jump" onSubmit={event => {
                  event.preventDefault()
                  const next = Number(pageInput)
                  if (next !== page && next >= 1 && next <= preview.pages) changePage(next)
                }}>
                  <label>Trang PDF <input type="number" min="1" max={preview.pages} value={pageInput} required
                    disabled={Boolean(busy)} onChange={event => setPageInput(event.target.value)} /></label>
                  <span>/ {preview.pages}</span>
                  <button className="button quiet" disabled={Boolean(busy)}>Mở trang</button>
                </form>
                <button type="button" className="button quiet" disabled={page >= preview.pages || Boolean(busy) || (!pageLoaded && !pageFailed)} onClick={() => changePage(page + 1)}>Trang sau</button>
              </div>
              {pageFailed ? <div>
                <p role="alert">Chưa tải được trang PDF.</p>
                <button className="button quiet" type="button" onClick={() => {
                  changePage(page, region)
                  setPageRequest(value => value + 1)
                }}>Thử tải lại trang</button>
              </div> : <>
                <p role="status">{pageLoaded ? 'Kéo để khoanh hình cần lấy. Kéo góc khung để đổi cỡ.' : 'Đang tải trang PDF…'}</p>
                <div className="pdf-import-page">
                  <div className="pdf-import-sheet" onPointerDown={startCrop}
                    onPointerMove={moveCrop} onPointerUp={event => { moveCrop(event); drawing.current = null }}
                    onPointerCancel={() => { setRegion(drawing.current?.original ?? null); drawing.current = null }}>
                    <img key={page + ':' + pageRequest} src={importUrl + '/pages/' + page + (pageRequest ? '?retry=' + pageRequest : '')} alt={'Trang PDF ' + page} draggable={false}
                      onLoad={() => setPageLoaded(true)} onError={() => setPageFailed(true)} />
                    {region && pageLoaded && <span className="pdf-crop-region" data-crop-action="move" aria-hidden="true"
                      style={{ left: region.x * 100 + '%', top: region.y * 100 + '%',
                        width: region.width * 100 + '%', height: region.height * 100 + '%' }}>
                      {['nw', 'ne', 'sw', 'se'].map(corner => <span key={corner} data-crop-action={corner} />)}
                    </span>}
                  </div>
                </div>
                <button type="button" className="button primary" disabled={!region || Boolean(busy)} onClick={cut}>Cắt ảnh này</button>
              </>}
            </> : currentCandidate && <>
              <div className="pdf-image-comparison">
                <figure>
                  <figcaption>Ảnh gốc</figcaption>
                  <div className="pdf-image-matte">
                    <CardImage className="pdf-import-large" src={candidateUrl(currentCandidate)} alt={'Ảnh gốc của ' + detail.term.word} />
                  </div>
                  {currentBackground?.version && <button type="button" className="button quiet" disabled={Boolean(busy)} aria-pressed={!versionFor(detail)}
                    onClick={() => selectImageVersion(detail, false)}>Dùng ảnh gốc</button>}
                </figure>
                {currentBackground?.version && <figure>
                  <figcaption>Đã xóa nền</figcaption>
                  <div className="pdf-image-matte">
                    <CardImage className="pdf-import-large" src={backgroundUrl(currentBackground.version)} alt={'Ảnh đã xóa nền của ' + detail.term.word} />
                  </div>
                  <button type="button" className="button quiet" disabled={Boolean(busy)} aria-pressed={Boolean(versionFor(detail))}
                    onClick={() => selectImageVersion(detail, true)}>Dùng ảnh đã xóa nền</button>
                </figure>}
              </div>
              {currentBackground?.status === 'PENDING' && <p>Nền trắng sẽ được xóa khi lưu.</p>}
              {candidatesFor(detail).length > 1 && <div className="pdf-import-alternatives">{candidatesFor(detail).map((candidate, index) => <button type="button" key={candidate.id} className="button quiet"
                disabled={Boolean(busy)} aria-pressed={currentCandidate.id === candidate.id} onClick={() => choose(detail, candidate)}>
                <CardImage src={candidateUrl(candidate)} loading="lazy" /><span>Ảnh {index + 1} · Trang {candidate.page}</span>
              </button>)}</div>}
            </>}
          </aside>}
        </div>
      </div>
      <footer className="pdf-import-footer">
        {recoveryMode && chosen.length > 0 && <span>Ảnh mới sẽ thay ảnh hiện tại.</span>}
        <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={onClose}>{tally.pictures ? 'Đóng' : 'Hủy'}</button>
        {sharpening && <button type="button" className="button quiet" onClick={() => sharpener.current?.abort()}>Bỏ qua, dùng ảnh gốc</button>}
        {!chosen.length && nextPart
          ? <button type="button" className="button primary" disabled={Boolean(busy)} onClick={() => analyze({ nextIndex: part + 1 })}>Sang đợt tiếp theo</button>
          : <button type="button" className="button primary" disabled={!canSave} onClick={save}>
            {chosen.length ? (recoveryMode ? 'Thay ' : 'Lưu ') + chosen.length + ' ảnh' : useCover ? 'Lưu ảnh bìa' : 'Lưu ảnh'}</button>}
      </footer>
    </div>}
    {finished && <div>
      <p role="status">Đã lưu {tally.pictures} ảnh.{tally.cover && ' Đã lưu ảnh bìa giáo trình.'}
        {remaining > 0 && ' Còn ' + remaining + ' từ ' + (recoveryMode ? 'chưa sửa.' : 'chưa có ảnh.')}</p>
      <div className="create-actions">
        {nextPart && <button type="button" className="button secondary" disabled={Boolean(busy)} onClick={() => analyze({ nextIndex: part + 1 })}>Sang đợt tiếp theo</button>}
        {!recoveryMode && remaining > 0 && <button type="button" className="button secondary" disabled={Boolean(busy)} onClick={() => analyze()}>Tìm tiếp {remaining} từ còn thiếu</button>}
        <button type="button" className="button primary" disabled={Boolean(busy)} onClick={onClose}>Xong</button>
      </div>
    </div>}
    {busy && <p role="status" className="meyu-loading-message"><LoadingSpinner />{progress ? 'Đã đọc ' + progress.pagesRead + '/' + progress.totalPages + ' trang PDF…' : busy}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {unconfirmedCommit && <p className="ui-feedback" data-tone="warning" role="alert">
      Chưa xác nhận được kết quả lưu ảnh. <a href={location.href} target="_blank" rel="noopener">Kiểm tra giáo trình trong tab khác</a>
    </p>}
  </CurriculumDialog>
}
