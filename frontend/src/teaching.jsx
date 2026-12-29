import { base } from './base.js'
import React, { useEffect, useRef, useState } from 'react'
import { Animal, Icon } from './art.jsx'
import { CatalogCover, CatalogSearch, CatalogStatus, LessonCover } from './catalog-ui.jsx'
import { AdventureKart } from './word-race/adventure-kart.jsx'
import { ContentSelection } from './curriculum-source.jsx'
import { codeOf, curriculumApi, gamesPath, groupNames, labelOf, lessonRows, rowsOf, selectedRows,
  studyGameContent, studyPath, teachingContent, wordRacePreviewPath } from './curriculum-data.js'
import { draftChecklist, gameReadiness, lessonDefaults, lessonGamePreference, maxLessonCards, rememberLessonGame, wordKey } from './lesson.js'
import { go, restoreScroll, useNavigationGuard, useRouteUrl } from './navigation.js'
import { PlaygroundPreview, playgroundGame } from './playground.jsx'
import { vocabularyModes } from './play.jsx'
import { actionErrorMessage, fetchJson, generationOf, isCurriculumBook, isRecoverableReadError, isRoomSnapshot, isSavedLesson, isUnconfirmedMutation } from './room.js'
import { ValidationDialog } from './validation-dialog.jsx'
import { UnitCollection } from './unit-collection.jsx'
import { GamePreview } from './game-preview.jsx'
import { teachingGames } from './website.jsx'
import { SentenceModeField, sentenceCount, SentencePreview, SentenceQuestionPicker, useSentenceModes, useSentenceQuestions } from './sentence-round.jsx'
import { raceCount, useRaceOptions } from './word-race/race-options.jsx'
import { WorkspaceCrumbs, useWorkspaceTitle } from './workspace-navigation.jsx'
import './curriculum.css'
import './teaching-workflow.css'
import { StudyProgress } from './study-workflow.jsx'
import { studyStage, restoreStudyChoice } from './study-workflow.js'

function useResource(path) {
  const [result, setResult] = useState(null)
  const [attempt, retry] = useState(0)
  const pending = useRef(false)
  const refresh = () => {
    if (pending.current) return
    pending.current = true
    setResult(current => current?.path === path ? { ...current, error: null, refreshing: true } : null)
    retry(value => value + 1)
  }
  useEffect(() => {
    if (!path) { pending.current = false; return }
    pending.current = true
    const abort = new AbortController()
    const expected = path === curriculumApi || path === base + '/api/lessons' || path === curriculumApi + '/images' ? Array.isArray
      : path === curriculumApi + '/schema' ? data => Array.isArray(data?.sheets)
        : path.startsWith(curriculumApi + '/') ? isCurriculumBook
          : path.startsWith(base + '/api/lessons/') ? data => isSavedLesson(data) && Array.isArray(data.draft?.cards) : isRoomSnapshot
    fetchJson(path, undefined, abort.signal, undefined, { expected }).then(data => {
      if (!abort.signal.aborted) setResult({ path, data })
    })
      .catch(error => { if (!abort.signal.aborted) setResult(current => ({ path, data: current?.path === path ? current.data : undefined, error })) })
      .finally(() => { if (!abort.signal.aborted) pending.current = false })
    return () => { abort.abort(); pending.current = false }
  }, [path, attempt])
  return result && result.path === path ? { ...result, refresh } : {}
}

export function GameLibrary() {
  const url = useRouteUrl()
  const mode = new URLSearchParams(url.split('?')[1]).get('game')
  useEffect(() => { restoreScroll(url) }, [url])
  if (teachingGames.includes(mode)) return <GamePreview key={mode} mode={mode} />
  return <section className="curriculum-library catalog-page">
    <header className="page-heading curriculum-heading"><div><WorkspaceCrumbs current="Trò chơi" /><h1>Trò chơi</h1></div></header>
    <ul className="workspace-game-grid">
      {[...teachingGames.filter(mode => mode !== 'WORD_RACE'), 'WORD_RACE'].map(mode =>
        <li key={mode}><GameCard mode={mode} href={mode === 'WORD_RACE' ? wordRacePreviewPath : gamesPath + '&game=' + mode} /></li>)}
    </ul>
  </section>
}

function GameCard({ mode, href, onSelect, selected, reason, note }) {
  const info = vocabularyModes[mode]
  const content = <>
    <span className="catalog-game-art" data-game={mode} aria-hidden="true">
      {mode === 'WORD_RACE' ? <span className="catalog-kart"><AdventureKart avatar="rabbit" as="span" /></span>
        : mode === 'FIND_OBJECTS' ? <span className="catalog-art-object"><Icon name="eye" size={36} /></span>
          : mode === 'LUCKY_WHEEL' ? <span className="catalog-wheel"><Icon name="wheel" size={29} /></span>
            : <span className="catalog-art-stack">
              <span className="catalog-art-card">
                {mode === 'SENTENCE_FRAME' ? <span lang="en">I see <b>___</b>.</span>
                  : mode === 'MISSING_LETTERS' ? <span lang="en">C <b>_</b> T</span>
                    : mode === 'MEANING_WORD' ? 'Con thỏ'
                      : <Animal animal={mode === 'GUESS_PICTURE' ? 'cow' : 'rabbit'} />}
              </span>
              <span className="catalog-art-object"><Icon name={mode === 'LISTEN_PICTURE' ? 'speaker' : info.icon} size={26} /></span>
            </span>}
    </span>
    <strong>{info.title}</strong>
    <span className="catalog-game-description">{info.help}</span>
    <span className="catalog-card-action">{reason || note || (href ? 'Chơi thử' : 'Cấu hình')}{!reason && <Icon name="arrow" size={18} />}</span>
  </>
  const props = { className: 'panel catalog-card catalog-game-card', 'data-tone': info.color }
  return href ? <a {...props} href={href}>{content}</a>
    : <button {...props} type="button" disabled={Boolean(reason)} aria-pressed={selected}
      aria-label={reason ? info.title + ' · ' + reason : 'Cấu hình ' + info.title} onClick={onSelect}>{content}</button>
}

function Picker({ items, searchLabel, emptyText, href, label, detail, cover, query, onQuery, filters }) {
  const term = query.trim().toLocaleLowerCase()
  const matching = items.filter(item => [label(item), detail?.(item), ...(item.topics ?? [])].filter(Boolean).join(' ')
    .toLocaleLowerCase().includes(term))
  return <div className="study-picker">
    <div className="catalog-toolbar"><CatalogSearch label={searchLabel} value={query} onChange={onQuery} />{filters}</div>
    {matching.length ? <ul className="catalog-grid">{matching.map(item => <li key={item.code ?? item.id}>
      <a className="panel catalog-card" href={href(item)}>{cover(item)}<strong>{label(item)}</strong>
        <span className="catalog-game-description">{detail(item)}</span>
        <span className="catalog-card-action">Chọn <Icon name="arrow" size={18} /></span>
      </a>
    </li>)}</ul> : <CatalogStatus>{items.length ? 'Không tìm thấy kết quả phù hợp.' : emptyText}</CatalogStatus>}
  </div>
}

function availableModes(cards, sources, selectedTable, fixedGame, findItems, sentences) {
  const checks = draftChecklist(cards)
  return teachingGames.filter(mode => (!fixedGame || mode === fixedGame) &&
    (mode === 'SENTENCE_FRAME' && sentences ? true
      : (!selectedTable || sources?.[mode]?.includes(selectedTable)) && (fixedGame === 'LUCKY_WHEEL' || (mode === playgroundGame ? fixedGame === mode ||
      new Set(findItems.filter(item => item.imageId && item.word?.trim()).map(item => item.imageId)).size >= 2
      : !gameReadiness(mode, lessonDefaults.choiceCount, checks, undefined, true).missing.length))))
}

function StudyConfiguration({ QuickRoom, cards, request, game, fixedTable, sources, lessonId, configuring, findItems, sentenceSource, unitFlow, unitSentenceResult }) {
  const [settings, setSettings] = useState(() => ({ ...lessonGamePreference(lessonId), ...(game ? { mode: game } : {}) }))
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const opening = useRef(false)
  const [unconfirmed, setUnconfirmed] = useState(false)
  useNavigationGuard(busy || unconfirmed)
  const lastRoom = configuring ? sessionStorage.getItem('little-english-quest.lastRoom') : null
  const { data: current } = useResource(lastRoom && base + '/api/rooms/' + encodeURIComponent(lastRoom))
  const canCheckSentences = Boolean(sentenceSource || lessonId && (!game || game === 'SENTENCE_FRAME'))
  const sentenceRequest = sentenceSource ?? (lessonId ? { lessonId } : null)
  const lessonSentenceResult = useSentenceModes(!unitFlow && canCheckSentences && (sentenceSource ? curriculumApi + '/sentence-preview' : base + '/api/lessons/sentence-modes'), sentenceRequest)
  const sentenceResult = unitFlow ? unitSentenceResult : lessonSentenceResult
  const sentences = canCheckSentences ? sentenceResult?.data ?? {} : null
  const [sentenceKind, setSentenceKind] = useState(null)
  const [previewKey, setPreviewKey] = useState(null)
  const modes = availableModes(cards, sources, fixedTable, game, findItems, sentences)
  const mode = modes.includes(settings.mode) ? settings.mode : modes[0]
  const isFind = mode === playgroundGame
  const isSentence = mode === 'SENTENCE_FRAME' && Boolean(sentences)
  const kind = sentenceKind ?? (sentenceCount(sentences, 'FILL') === 0 && sentenceCount(sentences, 'ORDER') > 0 ? 'ORDER' : 'FILL')
  const questions = useSentenceQuestions(sentences, kind, sentenceSource)
  const questionCount = sentenceSource ? questions.include.length : sentenceCount(sentences, kind) ?? 0
  const sentenceSettings = { kind, ...(sentenceSource && { include: questions.include }) }
  const sentencePreviewRequest = configuring && isSentence && questionCount > 0 && (kind === 'ORDER' || sentenceSource || cards.length >= settings.choiceCount) ? {
    mode: 'SENTENCE_FRAME', choiceCount: kind === 'ORDER' ? 2 : settings.choiceCount, sentence: sentenceSettings,
    ...(sentenceSource ? { curriculum: sentenceSource } : { draft: { name: 'Điền câu', cards } }),
  } : null
  const previewSignature = JSON.stringify(sentencePreviewRequest)
  const gamePreview = useSentenceModes(previewKey && previewKey === previewSignature && base + '/api/lessons/preview', sentencePreviewRequest)
  const missingPhotos = draftChecklist(cards).pictures.length
  const mystery = game === 'GUESS_PICTURE' || mode === 'GUESS_PICTURE'
  const needsPicture = ['LISTEN_PICTURE', 'PICTURE_WORD', 'TRUE_FALSE', 'SAY_IT'].includes(mode)
  const reusable = current?.role === 'teacher' && ['LOBBY', 'FINISHED'].includes(current.room.state) &&
    !isFind && !(mode === 'WORD_RACE' && current.room.playerCount > 1)
  const ready = !!mode && (isSentence ? questionCount > 0 : cards.length <= maxLessonCards)

  async function openRoom(options, useCurrent) {
    if (opening.current || busy || unconfirmed || !ready) return
    if (isSentence) options = { ...options, sentence: sentenceSettings }
    if (isFind) options = { ...options, introduceWords: false, autoReview: false, allowDefaultImages: false }
    if (useCurrent && !reusable) {
      setError(new Error('Phòng hiện tại chưa sẵn sàng đổi bài. Cô hoàn thành lượt đang chơi trước nhé.'))
      return
    }
    opening.current = true
    setBusy(true)
    setError(null)
    try {
      let view
      if (useCurrent && reusable) {
        const { mode, choiceCount, introduceWords, allowDefaultImages, letters, mystery, wheel, sentence, raceQuestions, raceSettings, autoReveal, pupilIds } = options
        // The room that is already open must also get the child chosen in this form.
        const seated = (current.seats ?? []).filter(seat => seat.taken).map(seat => seat.id)
        if (pupilIds?.length) await fetchJson(base + '/api/rooms/' + current.room.code + '/pupils', { pupilIds: [...new Set([...seated, ...pupilIds])] }, undefined, undefined, { expected: isRoomSnapshot })
        view = await fetchJson(base + '/api/rooms/' + current.room.code + '/game', { gameId: current.room.gameId,
          lessonId, curriculum: isSentence ? sentenceSource : request.selection, mode, choiceCount, introduceWords, allowDefaultImages, letters, mystery, wheel, sentence, raceQuestions, raceSettings, autoReveal },
          undefined, undefined, { expected: isRoomSnapshot })
      } else {
        view = await fetchJson(lessonId ? base + '/api/lessons/' + lessonId + '/rooms' : curriculumApi + '/rooms',
          { ...request, ...(isSentence && sentenceSource && { selection: sentenceSource }), ...options },
          undefined, undefined, { expected: isRoomSnapshot })
      }
      if (lessonId) rememberLessonGame(lessonId, { mode: options.mode, choiceCount: options.choiceCount })
      go(base + '/teacher/' + view.room.code, { saved: true })
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUnconfirmed(true)
      setError(failure)
    } finally { opening.current = false; setBusy(false) }
  }

  return <section className="panel study-config" aria-label="Chọn trò và mở phòng">
    <div className="study-action-bar">
      <div className="study-config-summary"><strong>{mode ? vocabularyModes[mode].title : 'Chưa có trò phù hợp'}</strong><span>{isSentence ? questionCount : cards.length} {isSentence ? 'câu đã chọn' : isFind ? 'mục từ vựng đã chọn' : 'mục đã chọn'}</span></div>
    </div>
    {!isSentence && cards.length > maxLessonCards && <p>Cô chọn tối đa {maxLessonCards} mục.</p>}
    {mystery && <p>{cards.length - missingPhotos} từ có ảnh để chơi.
      {missingPhotos > 0 && ` Bỏ qua ${missingPhotos} từ thiếu ảnh.`}</p>}
    {!mode && <p>{game && vocabularyModes[game]
      ? 'Nội dung này chưa đủ điều kiện cho ' + vocabularyModes[game].title + '. Cô chọn nội dung khác nhé.'
      : 'Cô chọn thêm nội dung phù hợp để mở trò.'}</p>}
    {configuring && (ready || isSentence) && <>
      {!unitFlow && (!game || !isFind) && <label className="study-game-choice">Kiểu chơi
        <select value={mode} disabled={busy} onChange={event => setSettings(before => ({ ...before, mode: event.target.value }))}>
          {modes.map(key => <option key={key} value={key}>{vocabularyModes[key].title}</option>)}
        </select>
      </label>}
    {isSentence && <div className="sentence-setup">
      <SentenceModeField kind={kind} data={sentences} disabled={busy || !sentenceResult?.data}
        onChange={setSentenceKind} />
      {!sentenceResult ? <p role="status">Đang chuẩn bị câu…</p> : sentenceResult.error
        ? <p role="alert">{sentenceResult.error.message}</p>
        : !questionCount && !questions.items.length ? <p>{!sentenceSource ? (kind === 'ORDER' ? 'Chưa có câu phù hợp để xếp từ.' : 'Cần đủ thẻ với mẫu câu có ô trống.')
          : !sentences.completeCount ? 'Chưa có câu tiếng Anh hoàn chỉnh.'
          : kind === 'ORDER' ? 'Chưa có câu có thứ tự từ đủ rõ để chấm.'
          : !sentences.meaningCount ? 'Chưa có nghĩa tiếng Việt của câu trả lời.'
          : !sentences.translatedBlankCount ? 'Chưa có câu có nghĩa tiếng Việt và ô trống phù hợp.'
          : 'Chưa có ít nhất hai phương án phân biệt được.'} {sentenceSource && <a href={base + '/lessons?' + new URLSearchParams({ view: 'curricula',
            book: sentenceSource.curriculum, unit: sentenceSource.unit, tab: 'Sentences',
            ...(sentenceSource.lessons.length === 1 && { lesson: sentenceSource.lessons[0] }),
          })}>Bổ sung mẫu câu</a>}</p>
          : questions.items.length > 0 && <SentenceQuestionPicker questions={questions} disabled={busy} maximum={maxLessonCards} />}
      {sentencePreviewRequest && <button type="button" className="button quiet" onClick={() => setPreviewKey(previewSignature)}>Xem trước</button>}
      {gamePreview?.error && <p role="alert">{gamePreview.error.message}</p>}
      {gamePreview?.data && <SentencePreview preview={gamePreview.data} />}
    </div>}
      {needsPicture && missingPhotos > 0 && <p>Còn {missingPhotos} mục thiếu ảnh. Cô có thể bổ sung ảnh cho các mục này.</p>}
      {isFind ? <PlaygroundPreview items={findItems} sceneSource={lessonId ? { lessonId } : { curriculum: request.selection }}
        defaultEnvironment={lessonId ? 'MAGIC_PLAYGROUND' : 'AUTO'} classification={lessonId
        ? { path: base + '/api/lessons/' + lessonId + '/classification' }
        : { path: curriculumApi + '/classification', body: request.selection }}
        renderRoom={(findObjects, eligible, cardCount) =>
        <QuickRoom busy={busy} roomBlocked={!eligible || unconfirmed} openRoom={openRoom} cardCount={cardCount}
          settings={{ mode, choiceCount: 2 }} findObjects={findObjects} showModePicker={false} />} />
        : <QuickRoom busy={busy} showModePicker={false} openRoom={openRoom} cardCount={isSentence ? questionCount : cards.length} cards={cards}
        raceScope={lessonId ? { lessonId } : { curriculum: request.selection }}
        sentenceKind={isSentence ? kind : undefined} sentenceCardLimit={isSentence && !sentenceSource ? cards.length : null} roomBlocked={unconfirmed || isSentence && !ready} settings={{ ...settings, mode }}
        updateSettings={delta => setSettings(before => ({ ...before, ...delta }))} allowedModes={modes}
        defaultLetters={mode === 'MISSING_LETTERS' && missingPhotos ? { difficulty: 'NORMAL' } : undefined}
        existingRoom={reusable ? current.room.code : undefined}
        existingSolo={reusable && current.room.capacity === 1} existingSeated={reusable && current.seats?.length > 0} />}
    </>}
    {error && (unconfirmed || isRecoverableReadError(error)
      ? <p className="ui-feedback" data-tone="warning" role="alert">{actionErrorMessage(error)}
          {unconfirmed && ' Cô kiểm tra phòng trước khi mở phòng khác.'}
        </p>
      : <ValidationDialog error={error} onDismiss={() => setError(null)} cards={cards} />)}
  </section>
}

function StudyUnit({ QuickRoom, book, unit, game, pickedGame, initialLesson, chooseGame }) {
  const unitCode = unit.fields.unit_code
  const bookCode = book.info.fields.curriculum_code
  const scopeKey = 'little-english-quest.study.' + [bookCode, unitCode, initialLesson, game].join('/')
  const activeGame = game || pickedGame
  const { data: schema = {}, error, refresh: refreshSchema } = useResource(curriculumApi + '/schema')
  const { data: images, error: imagesError, refresh: refreshImages } = useResource(curriculumApi + '/images')
  const assets = new Map((images ?? []).map(image => [image.key, image]))
  const [choice, setChoice] = useState(() => {
    try {
      const saved = sessionStorage.getItem(scopeKey)
      if (saved) return restoreStudyChoice(JSON.parse(saved), book, unitCode, initialLesson)
    } catch { /* Keep the current selection usable if storage is unavailable. */ }
    return { unit: unitCode, lessons: initialLesson ? [initialLesson] : null, items: null }
  })
  const [saveStatus, setSaveStatus] = useState(null)
  const saving = useRef(false)
  useNavigationGuard(Boolean(saveStatus?.pending || saveStatus?.unconfirmed))
  const sources = Object.fromEntries(teachingGames.map(mode => [mode, schema.sources?.[mode] ?? []]))
  const scope = teachingContent(book, choice, sources)
  const customized = choice.lessons != null || choice.items != null
  function cardFor(row) {
    const asset = assets.get(row.fields.image_key)
    return { word: row.fields.word, meaning: row.fields.meaning, readPrompt: row.fields.read_prompt,
      picture: asset ? { kind: 'UPLOAD', value: asset.id } : null }
  }
  function gameContent(mode) {
    const content = studyGameContent(book, choice, sources, mode)
    return { ...content, cards: content.rows.map(cardFor) }
  }
  const sentenceSource = gameContent('SENTENCE_FRAME').request
  const raceSource = gameContent('WORD_RACE')
  const sentenceResult = useSentenceModes(schema.sources && (!activeGame || activeGame === 'SENTENCE_FRAME') &&
    sentenceSource && curriculumApi + '/sentence-preview', sentenceSource)
  const raceAvailability = useRaceOptions(Boolean(schema.sources && !activeGame && raceSource.cards.length <= maxLessonCards),
    raceSource.request && { curriculum: raceSource.request })
  const lesson = lessonRows(book, unitCode).find(row => row.fields.lesson_code === initialLesson)
  const saveCards = ['Vocabulary', 'Phonics'].includes(scope.selection.table) ? selectedRows(book, scope.selection).map(cardFor) : []

  function choose(next) {
    setChoice(next)
    try { sessionStorage.setItem(scopeKey, JSON.stringify(next)) } catch { /* The in-page selection is still available. */ }
  }

  function configureGame(mode) {
    choose(choice)
    chooseGame(mode)
  }

  async function saveLesson() {
    if (saving.current || saveStatus?.pending || saveStatus?.unconfirmed || !saveCards.length || saveCards.length > maxLessonCards) return
    saving.current = true
    setSaveStatus({ pending: true })
    try {
      const saved = await fetchJson(base + '/api/lessons', { name: labelOf(lesson ?? unit), cards: saveCards }, undefined, generationOf(book), { expected: isSavedLesson })
      go(base + '/lessons/' + saved.id, { saved: true })
    } catch (error) {
      setSaveStatus({ error: actionErrorMessage(error), unconfirmed: isUnconfirmedMutation(error) })
    } finally { saving.current = false }
  }

  function gameStatus(mode, content) {
    if (!content.request) return { reason: content.empty ? 'Chưa chọn nội dung.' : 'Loại nội dung đã chọn không phù hợp với trò này.' }
    if (mode === 'SENTENCE_FRAME') {
      const count = (sentenceCount(sentenceResult?.data, 'FILL') ?? 0) + (sentenceCount(sentenceResult?.data, 'ORDER') ?? 0)
      if (!sentenceResult) return { reason: 'Đang kiểm tra câu…' }
      if (sentenceResult.error) return { reason: sentenceResult.error.message }
      return count > 0 ? { note: `${count} câu hợp lệ ở hai chế độ` } : { reason: 'Chưa có câu điền từ hoặc câu xếp từ hợp lệ.' }
    }
    if (content.cards.length > maxLessonCards) return { reason: `Trò này dùng tối đa ${maxLessonCards} mục. Cô có thể giới hạn trong Tùy chỉnh nội dung.` }
    if (mode === 'WORD_RACE') {
      if (!raceAvailability) return { reason: 'Đang kiểm tra thử thách…' }
      if (raceAvailability.error) return { reason: raceAvailability.error.message }
      const count = raceCount(undefined, raceAvailability)
      return count > 0 ? { note: `${count} thử thách hợp lệ ở chế độ tổng hợp` } : { reason: 'Chưa có thử thách Word Race hợp lệ.' }
    }
    if (!images && !imagesError) return { reason: 'Đang tải nội dung…' }
    if (mode === playgroundGame) {
      return new Set(content.cards.map(card => card.picture?.value).filter(Boolean)).size >= 2
        ? {} : { reason: 'Cần ít nhất hai ảnh từ vựng khác nhau.' }
    }
    const choices = vocabularyModes[mode].fixedChoiceCount ?? lessonDefaults.choiceCount
    const { missing } = gameReadiness(mode, choices, draftChecklist(content.cards), undefined, true)
    return missing.length ? { reason: missing.join(' · ') } : {}
  }

  if (error) return <CatalogStatus error={error} onRetry={refreshSchema} />
  if (!schema.sources) return <p role="status">Đang tải trò chơi…</p>
  const active = activeGame && gameContent(activeGame)
  return <>
    <section className="panel study-selection" aria-label="Nội dung buổi học">
      <details className="study-scope">
        <summary aria-label="Tùy chỉnh nội dung">
          <span className="study-unit-label">
            <span className="step-icon mint"><Icon name="book" size={22} /></span>
            <span><strong>{labelOf(unit)}</strong>
              <small>{!customized ? 'Toàn bộ nội dung Unit' : [
                choice.lessons == null ? 'Toàn bộ bài học' : `${choice.lessons.length} bài học đã chọn`,
                choice.items != null && `${selectedRows(book, scope.selection).length} mục ${groupNames[choice.table]?.toLocaleLowerCase()} đã chọn`,
              ].filter(Boolean).join(' · ')}</small>
              <small>{selectedRows(book, active?.selection ?? scope.selection).length} mục nội dung · {activeGame ? vocabularyModes[activeGame].title : 'Chọn trò bên dưới'}</small>
            </span>
          </span>
          <span className="study-scope-toggle">Tùy chỉnh nội dung <Icon name="down" size={17} /></span>
        </summary>
        <div className="study-scope-content"><ContentSelection book={book} {...scope} assets={assets} onChange={choose} disabled={Boolean(saveStatus?.pending || saveStatus?.unconfirmed)} /></div>
      </details>
      {active && images && saveCards.length > 0 && <button type="button" className="button secondary study-save-lesson"
        disabled={saveStatus?.pending || saveStatus?.unconfirmed || saveCards.length > maxLessonCards} onClick={saveLesson}>Lưu thành bài học</button>}
      {active && saveStatus?.error && <p role="alert">{saveStatus.error}</p>}
    </section>
    {!active && <h2 className="study-section-title">Chọn trò chơi phù hợp với nội dung</h2>}
    {imagesError && <CatalogStatus error={imagesError} onRetry={refreshImages} />}
    {!active ? <ul className="workspace-game-grid" aria-label="Trò chơi của Unit">
      {teachingGames.map(mode => {
        const { reason, note } = gameStatus(mode, gameContent(mode))
        return <li key={mode}><GameCard mode={mode} reason={reason} note={note} selected={pickedGame === mode}
          onSelect={() => configureGame(mode)} /></li>
      })}
    </ul> : active.request ? <StudyConfiguration key={activeGame} QuickRoom={QuickRoom} cards={active.cards} game={activeGame}
      configuring unitFlow sources={sources} unitSentenceResult={sentenceResult}
      findItems={active.selection.table === 'Vocabulary' ? active.rows.map(row => ({
        vocabularyId: codeOf('Vocabulary', row), word: row.fields.word, imageKey: row.fields.image_key,
        imageId: assets.get(row.fields.image_key)?.id,
      })) : []}
      sentenceSource={activeGame === 'SENTENCE_FRAME' ? sentenceSource : null}
      fixedTable={active.selection.table} request={{ selection: active.request }} />
      : <p role="status">{gameStatus(activeGame, active).reason}</p>}
  </>
}

export default function TeachingWorkflow({ QuickRoom }) {
  const url = useRouteUrl()
  const params = new URLSearchParams(url.split('?')[1])
  const requestedGame = params.get('game')
  const preview = requestedGame === playgroundGame
  const game = teachingGames.includes(requestedGame) ? requestedGame : ''
  const pickedGame = teachingGames.includes(params.get('pick')) ? params.get('pick') : ''
  const source = params.get('source')
  const bookCode = params.get('book')
  const unitCode = params.get('unit')
  const lessonId = params.get('saved')
  const initialLesson = params.get('lesson')
  const query = params.get('q') ?? ''
  const level = params.get('level') ?? ''
  const configuring = Boolean(lessonId) || params.get('configure') === '1'
  const curriculum = source === 'curriculum'
  const manual = source === 'lessons'
  const { data: books, error: catalogError, refresh: refreshCatalog, refreshing: refreshingCatalog } = useResource(curriculum && !bookCode && curriculumApi)
  const { data: book, error: bookError, refresh: refreshBook, refreshing: refreshingBook } = useResource(curriculum && bookCode && curriculumApi + '/' + encodeURIComponent(bookCode))
  const { data: lessons, error: lessonsError, refresh: refreshLessons, refreshing: refreshingLessons } = useResource(manual && !lessonId && base + '/api/lessons')
  const { data: lesson, error: lessonError, refresh: refreshLesson, refreshing: refreshingLesson } = useResource(manual && lessonId && base + '/api/lessons/' + encodeURIComponent(lessonId))
  const unit = rowsOf(book, 'Units').find(row => row.fields.unit_code === unitCode)
  useEffect(() => {
    if (books || book || lessons || lesson) restoreScroll(url)
  }, [url, books, book, lessons, lesson])
  const error = catalogError || bookError || lessonsError || lessonError
  const heading = preview && (!source || unit || lesson) ? 'Chuẩn bị Tìm đồ vật' : !curriculum && !manual ? 'Bắt đầu buổi học'
    : unit ? game || pickedGame ? 'Cấu hình trò chơi' : 'Chọn trò chơi'
      : lesson ? 'Chuẩn bị buổi học' : book ? 'Chọn chủ đề' : curriculum ? 'Chọn giáo trình' : 'Chọn bài học'
  useWorkspaceTitle(heading)
  const levels = [...new Set(books?.map(item => item.level).filter(Boolean))].sort((left, right) => left.localeCompare(right, 'vi'))
  function here(changes) {
    return studyPath({ game, source, book: bookCode, unit: unitCode, saved: lessonId, lesson: initialLesson, pick: pickedGame,
      configure: configuring ? '1' : null, q: query, level, unitQuery: params.get('unitQuery'), unitSort: params.get('unitSort'), ...changes })
  }
  const updateQuery = q => go(here({ q }), { replace: true })

  return <section className="curriculum-library catalog-page teaching-workflow">
    <header className="page-heading curriculum-heading"><div>
      <nav className="workspace-crumbs" aria-label="Đường dẫn buổi học">
        <a href={base + '/'}>Trang chủ</a>
        {game && <a href={gamesPath} data-restore-scroll>Trò chơi</a>}
        {(curriculum || manual) && <a href={studyPath({ game })}>Bắt đầu buổi học</a>}
        {bookCode && <a href={here({ book: null, unit: null, lesson: null, configure: null, pick: null, unitQuery: null, unitSort: null })}>Giáo trình</a>}
        {unit && <a href={here({ unit: null, lesson: null, configure: null, pick: null })} data-restore-scroll>{labelOf(book.info)}</a>}
        {unit && (!game && pickedGame ? <a href={here({ pick: null })}>{labelOf(unit)}</a> : <span>{labelOf(unit)}</span>)}
        {lessonId && <a href={here({ saved: null, configure: null })} data-restore-scroll>Bài học của tôi</a>}
        <span aria-current="page">{heading}</span>
      </nav>
      <h1>{heading}</h1>
      {(game || unit && pickedGame) && !preview && <p className="catalog-current-game">
        <Icon name="check" size={17} />{vocabularyModes[game || pickedGame].title}
      </p>}
      {book && !unit && <p>{labelOf(book.info)}</p>}
    </div>
    {unit && <a className="button quiet" href={base + '/lessons?' + new URLSearchParams({ view: 'curricula', book: bookCode, unit: unitCode,
      ...(initialLesson && { lesson: initialLesson }) })}>Xem nội dung {labelOf(unit)}</a>}
    </header>
    <StudyProgress stage={studyStage({ source, bookCode, unitCode, lessonId, game, pickedGame })} />
    {!curriculum && !manual && <div className="study-sources">
      <a className="panel workspace-game-card" href={studyPath({ game, source: 'curriculum' })} aria-label="Học theo giáo trình">
        <span className="step-icon mint"><Icon name="book" size={24} /></span><strong>Học theo giáo trình</strong>
        <p>Chọn chủ đề và nội dung muốn dạy.</p>
      </a>
      <a className="panel workspace-game-card" href={studyPath({ game, source: 'lessons' })} aria-label="Dùng bài học của tôi">
        <span className="step-icon honey"><Icon name="edit" size={24} /></span><strong>Bài học của tôi</strong>
        <p>Dùng bài cô đã soạn.</p>
      </a>
    </div>}
    {error && <CatalogStatus error={error} onRetry={refreshCatalog || refreshBook || refreshLessons || refreshLesson} />}
    {((refreshingCatalog && books) || (refreshingBook && book) || (refreshingLessons && lessons) || (refreshingLesson && lesson)) && <CatalogStatus loading>Đang cập nhật nội dung…</CatalogStatus>}
    {curriculum && !bookCode && books && <Picker items={books.filter(item => !level || item.level === level)}
      searchLabel="Tìm giáo trình, chủ đề" query={query} onQuery={updateQuery}
      filters={levels.length > 0 && <label>Cấp độ
        <select value={level} onChange={event => go(here({ level: event.target.value }), { replace: true })}>
          <option value="">Mọi cấp độ</option>{levels.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>}
        emptyText={level ? 'Không có giáo trình ở cấp độ này.' : 'Chưa có giáo trình.'}
        cover={item => <CatalogCover
          src={item.coverId ? base + '/api/lessons/images/' + item.coverId : undefined} />}
        label={item => item.title} detail={item => [item.edition, item.level, item.unitCount + ' chủ đề'].filter(Boolean).join(' · ')}
        href={item => here({ book: item.code, unitQuery: null, unitSort: null })} />
    }
    {book && !unit && <UnitCollection key={bookCode} book={book} query={params.get('unitQuery') ?? ''}
      onQuery={unitQuery => go(here({ unitQuery }), { replace: true })}
      sort={params.get('unitSort') ?? 'number-asc'} onSort={unitSort => go(here({ unitSort: unitSort === 'number-asc' ? null : unitSort }), { replace: true })} href={item => here({ unit: item.fields.unit_code, pick: null })} />}
    {unit && <StudyUnit key={[bookCode, unitCode, game, initialLesson].join('/')} {...{ QuickRoom, book, unit, game, pickedGame }}
      chooseGame={mode => go(here({ pick: mode }))}
      initialLesson={lessonRows(book, unitCode).some(row => row.fields.lesson_code === initialLesson) ? initialLesson : null} />}
    {manual && !lessonId && lessons && <Picker items={lessons.filter(item => item.name && item.cardCount)}
      searchLabel="Tìm bài học của tôi" query={query} onQuery={updateQuery} emptyText="Chưa có bài học sẵn sàng để chơi."
      cover={item => <LessonCover lessonId={item.id} />}
      label={item => item.name} detail={item => item.cardCount + ' thẻ'} href={item => here({ saved: item.id, configure: '1' })} />}
    {lesson && <><div className="panel study-lesson-summary"><div><small>Bài học đã chọn</small><strong>{lesson.draft.name}</strong></div></div>
      <StudyConfiguration key={lesson.id + game} {...{ QuickRoom, game }} lessonId={lesson.id}
        configuring={preview || configuring} cards={lesson.draft.cards} request={{}}
        findItems={lesson.draft.cards.map(card => ({
          vocabularyId: lesson.id + ':' + wordKey(card.word ?? ''), word: card.word,
          imageId: card.picture?.kind === 'UPLOAD' ? card.picture.value : null,
        }))} />
    </>}
    {!error && ((curriculum && (bookCode ? !book : !books)) || (manual && (lessonId ? !lesson : !lessons))) &&
      <CatalogStatus loading variant="catalog">Đang tải nội dung…</CatalogStatus>}
  </section>
}
