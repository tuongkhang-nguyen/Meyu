import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LoadingState, PendingLabel } from './loading-state.jsx'
import { Icon } from './art.jsx'
import { draftChecklist, gameReadiness, lessonDefaults, lessonRoomDefaults, maxLessonCards, minimumCards } from './lesson.js'
import { farmGame, vocabularyModes } from './play.jsx'
import { ClassReport } from './report.jsx'
import { actionErrorMessage, fetchJson, isCurriculumBook, isRecoverableReadError, isUnconfirmedMutation } from './room.js'
import { CatalogStatus } from './catalog-ui.jsx'
import { ValidationDialog } from './validation-dialog.jsx'
import { LessonPreviewGame, RoomOptionFields } from './vocabulary.jsx'
import { mysteryOptionsInvalid, mysterySettings } from './mystery-picture.jsx'
import { PlaygroundPreview, playgroundGame } from './playground.jsx'
import { LuckyWheelSummary, wheelBlocked, wheelSettings } from './lucky-wheel.jsx'
import { codeOf, curriculumApi, labelOf, rowsOf } from './curriculum-data.js'
import { visibleUnits } from './unit-collection.js'
import { teachingGames } from './website.jsx'
import { SentenceModeField, sentenceCount, SentenceQuestionPicker, useSentenceModes, useSentenceQuestions } from './sentence-round.jsx'
import { mixedRace, raceCount, useRaceOptions } from './word-race/race-options.jsx'

const defaultDraft = { choiceCount: lessonDefaults.choiceCount }
const selectableMode = mode => mode === 'FARM' || teachingGames.includes(mode) ? mode : lessonDefaults.mode
const playedTime = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' })
const CurriculumSource = lazy(() => import('./curriculum-source.jsx'))
const incompatibleUnit = /^(?:RACE_NO_QUESTIONS|RACE_NEEDS_VOCABULARY|SENTENCE_NO_QUESTIONS|CURRICULUM_SELECTION|LESSON_INVALID|LESSON_SIZE|NOT_ENOUGH_CARDS|VOCABULARY_SIZE|INVALID_GAME_SETTINGS|MYSTERY_NEEDS_OPTIONS|RELAY_NEEDS_CARDS|WHEEL_(?:NEEDS_WORDS|CONFIRM_FEWER|SETTINGS)|FIND_(?:NEEDS_IMAGES|CONFIRM_FEWER|SCENE_CONFIRM_FALLBACK|SCENE_CHANGED))$/

export function RoomGamePicker({ room, lessonName, finished, action, blocked, pending }) {
  const dialog = useRef(null)
  const gameAtOpen = useRef(null)
  const [open, setOpen] = useState(false)
  const [quickUnit, setQuickUnit] = useState(false)
  const [unitQuery, setUnitQuery] = useState('')
  const [loadedUnitBook, setUnitBook] = useState(null)
  const [contentCatalog, setContentCatalog] = useState(null)
  const [catalogError, setCatalogError] = useState(null)
  const [catalogAttempt, retryCatalog] = useState(0)
  const [bookAttempt, retryBook] = useState(0)
  const [selectedBook, setSelectedBook] = useState(null)
  const [selectedUnit, setSelectedUnit] = useState(null)
  const [currentUnitTitle, setCurrentUnitTitle] = useState('')
  const [contentError, setContentError] = useState(null)
  const [uncertainContent, setUncertainContent] = useState(false)
  const [unitError, setUnitError] = useState(null)
  const [switchingUnit, setSwitchingUnit] = useState(null)
  const [unitFallback, setUnitFallback] = useState(null)
  const unitRequest = useRef(false)
  const [source, setSource] = useState('current')
  const [configuration, setConfiguration] = useState(null)
  const [configurationError, setConfigurationError] = useState('')
  const [configurationAttempt, retryConfiguration] = useState(0)
  const [mode, setMode] = useState(() => selectableMode(room.mode))
  const [drafts, setDrafts] = useState({})
  const [failure, setFailure] = useState(null)
  const [curriculum, setCurriculum] = useState(null)
  const [loaded, setLoaded] = useState(null)
  const [preview, setPreview] = useState(null)
  const [previewing, setPreviewing] = useState(false)
  const previewRequest = useRef(null)
  const chooseCurriculum = useCallback((selection, count, items, title) => {
    setCurriculum(selection ? { selection, count, items, title } : null)
    setPreview(null)
    setFailure(null)
  }, [])
  const quickList = quickUnit && !unitFallback
  const bookCode = configuration?.curriculum?.curriculum
  const currentBookTitle = contentCatalog?.find(book => book.code === bookCode)?.title
  const contentBookCode = selectedBook ?? bookCode
  const unitBook = loadedUnitBook?.info.fields.curriculum_code === contentBookCode ? loadedUnitBook : null
  const currentUnit = configuration?.curriculum?.unit
  const draft = drafts[mode] ?? defaultDraft
  const isSentence = mode === 'SENTENCE_FRAME'
  const choiceCount = (isSentence ? [2, 3, 4] : [2, 3]).includes(draft.choiceCount) ? draft.choiceCount : lessonDefaults.choiceCount
  const currentFarm = source === 'current' && room.mode === 'FARM'
  const invalidCurriculum = source === 'curriculum' && (!curriculum || quickUnit &&
    curriculum.selection.curriculum === bookCode && curriculum.selection.unit === currentUnit || !isSentence && curriculum.count > maxLessonCards)
  const visibleGames = teachingGames
  const fixedChoices = mode === 'FARM' ? farmGame.fixedChoiceCount : vocabularyModes[mode]?.fixedChoiceCount
  const isFind = mode === playgroundGame
  const curriculumToLoad = source === 'curriculum' && !isFind && !isSentence ? curriculum : null
  const cards = source === 'current' ? configuration?.cards
    : loaded?.source === source && loaded.curriculum === curriculumToLoad ? loaded.cards : null
  const cardCount = cards?.length ?? curriculum?.count ?? 0
  const sentenceCurriculum = !isSentence ? null : source === 'curriculum' ? curriculum?.selection
    : source === 'current' ? configuration?.curriculum : null
  const sentenceRequest = sentenceCurriculum ?? (source !== 'curriculum' && cards ? { draft: { name: 'Điền câu', cards } } : null)
  const sentenceResult = useSentenceModes(open && isSentence && (sentenceCurriculum ? curriculumApi + '/sentence-preview' : '/api/lessons/sentence-modes'), sentenceRequest)
  const sentenceModes = sentenceResult?.data
  const sentenceKind = draft.sentence?.kind ?? (source === 'current' ? configuration?.sentenceKind : null)
    ?? (sentenceCount(sentenceModes, 'FILL') === 0 && sentenceCount(sentenceModes, 'ORDER') > 0 ? 'ORDER' : 'FILL')
  const sentenceQuestions = useSentenceQuestions(sentenceModes, sentenceKind, sentenceCurriculum)
  const sentenceReady = sentenceCurriculum ? sentenceQuestions.include.length > 0 : sentenceCount(sentenceModes, sentenceKind) > 0
  const isRace = mode === 'WORD_RACE'
  const raceCurriculum = isRace && (source === 'curriculum' ? curriculum?.selection : source === 'current' ? configuration?.curriculum : null)
  const raceScope = raceCurriculum ? { curriculum: raceCurriculum } : cards && { draft: { name: 'Word Race', cards } }
  const raceAvailability = useRaceOptions(open && isRace, raceScope)
  const options = {
    autoReveal: Boolean(draft.autoReveal),
    ...(isRace && { raceQuestions: draft.raceQuestions ?? 10, raceSettings: draft.raceSettings ?? mixedRace }),
    ...(isSentence && { sentence: { kind: sentenceKind, ...(sentenceCurriculum && { include: sentenceQuestions.include }) } }),
    introduceWords: !isFind && mode !== 'FARM' && mode !== 'GUESS_PICTURE' && mode !== 'LUCKY_WHEEL'
      && (draft.introduceWords ?? lessonRoomDefaults(cardCount).introduceWords),
    allowDefaultImages: quickUnit && Boolean(draft.allowDefaultImages),
    ...(mode === 'MISSING_LETTERS' && {
      letters: draft.letters ?? (cards?.some(card => !card.picture) ? { difficulty: 'NORMAL' } : undefined),
    }),
    ...(mode === 'GUESS_PICTURE' && { mystery: mysterySettings(draft.mystery) }),
    ...(mode === 'LUCKY_WHEEL' && { wheel: wheelSettings(draft.wheel) }),
  }
  const readingCards = mode === 'MISSING_LETTERS' && options.letters?.questionCount != null
    ? cards?.slice(0, options.letters.questionCount) : cards
  const minimum = minimumCards(mode, fixedChoices ?? choiceCount)
  const insufficientCards = !isSentence && cardCount < minimum
  const missing = readingCards && !isFind && !isSentence && mode !== 'FARM'
    ? gameReadiness(mode, fixedChoices ?? choiceCount, draftChecklist(readingCards), options.letters, options.allowDefaultImages).missing : []
  const tooManyLetterQuestions = mode === 'MISSING_LETTERS' && options.letters?.questionCount > cardCount
  const invalidOptions = mode === 'GUESS_PICTURE' && mysteryOptionsInvalid(options.mystery, cards) || tooManyLetterQuestions
    || mode === 'LUCKY_WHEEL' && wheelBlocked(cards ?? [], options.wheel)
  const stale = configuration && (configuration.gameId !== room.gameId || quickUnit && room.state !== 'LOBBY')
  const canApply = Boolean(configuration && !stale && !blocked && !invalidCurriculum && !insufficientCards
    && (!isRace || room.playerCount <= 1 && raceCount(options.raceSettings, raceAvailability) > 0)
    && (isSentence ? sentenceReady && (sentenceKind === 'ORDER' || sentenceCurriculum || cardCount >= choiceCount) : isFind || cards) && !missing.length && !invalidOptions)
  const items = useMemo(() => source === 'curriculum' ? curriculum?.items ?? [] : (cards ?? []).map((card, index) => ({
    vocabularyId: String(index), word: card.word, imageId: card.picture?.kind === 'UPLOAD' ? card.picture.value : undefined,
  })), [source, curriculum, cards])
  const sourceName = source === 'curriculum' ? curriculum?.title ?? 'Giáo trình' : lessonName

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    fetchJson('/api/rooms/' + room.code + '/game', undefined, controller.signal).then(data => {
      if (controller.signal.aborted) return
      setConfiguration(data)
      setMode(selectableMode(data.mode))
      setDrafts({ [data.mode]: { ...data, ...(data.sentenceKind && { sentence: { kind: data.sentenceKind } }) } })
    }).catch(error => { if (!controller.signal.aborted) setConfigurationError(error.message) })
    return () => { controller.abort(); previewRequest.current?.abort() }
  }, [open, room.code, configurationAttempt])

  useEffect(() => {
    if (!open || !quickList) return
    const controller = new AbortController()
    fetchJson(curriculumApi, undefined, controller.signal, undefined, { expected: Array.isArray })
      .then(books => { if (!controller.signal.aborted) setContentCatalog(books) })
      .catch(error => { if (!controller.signal.aborted) setCatalogError(error) })
    return () => controller.abort()
  }, [open, quickList, catalogAttempt])

  useEffect(() => {
    if (!open || !quickList || !contentBookCode) return
    const controller = new AbortController()
    fetchJson(curriculumApi + '/' + encodeURIComponent(contentBookCode), undefined, controller.signal, undefined, { expected: isCurriculumBook })
      .then(book => {
        if (controller.signal.aborted) return
        setUnitBook(book)
        if (contentBookCode === bookCode) {
          const unit = rowsOf(book, 'Units').find(row => codeOf('Units', row) === currentUnit)
          if (unit) setCurrentUnitTitle(labelOf(unit))
        }
      })
      .catch(error => { if (!controller.signal.aborted) setUnitError(error) })
    return () => controller.abort()
  }, [open, quickList, contentBookCode, bookCode, currentUnit, bookAttempt])

  useEffect(() => {
    if (open && quickUnit && uncertainContent && room.gameId !== gameAtOpen.current) dialog.current?.close()
  }, [open, quickUnit, uncertainContent, room.gameId])

  useEffect(() => {
    if (!open || source === 'current' || (source === 'curriculum' && !curriculumToLoad)) return
    const controller = new AbortController()
    const { signal } = controller
    async function load() {
      if (source !== 'curriculum') return (await fetchJson('/api/lessons/' + source, undefined, signal)).draft.cards
      if (curriculumToLoad.count > maxLessonCards) return null
      const keys = [...new Set(curriculumToLoad.items.map(item => item.imageKey).filter(Boolean))]
      const query = new URLSearchParams(keys.map(key => ['keys', key]))
      const pictures = keys.length ? await fetchJson(curriculumApi + '/images?' + query, undefined, signal) : []
      const ids = new Map(pictures.map(picture => [picture.key, picture.id]))
      return curriculumToLoad.items.map(({ word, meaning, readPrompt, imageKey }) => ({
        word, meaning, readPrompt, picture: ids.has(imageKey) ? { kind: 'UPLOAD', value: ids.get(imageKey) } : null,
      }))
    }
    setLoaded(null)
    load().then(cards => { if (!signal.aborted) setLoaded({ source, curriculum: curriculumToLoad, cards }) })
      .catch(error => { if (!signal.aborted) setFailure(error) })
    return () => controller.abort()
  }, [open, source, curriculumToLoad])

  function openPicker(unitOnly = false) {
    gameAtOpen.current = room.gameId
    setQuickUnit(unitOnly)
    setUnitQuery('')
    setUnitBook(null)
    setUnitError(null)
    setCatalogError(null)
    setContentCatalog(null)
    setSelectedBook(null)
    setSelectedUnit(null)
    setCurrentUnitTitle('')
    setContentError(null)
    setUncertainContent(false)
    setUnitFallback(null)
    setSource('current')
    setCurriculum(null)
    setConfiguration(null)
    setConfigurationError('')
    setLoaded(null)
    setPreview(null)
    setPreviewing(false)
    setFailure(null)
    setOpen(true)
    dialog.current.showModal()
  }

  const canChangeContent = Boolean(configuration && contentCatalog && unitBook && selectedUnit && !blocked && !stale &&
    (contentBookCode !== bookCode || codeOf('Units', selectedUnit) !== currentUnit))

  async function applyContent() {
    if (unitRequest.current || !canChangeContent) return
    const unit = codeOf('Units', selectedUnit)
    unitRequest.current = true
    setSwitchingUnit(unit)
    setContentError(null)
    setUncertainContent(false)
    try {
      const { mode, sentenceKind, introduceWords, allowDefaultImages, letters, mystery, wheel, findObjects,
        choiceCount, raceQuestions, raceSettings, autoReveal } = configuration
      // Scene proof certifies the old vocabulary, so the server must validate the new scene.
      const nextFindObjects = findObjects && { ...findObjects, sceneSeed: undefined, sceneProof: undefined }
      const response = await action('game', {
        gameId: gameAtOpen.current, unitOnly: true, curriculum: { curriculum: contentBookCode, unit, lessons: [], items: [] },
        mode, choiceCount: sentenceKind === 'ORDER' ? 2 : choiceCount, introduceWords, allowDefaultImages, letters,
        mystery: mode === 'GUESS_PICTURE' ? mysterySettings(mystery) : mystery, wheel, findObjects: nextFindObjects, raceQuestions, raceSettings, autoReveal,
        ...(sentenceKind && { sentence: { kind: sentenceKind } }),
      })
      if (response?.view) dialog.current?.close()
      else if (incompatibleUnit.test(response?.error?.code ?? '') || response?.error?.issues?.length) {
        setUnitFallback(selectedUnit)
        setContentError(response.error)
        setSource('curriculum')
      } else {
        setUncertainContent(isUnconfirmedMutation(response?.error))
        setContentError(response?.error ?? null)
      }
    } finally {
      unitRequest.current = false
      setSwitchingUnit(null)
    }
  }

  function edit(fields) {
    setDrafts(previous => ({ ...previous, [mode]: { ...draft, ...fields } }))
    setPreview(null)
    setFailure(null)
  }

  async function showPreview() {
    if (!canApply || previewing) return
    const controller = new AbortController()
    previewRequest.current = controller
    setPreviewing(true)
    setFailure(null)
    try {
      const result = await fetchJson('/api/lessons/preview', {
        draft: sentenceCurriculum || raceCurriculum ? undefined : { name: sourceName, cards }, curriculum: sentenceCurriculum || raceCurriculum || undefined,
        mode, choiceCount: isSentence && sentenceKind === 'ORDER' ? 2 : fixedChoices ?? choiceCount, ...options,
      }, controller.signal, undefined, { readOnly: true, expected: data => typeof data?.mode === 'string' && Boolean(data.round) })
      if (!controller.signal.aborted) setPreview(result)
    } catch (error) {
      if (!controller.signal.aborted) setFailure(error)
    } finally {
      if (!controller.signal.aborted) setPreviewing(false)
    }
  }

  async function apply(findObjects) {
    if (!canApply || previewing || unitRequest.current || (isFind && !findObjects)) return
    if (quickUnit) unitRequest.current = true
    setFailure(null)
    try {
      const response = await action('game', {
        gameId: gameAtOpen.current,
        ...(quickUnit && { unitOnly: true }),
        lessonId: source === 'current' || source === 'curriculum' ? undefined : source,
        curriculum: isSentence && sentenceCurriculum ? sentenceCurriculum : source === 'curriculum' ? curriculum?.selection : undefined,
        mode,
        choiceCount: isSentence && sentenceKind === 'ORDER' ? 2 : fixedChoices ?? choiceCount,
        ...options,
        findObjects,
        ...(findObjects && { autoReveal: findObjects.revealMode === 'AUTO' }),
      })
      if (response?.error) {
        if (quickUnit) setUncertainContent(isUnconfirmedMutation(response.error))
        setFailure(response.error)
      } else if (response?.view) dialog.current?.close()
    } finally {
      if (quickUnit) unitRequest.current = false
    }
  }

  const locked = Boolean(pending || previewing)
  function actions(findObjects, eligible = true) {
    return <div className="create-actions">
      <button type="button" className="button secondary" disabled={pending} onClick={() => dialog.current.close()}>Hủy</button>
      <button type="button" className="button primary" disabled={!eligible || !canApply || locked}
        onClick={() => apply(findObjects)}>
        <PendingLabel pending={pending} label="Đang áp dụng…">Áp dụng thay đổi</PendingLabel>
      </button>
    </div>
  }

  return <>
    <button type="button" className="button secondary" disabled={blocked} onClick={() => openPicker()}>
      <Icon name="retry" /> {finished ? 'Chọn trò tiếp theo' : 'Đổi bài hoặc đổi kiểu chơi'}
    </button>
    {!finished && room.state === 'LOBBY' && room.curriculumTitle &&
      <button type="button" className="button secondary" disabled={blocked} onClick={() => openPicker(true)}>Đổi nội dung</button>}
    <dialog ref={dialog} className={'close-room-dialog room-game-dialog' + (quickList ? ' room-unit-dialog' : mode === 'LUCKY_WHEEL' ? ' wheel-preparation' : '')} aria-labelledby="room-game-title"
      onClose={() => { setOpen(false); setConfiguration(null); setPreview(null); setSource('current') }}
      onCancel={event => { if (pending || unitRequest.current) event.preventDefault() }}>
      {quickList ? <form className="room-content-picker" onSubmit={event => { event.preventDefault(); void applyContent() }}>
        <header className="room-unit-heading">
          <h2 id="room-game-title">Đổi nội dung</h2>
          <button type="button" className="button quiet" aria-label="Đóng" disabled={Boolean(switchingUnit) || pending}
            onClick={() => { if (!unitRequest.current) dialog.current.close() }}><Icon name="close" /></button>
        </header>
        {configurationError && <CatalogStatus error={configurationError}
          onRetry={() => { setConfigurationError(''); retryConfiguration(value => value + 1) }} />}
        {stale && <p role="alert">Phòng đã đổi trạng thái. Cô đóng và mở lại danh sách nhé.</p>}
        <p className="room-current-content">Đang dùng <strong>{currentBookTitle && currentUnitTitle
          ? currentBookTitle + ' · ' + currentUnitTitle : room.curriculumTitle}</strong></p>
        <label className="teacher-name-field">Giáo trình
          <select value={contentBookCode ?? ''} disabled={!contentCatalog || !configuration || Boolean(switchingUnit) || pending}
            onChange={event => {
              setSelectedBook(event.target.value)
              setSelectedUnit(null)
              setUnitQuery('')
              setUnitBook(null)
              setUnitError(null)
              setContentError(null)
            }}>
            {(!contentBookCode || !contentCatalog?.some(book => book.code === contentBookCode)) &&
              <option value={contentBookCode ?? ''}>{contentBookCode === bookCode ? room.curriculumTitle : 'Chọn giáo trình'}</option>}
            {contentCatalog?.map(book => <option key={book.code} value={book.code}>{book.title}</option>)}
          </select>
        </label>
        {catalogError && <CatalogStatus error={catalogError} onRetry={() => { setCatalogError(null); retryCatalog(value => value + 1) }} />}
        {!contentCatalog && !catalogError && <LoadingState>Đang tải giáo trình…</LoadingState>}
        {unitError && <CatalogStatus error={unitError} onRetry={() => { setUnitError(null); retryBook(value => value + 1) }} />}
        {contentBookCode && !unitBook && !unitError && <LoadingState>Đang tải danh sách Unit…</LoadingState>}
        {contentError && <p className="ui-feedback" data-tone="warning" role="alert">{actionErrorMessage(contentError)}</p>}
          <label className="room-unit-search">
            <span>Tìm Unit</span>
            <span className="room-unit-search-field">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" aria-hidden="true" focusable="false">
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m15.5 15.5 4.5 4.5" />
              </svg>
              <input type="search" placeholder="Nhập số hoặc tên Unit…" value={unitQuery}
                onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }}
                disabled={!unitBook || Boolean(switchingUnit) || pending} onChange={event => setUnitQuery(event.target.value)} />
            </span>
          </label>
        {unitBook && <ul className="room-unit-list" aria-label="Danh sách Unit" aria-busy={Boolean(switchingUnit)}>
          {visibleUnits(rowsOf(unitBook, 'Units'), unitQuery, 'number-asc').map(row => {
            const id = codeOf('Units', row)
            const current = contentBookCode === bookCode && id === currentUnit
            const selected = id === selectedUnit?.fields.unit_code
            return <li key={id}>
              <button type="button" className="button secondary" aria-current={current || undefined}
                aria-pressed={selected} disabled={Boolean(switchingUnit) || pending || stale}
                onClick={() => { setSelectedUnit(row); setContentError(null) }}>
                <span>{row.fields.unit_number || 'Starter'}</span>
                <span>{labelOf(row)}{current && <small> · Đang dùng</small>}</span>
              </button>
            </li>
          })}
          {!visibleUnits(rowsOf(unitBook, 'Units'), unitQuery, 'number-asc').length &&
            <li role="status">{unitQuery ? 'Không tìm thấy Unit phù hợp.' : 'Giáo trình này chưa có Unit.'}</li>}
        </ul>}
        <div className="create-actions room-content-actions">
          <button type="button" className="button secondary" disabled={Boolean(switchingUnit) || pending} onClick={() => dialog.current.close()}>Hủy</button>
          <button type="submit" className="button primary" disabled={!canChangeContent || Boolean(switchingUnit) || pending}>
            <PendingLabel pending={Boolean(switchingUnit) || pending} label="Đang áp dụng…">Áp dụng thay đổi</PendingLabel>
          </button>
        </div>
      </form> : <form onSubmit={event => event.preventDefault()}>
        <h2 id="room-game-title">{unitFallback ? 'Đổi nội dung' : 'Chọn trò chơi'}</h2>
        <p>{finished ? 'Các bé vẫn ở trong phòng. Cô chọn trò chơi tiếp theo rồi áp dụng thay đổi nhé.'
          : 'Các bé vẫn ở trong phòng. Cô chọn kiểu chơi rồi áp dụng thay đổi nhé.'}</p>
        {unitFallback && <div>
          <p role="status"><strong>{contentCatalog?.find(book => book.code === contentBookCode)?.title} · {labelOf(unitFallback)}</strong>
            {' '}chưa phù hợp với cấu hình hiện tại. {actionErrorMessage(contentError)} Cô chọn kiểu chơi, chế độ hoặc cấu hình khác nhé.</p>
          <button type="button" className="button quiet" disabled={locked || blocked} onClick={() => {
            setUnitFallback(null); setSource('current'); setCurriculum(null); setFailure(null); setPreview(null)
          }}>Chọn lại nội dung</button>
        </div>}
        {!configuration && (configurationError
          ? <p role="alert">{configurationError} Cô đóng rồi mở lại cấu hình nhé.</p>
          : <LoadingState>Đang tải cấu hình phòng…</LoadingState>)}
        {stale && <p role="alert">Phòng đã đổi bài ở nơi khác. Cô đóng rồi mở lại cấu hình nhé.</p>}
        <label className="teacher-name-field">Kiểu chơi
          <select value={mode} disabled={locked || !configuration} onChange={event => {
            setMode(event.target.value)
            if (quickUnit) setCurriculum(null)
            setPreview(null)
            setFailure(null)
          }}>
            {currentFarm && <option value="FARM">{farmGame.title}</option>}
            {visibleGames.map(id => <option key={id} value={id}>{vocabularyModes[id].title}</option>)}
          </select>
        </label>
        {isSentence && <SentenceModeField kind={sentenceKind} data={sentenceModes} disabled={locked || !sentenceModes}
          onChange={kind => edit({ sentence: { kind } })} />}
        {isSentence && sentenceResult?.error && <p role="alert">{sentenceResult.error.message}</p>}
        {isSentence && sentenceRequest && !sentenceResult && <p role="status">Đang kiểm tra câu…</p>}
        {isSentence && sentenceCurriculum && sentenceQuestions.items.length > 0 &&
          <SentenceQuestionPicker questions={sentenceQuestions} maximum={maxLessonCards} disabled={locked}
            onChange={() => setPreview(null)} />}
        {isSentence && sentenceModes && !sentenceCount(sentenceModes, sentenceKind) && <p role="status">
          {sentenceKind === 'FILL' ? 'Chưa đủ câu có nghĩa và phương án điền phù hợp.' : 'Chưa có câu phù hợp để xếp từ.'}
          {' '}{unitFallback ? 'Cô chọn chế độ còn câu hoặc đổi nội dung nhé.' : 'Cô chọn chế độ còn câu hoặc chọn trò khác nhé.'}</p>}
        {source === 'curriculum' && <Suspense fallback={<LoadingState variant="catalog">Đang tải giáo trình…</LoadingState>}>
          {(!quickUnit || configuration?.curriculum) && <CurriculumSource mode={mode} disabled={locked || stale}
            fixedBook={quickUnit ? contentBookCode : undefined}
            initialUnit={unitFallback ? codeOf('Units', unitFallback) : undefined} onChange={chooseCurriculum} />}
          {!isSentence && curriculum?.count > maxLessonCards && <p>Chọn tối đa {maxLessonCards} mục cho mỗi trò.</p>}
        </Suspense>}
        {cards?.length > 0 && <details className="room-game-words"><summary>{cards.length} thẻ trong bài</summary>
          <ul>{cards.map((card, index) => <li key={index} lang="en">{card.word}</li>)}</ul>
        </details>}
        {configuration && !isFind && fixedChoices == null && mode !== 'MISSING_LETTERS' && (!isSentence || sentenceKind === 'FILL') && <label className="teacher-name-field">Số phương án
          <select value={choiceCount} disabled={locked} onChange={event => edit({ choiceCount: Number(event.target.value) })}>
            <option value={2} disabled={(!isSentence || !sentenceCurriculum) && cardCount < minimumCards(mode, 2)}>2 phương án</option>
            <option value={3} disabled={(!isSentence || !sentenceCurriculum) && cardCount < minimumCards(mode, 3)}>3 phương án</option>
            {isSentence && <option value={4} disabled={!sentenceCurriculum && cardCount < 4}>4 phương án</option>}
          </select>
        </label>}
        {configuration && !isFind && insufficientCards && !invalidCurriculum && <p role="status">Cấu hình này cần ít nhất {minimum} thẻ.</p>}
        {!insufficientCards && missing.length > 0 && <p role="status">{missing.join(' · ')}</p>}
        {quickUnit && curriculum && invalidOptions && !tooManyLetterQuestions && <p role="status">Unit này chưa phù hợp với cấu hình hiện tại. Cô chỉnh cấu hình hoặc chọn kiểu chơi khác nhé.</p>}
        {tooManyLetterQuestions && <p role="status">Cô chọn tối đa {cardCount} câu cho bài này nhé.</p>}
        {mode === 'RELAY' && <p>{vocabularyModes.RELAY.help}</p>}
        {mode === 'WORD_RACE' && room.playerCount > 1 && <p role="status">Word Race hiện chỉ hỗ trợ một bé.</p>}
        {configuration && isFind ? <PlaygroundPreview items={items} disabled={locked}
          sceneSource={stale ? null : source === 'current' ? { roomCode: room.code, gameId: configuration.gameId }
            : source === 'curriculum' ? curriculum && { curriculum: curriculum.selection } : { lessonId: source }}
          defaultEnvironment={(source === 'current' || quickUnit) && configuration.mode === playgroundGame || source !== 'current' && source !== 'curriculum'
            ? 'MAGIC_PLAYGROUND' : 'AUTO'}
          classification={stale ? null : source === 'current'
            ? { path: '/api/rooms/' + room.code + '/classification', gameId: configuration.gameId }
            : source === 'curriculum' ? { path: curriculumApi + '/classification', body: curriculum?.selection }
              : { path: '/api/lessons/' + source + '/classification' }}
          settings={source === 'current' || quickUnit ? draft.findObjects ?? {} : { ...draft.findObjects, acceptFewer: false }}
          onSettingsChange={findObjects => edit({ findObjects })}
          renderRoom={(findObjects, eligible) => actions(findObjects, eligible)} />
          : <>
            {configuration && <RoomOptionFields options={options} disabled={locked} mode={mode} raceAvailability={raceAvailability}
              cards={cards} maxLetters={cardCount} setOption={(key, value) => edit({ [key]: value })} />}
            {configuration && mode !== 'FARM' && mode !== 'LUCKY_WHEEL' && <button type="button" className="button quiet"
              onClick={showPreview} disabled={!canApply || locked}>{previewing ? 'Đang tải bản xem trước…' : 'Xem trước'}</button>}
          </>}
      </form>}
      {!quickList && preview && <LessonPreviewGame key={preview.round.attemptId} preview={preview} title={sourceName} busy={pending} />}
      {!quickList && (!isFind || !configuration) && <div className="room-game-footer">{actions()}</div>}
      {failure && (isRecoverableReadError(failure) || isUnconfirmedMutation(failure)
        ? <p className="ui-feedback" data-tone="warning" role="alert">{actionErrorMessage(failure)}</p>
        : <ValidationDialog error={failure} onDismiss={() => setFailure(null)} cards={cards} />)}
    </dialog>
  </>
}

export function RoomGameHistory({ games }) {
  const [selection, setSelection] = useState('')
  if (!games?.length) return null
  const game = games.find(item => item.gameId === selection)
  return <details className="panel room-game-history">
    <summary>Tổng kết các trò trước</summary>
    <label className="teacher-name-field">Bài đã chơi
      <select value={selection} onChange={event => setSelection(event.target.value)}>
        <option value="">Chọn tổng kết</option>
        {[...games].reverse().map(item => <option key={item.gameId} value={item.gameId}>
          {item.lessonName} · {playedTime.format(new Date(item.finishedAt))}
        </option>)}
      </select>
    </label>
    {game?.report?.wheel ? <LuckyWheelSummary key={game.gameId} summary={game.report.wheel} />
      : game && <ClassReport key={game.gameId} gameId={game.gameId} lessonName={game.lessonName} report={game.report} />}
  </details>
}
