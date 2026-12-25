import { enhanceImage } from './image-enhance.js'
import { LoadingSpinner } from './loading-state.jsx'
import { useNavigationGuard } from './navigation.js'
import React, { useEffect, useRef, useState } from 'react'
import { CardImage } from './card-image.jsx'
import { recoverySizeComparison } from './image-recovery.js'
import { assetUrl, availableRows, curriculumApi, labelOf, ordered, pdfUploadLimit, rowsOf } from './curriculum-data.js'
import { CurriculumDialog } from './curriculum-editor.jsx'
import { actionErrorMessage, fetchJson, generationOf, isCurriculumBook, isUnconfirmedMutation, messageFor, rememberGeneration, requestJson, RequestError, storageGenerationHeader } from './room.js'

const labels = {
  pending: 'Chờ kiểm tra',
  accepted: 'Đã xác nhận',
  rejected: 'Cần sửa',
  NOT_FOUND: 'Chưa tìm thấy',
  ALREADY_HAS_IMAGE: 'Đã có ảnh',
  BACKGROUND_REVIEW: 'Cần kiểm tra nền',
}

const cropNotes = {
  UNVERIFIED: 'Chưa xác minh PDF nguồn. Cô đối chiếu ảnh trước khi xác nhận.',
  SOURCE_MISMATCH: 'PDF khác phiên bản của vùng cắt đã lưu.',
  INVALID: 'Vùng cắt từ Excel chưa đầy đủ hoặc nằm ngoài trang.',
  UNAVAILABLE: 'Chưa cắt được vùng này. Cô kiểm tra trang và kích thước vùng.',
}

const backgroundLabels = { PROCESSED: 'Đã xóa nền', BORDER_REMOVED: 'Đã xóa viền trắng', ILLUSTRATION: 'Giữ hình minh họa gốc',
  PARTIAL: 'Xóa nền một phần', TRANSPARENT: 'Đã có nền trong suốt', REVIEW: 'Cần kiểm tra nền' }
const strengths = { AUTO: 'Tự động', GENTLE: 'Nhẹ', STANDARD: 'Tiêu chuẩn', STRONG: 'Mạnh', CHARACTER: 'Bảo vệ nhân vật', BORDER_ONLY: 'Chỉ xóa viền trắng' }
const goodBackground = status => status === 'PROCESSED' || status === 'BORDER_REMOVED'
const needsBackgroundReview = background => ['REVIEW', 'PARTIAL'].includes(background?.status)
const candidateKey = (code, candidate) => code + '/' + candidate

const bounded = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value))

function RecoveryPreview({ src, alt, previous, onStatus }) {
  const [size, setSize] = useState(null)
  const result = size?.src === src ? size : null
  const comparison = recoverySizeComparison(previous, result)
  return <><CardImage className="pdf-image-matte" src={src} loading="lazy" alt={alt} showStatus={!src} missingLabel="Chưa có ảnh gốc" onSourceStatus={info => {
    setSize({ ...info, src }); onStatus?.(info.status)
  }} />
    {result?.status === 'UNREADABLE' ? <small role="status">Không tải được ảnh gốc</small> : result?.width && <small>{result.width} × {result.height}px</small>}
    {previous && comparison === 'not-larger' && <small>Không tăng độ phân giải — cô kiểm tra trước khi chọn.</small>}
    {src && result?.status === 'AVAILABLE' && <a href={src} target="_blank" rel="noopener noreferrer">Xem kích thước gốc</a>}
  </>
}

export function CurriculumPdfImport({ book, initialUnit, assets, recovery, onClose, onSaved }) {
  const recoveryMode = Boolean(recovery)
  const recoveryByCode = new Map((recovery ?? []).map(item => [item.row.fields.vocabulary_code, item]))
  const [file, setFile] = useState(null)
  const [unit, setUnit] = useState(initialUnit ?? '')
  const [rangeMode, setRangeMode] = useState('auto')
  const [currentBook, setCurrentBook] = useState(book)
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [replace, setReplace] = useState(recoveryMode)
  const [removeBackground, setRemoveBackground] = useState(true)
  const [confirmReplace, setConfirmReplace] = useState(false)
  const [preview, setPreview] = useState(null)
  const [useCover, setUseCover] = useState(false)
  const [configuring, setConfiguring] = useState(true)
  const [confirmation, setConfirmation] = useState('')
  const [includeReview, setIncludeReview] = useState(false)
  const [includeUnverified, setIncludeUnverified] = useState(false)
  const [saved, setSaved] = useState(null)
  const [choices, setChoices] = useState(() => new Map())
  const [recoveryLoaded, setRecoveryLoaded] = useState(() => new Map())
  const [backgrounds, setBackgrounds] = useState(() => new Map())
  const [imageVersions, setImageVersions] = useState(() => new Map())
  const [strength, setStrength] = useState('AUTO')
  const [matte, setMatte] = useState('checker')
  const [decisions, setDecisions] = useState(() => new Map())
  const [manual, setManual] = useState(() => new Map())
  const [status, setStatus] = useState('')
  const [query, setQuery] = useState('')
  const [pageIndex, setPageIndex] = useState(0)
  const [filterUnit, setFilterUnit] = useState('')
  const [detail, setDetail] = useState(null)
  const [page, setPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [zoom, setZoom] = useState(100)
  const [region, setRegion] = useState(null)
  const [pageLoaded, setPageLoaded] = useState(false)
  const [pageFailed, setPageFailed] = useState(false)
  const [pageRequest, setPageRequest] = useState(0)
  const [showPage, setShowPage] = useState(false)
  const [busy, setBusy] = useState('')
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [unconfirmedCommit, setUnconfirmedCommit] = useState(false)
  useNavigationGuard(Boolean(busy || unconfirmedCommit || !saved && (file || preview)))
  const [sharpen, setSharpen] = useState(true)
  const [sharpening, setSharpening] = useState(false)
  const sharpener = useRef(null)
  const session = useRef(null)
  const drawing = useRef(null)
  const editor = useRef(null)
  const units = ordered(rowsOf(book, 'Units'))
  const scopeRows = unit ? availableRows(currentBook, { unit }, 'Vocabulary') : rowsOf(currentBook, 'Vocabulary')
  const searchRows = scopeRows.filter(row => (!recoveryMode || recoveryByCode.has(row.fields.vocabulary_code)) && (replace || !row.fields.image_key))
  const withMetadata = searchRows.filter(row => ['pdf_page', 'image_group', 'image_order', 'image_label'].some(key => row.fields[key]))
  const metadataPages = searchRows.map(row => /^[0-9]{1,6}$/.test(row.fields.pdf_page) ? Number(row.fields.pdf_page) : 0)
  const expectedPages = [...new Set(metadataPages.filter(page => page >= 1 && page <= 300))].sort((a, b) => a - b)
  const endpoint = curriculumApi + '/' + encodeURIComponent(book.info.fields.curriculum_code) + '/pdf-imports'
  const importUrl = preview && endpoint + '/' + preview.id
  const matches = preview?.matches ?? []
  const candidateUrl = candidate => importUrl + '/images/' + candidate.id
  const backgroundUrl = version => importUrl + '/backgrounds/' + version
  const oldImage = (key, code) => {
    const asset = recoveryByCode.get(code)?.asset ?? assets.get(key)
    return asset ? assetUrl(asset) : null
  }
  const candidatesFor = match => [
    ...(manual.get(match.term.code) ?? []), ...match.candidates,
  ]
  const pickFor = match => choices.get(match.term.code) ?? match.candidates[0]
  const reviewState = match => decisions.get(match.term.code) ?? (pickFor(match) ? 'pending' : match.status)
  const backgroundFor = (match, candidate = pickFor(match)) => candidate && backgrounds.get(candidateKey(match.term.code, candidate.id))
  const versionFor = (match, candidate = pickFor(match)) => {
    const background = backgroundFor(match, candidate)
    if (!background?.version) return null
    const selected = imageVersions.get(candidateKey(match.term.code, candidate.id))
    return (selected ?? goodBackground(background.status)) ? background.version : null
  }
  const imageFor = (match, candidate = pickFor(match)) => {
    const version = versionFor(match, candidate)
    return version ? backgroundUrl(version) : candidateUrl(candidate)
  }
  const batchTargets = matches.filter(match => {
    const candidate = pickFor(match)
    return candidate && (!filterUnit || match.term.units.some(item => item.code === filterUnit)) &&
      !choices.has(match.term.code) && !decisions.has(match.term.code) &&
      !imageVersions.has(candidateKey(match.term.code, candidate.id))
  })
  const unprocessed = batchTargets.filter(match => !backgroundFor(match))
  const toRetry = batchTargets.filter(match => needsBackgroundReview(backgroundFor(match)))
  const batchUnit = units.find(item => item.fields.unit_code === (filterUnit || unit))
  const currentCandidate = detail && pickFor(detail)
  const currentBackground = currentCandidate && backgroundFor(detail, currentCandidate)
  const recoveryReady = match => !recoveryMode || recoveryLoaded.get(imageFor(match)) === 'AVAILABLE'
  const chosen = matches.filter(match => reviewState(match) === 'accepted' && pickFor(match) && recoveryReady(match))
  const replacing = chosen.some(match => match.term.imageKey)
  const filtered = matches.filter(match => (!status || (status === 'BACKGROUND_REVIEW'
    ? needsBackgroundReview(backgroundFor(match)) : reviewState(match) === status)) &&
    (!filterUnit || match.term.units.some(item => item.code === filterUnit)) &&
    (match.term.word + ' ' + match.term.meaning).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const lastIndex = Math.max(0, Math.ceil(filtered.length / 20) - 1)
  const current = Math.min(pageIndex, lastIndex)
  const visible = filtered.slice(current * 20, (current + 1) * 20)
  const candidateIsUnverified = match => !pickFor(match)?.manual && match.cropStatus === 'UNVERIFIED'
  const candidateNeedsReview = match => needsBackgroundReview(backgroundFor(match)) ||
    !pickFor(match)?.manual && match.status === 'NEEDS_REVIEW'
  const canBulkConfirm = match => {
    const candidate = pickFor(match)
    return !recoveryMode && candidate && !match.term.imageKey && (candidate.manual || match.source !== 'EXCEL_CONFLICT' &&
      !['SOURCE_MISMATCH', 'INVALID'].includes(match.cropStatus))
  }
  const pendingBulk = rows => rows.filter(match => canBulkConfirm(match) && reviewState(match) === 'pending')
  const pending = pendingBulk(filtered)
  const allPending = pendingBulk(matches)
  const confirmationRows = confirmation === 'all' ? matches : filtered
  const confirmationCandidates = confirmation === 'all' ? allPending : pending
  const toConfirm = confirmationCandidates.filter(match => (includeReview || !candidateNeedsReview(match)) &&
    (includeUnverified || !candidateIsUnverified(match)))
  const alreadyConfirmedInScope = confirmationRows.filter(match => reviewState(match) === 'accepted').length

  useEffect(() => () => {
    sharpener.current?.abort()
    if (session.current) void fetchJson(session.current + '/cancel', {}).catch(() => {})
  }, [])

  useEffect(() => {
    if (detail && window.matchMedia('(max-width: 829px)').matches) editor.current?.scrollIntoView({ block: 'nearest' })
  }, [detail, showPage])

  async function analyze(event) {
    event.preventDefault()
    if ((!file && !session.current) || busy) return
    if (!session.current && file.size > pdfUploadLimit) return setError(new RequestError('PDF_SIZE').message)
    setError('')
    setBusy(session.current ? 'Đang đối chiếu từ vựng…' : 'Đang tải PDF và đối chiếu từ vựng…')
    const scope = { unit: unit || null, replace, removeBackground, first: rangeMode === 'manual' && first ? Number(first) : null,
      last: rangeMode === 'manual' && last ? Number(last) : null }
    const params = new URLSearchParams(Object.entries(scope).filter(([, value]) => value !== null))
    if (recoveryMode) {
      scope.vocabulary = [...recoveryByCode.keys()]
      scope.recoveryRevision = book.revision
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
          [storageGenerationHeader]: generationOf(currentBook) },
      }, { timeout: 240_000, readOnly: true, codes: { 413: 'PDF_SIZE', 504: 'PDF_TIMEOUT' },
        expected: data => typeof data?.id === 'string' && Number.isInteger(data.revision) && Array.isArray(data.matches) })
      if (recoveryMode || !preview || data.id !== preview.id || data.revision !== preview.revision) {
        if (preview) resetReview()
        setUseCover(!recoveryMode && data.coverAvailable && !data.hasCover)
      }
      session.current = endpoint + '/' + data.id
      setConfiguring(false)
      if (recoveryMode) setDetail(null)
      setFilterUnit(unit)
      setBackgrounds(new Map((data.backgrounds ?? []).map(item => [candidateKey(item.ref.vocabulary, item.ref.candidate), item])))
      setPreview(data)
    } catch (failure) {
      if (failure.code === 'PDF_SESSION') session.current = null
      setError(failure.kind === 'timeout' ? messageFor('PDF_TIMEOUT') : actionErrorMessage(failure))
    } finally {
      clearTimeout(progressTimer)
      progressController.abort()
      setProgress(null)
      setBusy('')
    }
  }

  function resetReview() {
    setChoices(new Map())
    setRecoveryLoaded(new Map())
    setBackgrounds(new Map())
    setImageVersions(new Map())
    setDecisions(new Map())
    setManual(new Map())
    setConfirmReplace(false)
  }

  function changeScope() {
    if (saved) {
      setPreview(null)
      setSaved(null)
      resetReview()
    }
    setConfiguring(true)
    setDetail(null)
    setStatus('')
    setQuery('')
    setFilterUnit('')
    setPageIndex(0)
    setError('')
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

  function openDetail(match, viewPage) {
    setDetail(match)
    setShowPage(viewPage)
    setStrength(backgroundFor(match)?.strength ?? 'AUTO')
    const candidate = pickFor(match)
    const hintedPage = Number(match.term.hints?.page)
    const target = candidate?.page ?? (hintedPage >= 1 && hintedPage <= preview.pages ? hintedPage : preview.first)
    changePage(target, candidate?.region ?? null)
    setZoom(100)
  }

  function mark(match, decision) {
    if (decision === "accepted" && !recoveryReady(match)) return
    const code = match.term.code
    if (match.term.imageKey) setConfirmReplace(false)
    setDecisions(previous => {
      const next = new Map(previous)
      if (!decision || next.get(code) === decision) next.delete(code)
      else next.set(code, decision)
      return next
    })
  }

  function choose(match, candidate) {
    if (pickFor(match)?.id === candidate.id) return
    setChoices(previous => new Map(previous).set(match.term.code, candidate))
    mark(match, null)
  }

  function selectImageVersion(match, processed) {
    const candidate = pickFor(match)
    if (!candidate || busy) return
    const key = candidateKey(match.term.code, candidate.id)
    setImageVersions(previous => new Map(previous).set(key, processed))
    if (Boolean(versionFor(match, candidate)) !== processed) mark(match, null)
  }

  async function removePaper(targets, level, individual = false) {
    if (!targets.length || busy) return
    setBusy('Đang xử lý nền ảnh…')
    setError('')
    const candidates = targets.map(match => ({ vocabulary: match.term.code, candidate: pickFor(match).id }))
    try {
      const result = await requestJson(importUrl + '/backgrounds', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidates, strength: level }) }, { timeout: 60_000, readOnly: true,
        expected: data => Array.isArray(data) && data.every(item => item?.ref && typeof item.status === 'string') })
      setBackgrounds(previous => new Map([...previous, ...result.map(item => [candidateKey(item.ref.vocabulary, item.ref.candidate), item])]))
      if (individual) {
        const key = candidateKey(candidates[0].vocabulary, candidates[0].candidate)
        setImageVersions(previous => new Map(previous).set(key, previous.get(key) ?? goodBackground(result[0]?.status)))
        mark(targets[0], null)
      }
    } catch (failure) { setError(actionErrorMessage(failure)) }
    finally { setBusy('') }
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
      }, undefined, undefined, { readOnly: true, expected: data => typeof data?.id === 'string' })
      const { background, ...cropped } = result
      const candidate = { ...cropped, manual: true }
      if (background) setBackgrounds(previous => new Map(previous).set(candidateKey(detail.term.code, candidate.id), background))
      setStrength(background?.strength ?? 'AUTO')
      const previousCrop = manual.get(detail.term.code)?.[0]
      if (previousCrop) {
        const key = candidateKey(detail.term.code, previousCrop.id)
        setBackgrounds(previous => { const next = new Map(previous); next.delete(key); return next })
        setImageVersions(previous => { const next = new Map(previous); next.delete(key); return next })
      }
      setManual(previous => new Map(previous).set(detail.term.code, [candidate]))
      choose(detail, candidate)
      setRegion(null)
      setShowPage(false)
      setPageLoaded(false)
    } catch (failure) { setError(actionErrorMessage(failure)) }
    finally { setBusy('') }
  }

  function openConfirmation(scope) {
    setIncludeReview(scope === 'filtered')
    setIncludeUnverified(false)
    setConfirmation(scope)
  }

  async function confirmImages(targets, allowUnverified = false) {
    if (!targets.length || busy) return
    setBusy('Đang kiểm tra ảnh đề xuất…')
    setError('')
    try {
      const valid = await fetchJson(importUrl + '/review-check', { revision: preview.revision, includeUnverified: allowUnverified,
        picks: targets.map(match => ({ vocabulary: match.term.code, candidate: pickFor(match).id, version: versionFor(match) })) },
        undefined, undefined, { readOnly: true, expected: Array.isArray })
      setDecisions(previous => {
        const next = new Map(previous)
        for (const code of valid) if (!next.has(code)) next.set(code, 'accepted')
        return next
      })
      setConfirmation('')
      if (valid.length !== targets.length) setError('Đã bỏ qua ' + (targets.length - valid.length) + ' ảnh không còn hợp lệ.')
    } catch (failure) {
      setConfirmation('')
      setError(actionErrorMessage(failure))
    } finally { setBusy('') }
  }

  function clearConfirmations() {
    setDecisions(previous => new Map([...previous].filter(([, value]) => value !== 'accepted')))
    setConfirmReplace(false)
  }

  // Sharpens small chosen pictures before saving. Skipping or failing keeps the reviewed picture.
  async function sharpenChosen() {
    const done = new Set()
    const controller = sharpener.current = new AbortController()
    setSharpening(true)
    try {
      for (const [index, match] of chosen.entries()) {
        setBusy('Đang làm nét ảnh nhỏ ' + (index + 1) + '/' + chosen.length + '…')
        const started = performance.now()
        try {
          const file = await enhanceImage(imageFor(match), controller.signal)
          if (file) {
            const body = new FormData()
            body.set('image', file)
            const query = new URLSearchParams({ vocabulary: match.term.code, candidate: pickFor(match).id })
            if (versionFor(match)) query.set('version', versionFor(match))
            await fetchJson(importUrl + '/enhanced?' + query, body, controller.signal)
            done.add(match.term.code)
          }
        } catch (failure) {
          if (['PDF_LIMIT', 'PDF_SESSION'].includes(failure?.code)) break
        }
        // On a computer this slow, keep the remaining originals instead of holding up the save.
        if (controller.signal.aborted || performance.now() - started > 40_000) break
      }
    } finally { setSharpening(false) }
    return done
  }

  async function commit() {
    if ((!chosen.length && !useCover) || busy || unconfirmedCommit || replacing && !confirmReplace) return
    setBusy('Đang lưu ảnh đã chọn…')
    setError('')
    try {
      const enhanced = sharpen ? await sharpenChosen() : new Set()
      setBusy('Đang lưu ảnh đã chọn…')
      const result = await fetchJson(importUrl + '/commit', { revision: preview.revision, replace: confirmReplace && replacing, useCover,
        picks: chosen.map(match => ({ vocabulary: match.term.code, candidate: pickFor(match).id, version: versionFor(match), enhanced: enhanced.has(match.term.code) })) },
        undefined, generationOf(preview), { expected: data => isCurriculumBook(data?.book) })
      rememberGeneration(result.book, generationOf(result))
      setCurrentBook(result.book)
      setSaved(result)
      onSaved(result.book)
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUnconfirmedCommit(true)
      else setError(actionErrorMessage(failure))
    }
    finally { setBusy('') }
  }

  return <CurriculumDialog title={recoveryMode ? "Nâng cấp ảnh từ PDF" : "Import ảnh từ PDF"} wide closeButton busy={Boolean(busy)} onClose={() => { if (!busy) onClose() }}>
    <p className="pdf-import-book">{labelOf(book.info)}</p>
    {configuring && !saved && <form className="curriculum-form pdf-import-form" onSubmit={analyze}>
      {session.current ? <p>Dùng lại tệp PDF {file?.name}</p> :
        <label>Tệp PDF <input type="file" accept="application/pdf,.pdf" required={!file} disabled={Boolean(busy)}
          onChange={event => {
            const next = event.target.files[0]
            setFile(next ?? null)
            setError(next?.size > pdfUploadLimit ? new RequestError('PDF_SIZE').message : '')
          }} /></label>}
      <label>Phạm vi giáo trình <select value={unit} disabled={recoveryMode || Boolean(busy)} onChange={event => setUnit(event.target.value)}>
        <option value="">Toàn bộ giáo trình</option>
        {units.map(item => <option key={item.fields.unit_code} value={item.fields.unit_code}>{labelOf(item)}</option>)}
      </select></label>
      <label>Cách chọn trang <select value={rangeMode} disabled={Boolean(busy)} onChange={event => setRangeMode(event.target.value)}>
        <option value="auto">Tự động xác định trang từ giáo trình</option>
        <option value="manual">Chọn phạm vi trang thủ công</option>
      </select></label>
      {rangeMode === 'auto' ? <small>{searchRows.length} từ cần tìm ảnh · {withMetadata.length} từ có thông tin Excel.
        {expectedPages.length ? ' Trang PDF dự kiến: ' + expectedPages.join(', ') + '.' : ' Chưa có số trang trong Excel.'}
        {expectedPages.length > 0 && metadataPages.some(page => !expectedPages.includes(page)) &&
          ' Với từ chưa có số trang, cô có thể chọn thêm phạm vi thủ công.'}
      </small> : <div className="pdf-import-tools">
        <label>Từ trang PDF <input type="number" min="1" max="300" required placeholder="1" value={first} disabled={Boolean(busy)}
          onChange={event => setFirst(event.target.value)} /></label>
        <label>Đến trang PDF <input type="number" min={Number(first) || 1} max={Math.min(300, (Number(first) || 1) + 99)} required placeholder="Trang cuối" value={last} disabled={Boolean(busy)}
          onChange={event => setLast(event.target.value)} /></label>
      </div>}
      <small>Tối đa 100 MB, 300 trang mỗi tệp và 100 trang mỗi đợt phân tích. Số trang tính từ đầu tệp PDF.</small>
      {recoveryMode && <p className="ui-feedback" data-tone="info">Chỉ xử lý {recovery.length} từ đã chọn từ kết quả kiểm tra ảnh. Cô cần đối chiếu đúng PDF gốc và duyệt từng ảnh; nhiều pixel hơn không đảm bảo ảnh sắc nét hơn.</p>}
      {!recoveryMode && <label className="pdf-import-check"><input type="checkbox" checked={replace} disabled={Boolean(busy)}
        onChange={event => setReplace(event.target.checked)} /> Tìm cả ảnh thay thế cho từ đã có ảnh</label>}
      <label className="pdf-import-check"><input type="checkbox" checked={removeBackground} disabled={Boolean(busy)}
        onChange={event => setRemoveBackground(event.target.checked)} />
        <span>Tự động xóa nền trắng<small>Giúp hình ảnh hiển thị đẹp hơn trong trò chơi. Ảnh gốc vẫn được giữ lại.</small></span>
      </label>
      <div className="create-actions">
        {preview && <button type="button" className="button quiet" disabled={Boolean(busy) || !session.current}
          onClick={() => { setConfiguring(false); setError('') }}>Quay lại duyệt ảnh</button>}
        <button type="button" className="button quiet" onClick={onClose} disabled={Boolean(busy)}>Hủy</button>
        <button className="button primary" disabled={(!session.current && (!file || file.size > pdfUploadLimit)) || Boolean(busy)}>{recoveryMode ? "Bắt đầu nâng cấp" : "Tự động tìm hình ảnh"}</button>
      </div>
    </form>}
    {preview && !configuring && !saved && <div className="pdf-review-workspace">
      <div className="pdf-review-scroll">
        <div className="pdf-import-summary" aria-label="Tổng quan">
          <strong>{matches.length} từ vựng</strong>
          <span>Đã phân tích {preview.analyzedPages.length}/{preview.pages} trang PDF.</span>
          {recoveryMode && <span>{matches.filter(match => pickFor(match)).length} có đề xuất · {matches.filter(match => !pickFor(match)).length} cần tìm/cắt lại · {chosen.length} đã duyệt</span>}
        </div>
        {!recoveryMode && (preview.coverAvailable ? <div className="pdf-cover-preview">
          <CardImage src={importUrl + '/cover'} alt="Ảnh bìa từ trang đầu PDF" />
          <div>
            <label className="pdf-import-check"><input type="checkbox" checked={useCover} disabled={Boolean(busy)}
              onChange={event => setUseCover(event.target.checked)} /> Sử dụng trang đầu PDF làm ảnh bìa giáo trình</label>
            {preview.hasCover && <small>Chọn mục này để thay ảnh bìa hiện tại.</small>}
          </div>
        </div> : <p role="status">Không tạo được ảnh bìa từ trang đầu. Cô vẫn có thể nhập ảnh từ vựng.</p>)}
        {matches.some(match => match.cropStatus === "SOURCE_MISMATCH") && <p role="status">PDF đã tải khác phiên bản ghi trong Excel. Cô kiểm tra ảnh dự phòng hoặc cập nhật thông tin nguồn.</p>}
        {matches.some(match => match.source === "EXCEL_CONFLICT" && match.cropStatus === "NONE") && <p role="status">
          Một số thông tin Excel không khớp trang, ảnh hoặc phiên bản PDF. Cô kiểm tra các đề xuất tìm tự động.
        </p>}
        {matches.some(match => match.status !== "ALREADY_HAS_IMAGE") && !matches.some(match => pickFor(match)) &&
          <p role="status">Đã đọc được các trang PDF. Cô chọn <strong>Chỉnh vùng cắt</strong> để lấy ảnh từ trang gốc.</p>}
        {!!preview.skippedPages && <p>{preview.skippedPages} trang chưa phân tích được. Các đề xuất từ những trang còn lại vẫn dùng được.</p>}
        <div className="pdf-import-tools">
          <label>Tìm từ vựng<input type="search" value={query} onChange={event => { setQuery(event.target.value); setPageIndex(0) }} /></label>
          <label>Trạng thái<select value={status} onChange={event => { setStatus(event.target.value); setPageIndex(0) }}>
            <option value="">Tất cả</option>
            {Object.entries(labels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select></label>
          <label>Chủ đề<select value={filterUnit} onChange={event => { setFilterUnit(event.target.value); setPageIndex(0) }}>
            <option value="">Tất cả</option>
            {units.map(item => <option key={item.fields.unit_code} value={item.fields.unit_code}>{labelOf(item)}</option>)}
          </select></label>
          {!recoveryMode && <><button type="button" className="button secondary" disabled={!pending.length || Boolean(busy)}
            onClick={() => pending.some(candidateIsUnverified) ? openConfirmation("filtered") : confirmImages(pending)}>
            Xác nhận ảnh đang hiển thị ({pending.length})
          </button>
          <button type="button" className="button secondary" disabled={!allPending.length || Boolean(busy)}
            onClick={() => openConfirmation("all")}>Xác nhận tất cả ảnh ({allPending.length})</button></>}
          <small>{batchUnit ? "Phạm vi xóa nền: " + labelOf(batchUnit) : "Phạm vi xóa nền: Toàn bộ giáo trình"}</small>
          <button type="button" className="button quiet" disabled={!unprocessed.length || Boolean(busy)}
            onClick={() => removePaper(unprocessed, "AUTO")}>Xóa nền hàng loạt ({unprocessed.length})</button>
          <button type="button" className="button quiet" disabled={!toRetry.length || Boolean(busy)}
            onClick={() => removePaper(toRetry, "CHARACTER")}>Thử lại ảnh cần kiểm tra ({toRetry.length})</button>
        </div>
        <div className="pdf-import-review" data-detail={Boolean(detail)}>
          <div>
            <ul className="pdf-import-list">
              {visible.map(match => {
                const { code, word, meaning, units, imageKey, hints } = match.term
                const candidate = pickFor(match)
                const state = reviewState(match)
                const background = backgroundFor(match, candidate)
                const backgroundLabel = !versionFor(match, candidate) && goodBackground(background?.status) ? 'Giữ ảnh gốc'
                  : backgroundLabels[background?.status] ?? 'Giữ ảnh gốc'
                const source = candidate?.manual ? "Cắt thủ công" : candidate?.region ? "Tọa độ Excel" :
                  match.source === "EXCEL" ? "Tìm theo thông tin Excel" : "Tìm tự động"
                return <li key={code} data-review={state}>
                  <div className="pdf-import-thumbs">
                    {imageKey && <figure>{recoveryMode ? <RecoveryPreview src={oldImage(imageKey, code)} alt={"Ảnh hiện tại của " + word} /> : <CardImage src={oldImage(imageKey, code)} loading="lazy" alt={"Ảnh hiện tại của " + word} />}<figcaption>Ảnh hiện tại</figcaption></figure>}
                    {candidate && <figure>{recoveryMode ? <RecoveryPreview key={imageFor(match, candidate)} src={imageFor(match, candidate)} previous={recoveryByCode.get(code)} onStatus={value => setRecoveryLoaded(old => new Map(old).set(imageFor(match, candidate), value))} alt={"Ảnh đề xuất cho " + word} /> : <CardImage className="pdf-image-matte" src={imageFor(match, candidate)} loading="lazy" alt={"Ảnh đề xuất cho " + word} />}
                      {(imageKey || recoveryMode) && <figcaption>Ảnh mới</figcaption>}</figure>}
                  </div>
                  <div className="pdf-review-title"><strong lang="en">{word}</strong><span className="pdf-review-state">{labels[state]}</span></div>
                  {meaning && <span>{meaning}</span>}
                  <small>{units.map(item => item.title || item.number).join(" / ")}
                    {(candidate?.page || hints.page) && " · Trang PDF " + (candidate?.page || hints.page)}</small>
                  {candidate && <small><span>{source}</span> · <span>{backgroundLabel}</span></small>}
                  {!candidate?.manual && cropNotes[match.cropStatus] && <small>{cropNotes[match.cropStatus]}</small>}
                  {match.status !== "ALREADY_HAS_IMAGE" && <div className="pdf-import-row-actions">
                    {candidate && <>
                      <button type="button" className="button secondary" disabled={Boolean(busy) || !recoveryReady(match)} aria-pressed={state === "accepted"} onClick={() => mark(match, "accepted")}>Đúng</button>
                      <button type="button" className="button quiet" disabled={Boolean(busy)} aria-pressed={state === "rejected"} onClick={() => mark(match, "rejected")}>Sai</button>
                      <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => openDetail(match, false)}>Chỉnh sửa ảnh</button>
                    </>}
                    <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => openDetail(match, true)}>Chỉnh vùng cắt</button>
                  </div>}
                </li>
              })}
            </ul>
            {!filtered.length && <p>Không tìm thấy từ phù hợp.</p>}
            {lastIndex > 0 && <nav className="create-actions" aria-label="Trang kết quả">
              <button type="button" className="button quiet" disabled={current === 0} onClick={() => setPageIndex(current - 1)}>Trước</button>
              <span>{current + 1}/{lastIndex + 1}</span>
              <button type="button" className="button quiet" disabled={current === lastIndex} onClick={() => setPageIndex(current + 1)}>Sau</button>
            </nav>}
          </div>
          {detail && <aside ref={editor} className="pdf-import-detail" aria-label={'Ảnh cho ' + detail.term.word}>
            <div className="pdf-import-tools">
              <strong lang="en">{detail.term.word}</strong>
              <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => openDetail(detail, !showPage)}>
                {showPage ? 'Chỉnh sửa ảnh' : 'Cắt lại từ PDF'}
              </button>
              <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => setDetail(null)}>Đóng bản xem</button>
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
                <label>Thu phóng <select value={zoom} onChange={event => setZoom(Number(event.target.value))}>
                  {[75, 100, 125, 150].map(value => <option key={value} value={value}>{value}%</option>)}
                </select></label>
              </div>
              {pageFailed ? <div>
                <p role="alert">Chưa tải được trang PDF.</p>
                <button className="button quiet" type="button" onClick={() => {
                  changePage(page, region)
                  setPageRequest(value => value + 1)
                }}>Thử tải lại trang</button>
              </div> : <>
                <p role="status">{pageLoaded ? 'Kéo vùng cắt để di chuyển, kéo góc để đổi cỡ hoặc khoanh vùng mới.' : 'Đang tải trang PDF…'}</p>
                <div className="pdf-import-page">
                  <div className="pdf-import-sheet" style={{ width: zoom + '%' }} onPointerDown={startCrop}
                    onPointerMove={moveCrop} onPointerUp={event => { moveCrop(event); drawing.current = null }}
                    onPointerCancel={() => { setRegion(drawing.current?.original ?? null); drawing.current = null }}>
                    <img key={page + ':' + pageRequest} src={importUrl + '/pages/' + page + (pageRequest ? '?retry=' + pageRequest : '')} alt={'Trang PDF ' + page} draggable={false}
                      onLoad={() => setPageLoaded(true)} onError={() => setPageFailed(true)} />
                    {region && pageLoaded && <span className="pdf-crop-region" data-crop-action="move" aria-hidden="true"
                      style={{ left: region.x * 100 + '%', top: region.y * 100 + '%',
                        width: region.width * 100 + '%', height: region.height * 100 + '%' }}>
                      {["nw", "ne", "sw", "se"].map(corner => <span key={corner} data-crop-action={corner} />)}
                    </span>}
                  </div>
                </div>
                <button type="button" className="button secondary" disabled={!region || Boolean(busy)} onClick={cut}>Xem ảnh vừa cắt</button>
              </>}
            </> : <>
              {currentCandidate && <>
                <div className="pdf-import-tools">
                  <label>Nền xem trước<select value={matte} onChange={event => setMatte(event.target.value)}>
                    <option value="checker">Ô caro</option><option value="light">Màu sáng</option><option value="dark">Màu tối</option>
                  </select></label>
                  <label>Mức xóa nền<select value={strength} disabled={Boolean(busy)} onChange={event => setStrength(event.target.value)}>
                    {Object.entries(strengths).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select></label>
                  <button type="button" className="button secondary" disabled={Boolean(busy)} onClick={() => removePaper([detail], strength, true)}>Xử lý lại ảnh</button>
                </div>
                <div className="pdf-image-comparison">
                  <figure>
                    <figcaption>Ảnh gốc</figcaption>
                    <div className="pdf-image-matte" data-matte={matte}>
                      <CardImage className="pdf-import-large" src={candidateUrl(currentCandidate)} alt={"Ảnh gốc của " + detail.term.word} />
                    </div>
                    <button type="button" className="button quiet" disabled={Boolean(busy)} aria-pressed={!versionFor(detail)}
                      onClick={() => selectImageVersion(detail, false)}>{versionFor(detail) ? "Khôi phục ảnh gốc" : "Dùng ảnh gốc"}</button>
                  </figure>
                  {currentBackground?.version && <figure>
                    <figcaption>{backgroundLabels[currentBackground.status]}</figcaption>
                    <div className="pdf-image-matte" data-matte={matte}>
                      <CardImage className="pdf-import-large" src={backgroundUrl(currentBackground.version)} alt={"Ảnh đã xóa nền của " + detail.term.word} />
                    </div>
                    <button type="button" className="button quiet" disabled={Boolean(busy)} aria-pressed={Boolean(versionFor(detail))}
                      onClick={() => selectImageVersion(detail, true)}>Dùng ảnh đã xóa nền</button>
                  </figure>}
                </div>
                {needsBackgroundReview(currentBackground) && <p role="status">Kiểm tra chi tiết và viền ảnh trước khi chọn. Cô có thể giữ ảnh gốc, thử mức khác hoặc cắt lại.</p>}
                {currentBackground?.status === "TRANSPARENT" && <p>Ảnh gốc đã có nền trong suốt.</p>}
                {currentBackground?.status === "ILLUSTRATION" && <p>Giữ hình minh họa gốc để bảo toàn chi tiết trong cảnh.</p>}
              </>}
              {candidatesFor(detail).length > 1 && <div className="pdf-import-alternatives">{candidatesFor(detail).map((candidate, index) => <button type="button" key={candidate.id} className="button quiet"
                disabled={Boolean(busy)} aria-pressed={pickFor(detail)?.id === candidate.id} onClick={() => { choose(detail, candidate); setStrength(backgroundFor(detail, candidate)?.strength ?? "AUTO") }}>
                <CardImage src={candidateUrl(candidate)} loading="lazy" /><span>Ảnh {index + 1} · PDF trang {candidate.page}</span>
              </button>)}</div>}
              {!pickFor(detail) && <p>Chưa có ảnh đề xuất. Cô có thể cắt ảnh từ trang PDF.</p>}
            </>}
          </aside>}
        </div>
      </div>
      <footer className="pdf-import-footer">
        <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={changeScope}>{recoveryMode ? "Đổi cách chọn trang" : "Đổi phạm vi"}</button>
        {replacing && <label className="pdf-import-check"><input type="checkbox" checked={confirmReplace}
          onChange={event => setConfirmReplace(event.target.checked)} /> Tôi xác nhận thay các ảnh hiện tại đã chọn</label>}
        <span>{chosen.length} ảnh đã xác nhận</span>
        {chosen.length > 0 && <button type="button" className="button quiet" disabled={Boolean(busy)}
          onClick={clearConfirmations}>Bỏ xác nhận toàn bộ</button>}
        <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={onClose}>Hủy</button>
        {sharpening ? <button type="button" className="button quiet" onClick={() => sharpener.current?.abort()}>Bỏ qua, dùng ảnh gốc</button>
          : <label className="pdf-sharpen"><input type="checkbox" checked={sharpen} disabled={Boolean(busy)}
            onChange={event => setSharpen(event.target.checked)} /> Tự làm nét ảnh nhỏ</label>}
        <button type="button" className="button primary" disabled={(!chosen.length && !useCover) || Boolean(busy) || unconfirmedCommit || replacing && !confirmReplace}
          onClick={commit}>Xác nhận và lưu hình ảnh</button>
      </footer>
    </div>}
    {confirmation && <CurriculumDialog title={confirmation === "all" ? "Xác nhận tất cả ảnh" : "Xác nhận ảnh đang hiển thị"}
      closeButton busy={Boolean(busy)} onClose={() => { if (!busy) setConfirmation("") }}>
      <p>{confirmation === "all" ? "Áp dụng cho các chủ đề đã phân tích trong phiên nhập này." : "Áp dụng cho kết quả tìm kiếm và bộ lọc hiện tại."}</p>
      <dl className="pdf-confirm-summary">
        <div><dt>Tổng số từ vựng</dt><dd>{confirmationRows.length}</dd></div>
        <div><dt>Có ảnh đề xuất hợp lệ</dt><dd>{confirmationRows.filter(canBulkConfirm).length}</dd></div>
        <div><dt>Đã xác nhận</dt><dd>{alreadyConfirmedInScope}</dd></div>
        <div><dt>Sẽ xác nhận thêm</dt><dd>{toConfirm.length}</dd></div>
        <div><dt>Bỏ qua</dt><dd>{confirmationRows.length - alreadyConfirmedInScope - toConfirm.length}</dd></div>
        <div><dt>Chờ kiểm tra</dt><dd>{confirmationCandidates.filter(candidateNeedsReview).length}</dd></div>
      </dl>
      <p>Ảnh được đánh dấu xác nhận và chờ cô bấm lưu.</p>
      <label className="pdf-import-check"><input type="checkbox" checked={includeReview} disabled={Boolean(busy)}
        onChange={event => setIncludeReview(event.target.checked)} /> Xác nhận cả ảnh đang chờ kiểm tra</label>
      {confirmationCandidates.some(candidateIsUnverified) && <label className="pdf-import-check">
        <input type="checkbox" checked={includeUnverified} disabled={Boolean(busy)} onChange={event => setIncludeUnverified(event.target.checked)} />
        Tôi đồng ý xác nhận cả {confirmationCandidates.filter(candidateIsUnverified).length} ảnh chưa xác minh PDF nguồn
      </label>}
      <div className="create-actions">
        <button type="button" className="button quiet" disabled={Boolean(busy)} onClick={() => setConfirmation("")}>Hủy</button>
        <button type="button" className="button primary" disabled={!toConfirm.length || Boolean(busy)}
          onClick={() => confirmImages(toConfirm, includeUnverified)}>Xác nhận ({toConfirm.length})</button>
      </div>
    </CurriculumDialog>}
    {saved && <div>
      <p role="status">Đã lưu {saved.newImages} ảnh mới, dùng lại {saved.reusedImages} ảnh, cập nhật {saved.updated} từ và bỏ qua {saved.skipped} từ.{saved.coverSaved && ' Đã lưu ảnh bìa giáo trình.'}</p>
      {recoveryMode ? <p>Ảnh cũ hợp lệ không bị xóa. Đóng cửa sổ để xem thống kê mới và chọn đợt tiếp theo.</p> :
        <button style={{marginRight: "10px", marginTop: "10px"}} type="button" className="button secondary" disabled={Boolean(busy)} onClick={changeScope}>Phân tích phạm vi khác</button>}
      <button type="button" className="button primary" onClick={onClose}>Xong</button>
    </div>}
    {busy && <p role="status" className="meyu-loading-message"><LoadingSpinner />{progress ? "Đã xử lý " + progress.pagesRead + "/" + progress.totalPages + " trang PDF…" : busy}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {unconfirmedCommit && <p className="ui-feedback" data-tone="warning" role="alert">
      Chưa xác nhận được kết quả lưu ảnh. <a href={location.href} target="_blank" rel="noopener">Kiểm tra giáo trình trong tab khác</a>
    </p>}
  </CurriculumDialog>
}
