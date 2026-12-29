import { base } from './base.js'
import { useDraftMicroFeedback } from './draft-micro-feedback.js'
import React, { Suspense, useEffect, useId, useReducer, useRef, useState } from 'react'
import './teaching-workflow.css'
import './draft-undo.css'
import './lesson-editor.css'
import { startCardDrag } from './card-drag.js'
import { createDraftHistory, draftHistoryReducer } from './draft-undo.js'
import { LoadingState, PendingLabel } from './loading-state.jsx'
import { ErrorBoundary, lazyFeature } from './error-boundary.jsx'
import { animalArt, animalNames, Icon } from './art.jsx'
import { CatalogSearch, CatalogStatus, LessonCover } from './catalog-ui.jsx'
import { ExcelImport } from './excel-import.jsx'
import { Picture, RoundGame, vocabularyModes } from './play.jsx'
import { LetterOptions, MissingLettersPreview } from './missing-letters.jsx'
import { actionErrorMessage, fetchJson, generationOf, isCancelledRequest, isRecoverableReadError, isRoomSnapshot,
  isSavedLesson, isUnconfirmedMutation, maxDisplayName, messageFor } from './room.js'
import { lessonGames, roomOpeningOptions } from './website.jsx'
import { RevealOptions } from './reveal-options.jsx'
import { teachingDefaults } from './website-preferences.js'
import { WebsiteSettingsPage } from './website-settings.jsx'
import { ValidationDialog } from './validation-dialog.jsx'
import { TeacherActionMenu } from './teacher-controls.jsx'
import { confirmNavigation, go, lessonLibraryPath, restoreScroll, useNavigationGuard, useRouteUrl } from './navigation.js'
import { queryPath, workspaceRoute } from './navigation-routes.js'
import { WorkspaceCrumbs, useWorkspaceTitle } from './workspace-navigation.jsx'
import { curriculumApi, gamesPath, studyPath } from './curriculum-data.js'
import { PupilPicker } from './pupil-picker.jsx'
import { ImagePicker } from './image-picker.jsx'
import { CardImage } from './card-image.jsx'
import { enhanceImage } from './image-enhance.js'
import { needsEnhancing } from './image-enhance-plan.js'
import { ImageQualityHint, useImageQualityPreview } from './image-quality.jsx'
import { MysteryOptions, MysteryPreview, mysteryOptionsInvalid, mysterySettings } from './mystery-picture.jsx'
import { LuckyWheelOptions, LuckyWheelRound, wheelBlocked, wheelSettings } from './lucky-wheel.jsx'
import { SentenceModeField, SentencePreview, sentenceCount, useSentenceModes } from './sentence-round.jsx'
import { mixedRace, RaceOptionFields, raceCount, raceTypes, useRaceOptions } from './word-race/race-options.jsx'
import { RaceQuestion } from './word-race/race-question.jsx'
import { draftChecklist, gameReadiness, lessonGameGroups, lessonGamePreference,
  maxLessonCards, minimumCards, quickWords, rememberLessonGame, roomSeating } from './lesson.js'

const CurriculumLibrary = lazyFeature(() => import('./curriculum.jsx'))
const TeachingWorkflow = lazyFeature(() => import('./teaching.jsx'))
const GameLibrary = lazyFeature(() => import('./teaching.jsx').then(module => ({ default: module.GameLibrary })))

const endpoint = base + '/api/lessons'
const imageRoot = endpoint + '/images/'
const emptyDraft = { name: '', note: '', cards: [] }
const emptyCard = { word: '', meaning: '', picture: null, readPrompt: '' }
const emojis = ['☀️', '🌧️', '☂️', '☁️', '🌈', '🌙', '⭐', '🟥', '🟦', '🟨', '🟩', '🟪', '🍎', '🍌', '🍊', '🍇', '🥕', '🚗', '🚲', '📚', '👟', '🐱', '🐶']
const pictures = [
  ...emojis.map(value => ({ label: value, picture: { kind: 'EMOJI', value } })),
  ...Object.entries(animalArt).map(([animal, value]) => ({ label: animalNames[animal], picture: { kind: 'ANIMAL', value } })),
]

const teacherNameKey = 'little-english-quest.teacherName'
const preferredTeacherName = () => sessionStorage.getItem(teacherNameKey) || teachingDefaults().teacherName

function TeacherNameField({ value, setValue, disabled }) {
  return <label className="teacher-name-field">Tên giáo viên
    <input type="text" required maxLength={maxDisplayName} placeholder="Ví dụ Chloe" autoComplete="nickname"
      disabled={disabled} value={value} onChange={event => setValue(event.target.value)} />
  </label>
}

// Lớp 1–1 phải có bé, hoặc cô tự chọn "Bé học thử". Lớp nhiều bé thì không chọn bé.
function useRoomPupils(mode, oneToOne) {
  const [format, setFormat] = useState(null)
  const [pupilIds, setPupilIds] = useState([])
  const [trial, setTrial] = useState(false)
  const [asked, setAsked] = useState(false)
  const field = useRef(null)
  const seating = roomSeating(mode, pupilIds, format ?? oneToOne)
  const missing = seating.oneToOne && !seating.chosen.length && !trial
  function ask() {
    setAsked(true)
    field.current?.scrollIntoView({ block: 'center' })
    field.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  // Cô đã chọn bé thì giữ nguyên lớp 1–1, dù phòng cũ vừa tải xong là lớp nhiều bé.
  function choose(ids, on) { setFormat(true); setPupilIds(ids); setTrial(on) }
  return { seating, missing, ask, setFormat, picker: { value: seating.chosen, capacity: 1, group: !seating.oneToOne, trial, asked: asked && missing, fieldRef: field,
    onChange: ids => choose(ids, trial && !ids.length), onTrial: on => choose(on ? [] : seating.chosen, on) } }
}

function RoomPupils({ pupils: { seating, setFormat, picker }, mode, disabled }) {
  const name = useId(), race = mode === 'WORD_RACE'
  return <div className="room-pupils">
    <fieldset className="room-format" disabled={disabled}>
      <legend>Lớp học hôm nay</legend>
      {[[true, 'Lớp 1–1', 'Một cô, một bé'], [false, 'Lớp nhiều bé', race ? 'Word Race chỉ dành cho lớp 1–1' : 'Tối đa 6 bé']].map(([solo, title, detail]) => <label key={title}>
        <input type="radio" name={name} checked={seating.oneToOne === solo} disabled={race && !solo} onChange={() => setFormat(solo)} />
        <span><strong>{title}</strong><small>{detail}</small></span></label>)}
    </fieldset>
    <PupilPicker {...picker} disabled={disabled} />
  </div>
}

export function RoomOptionFields({ options, setOption, disabled, mode, maxLetters, cards, raceAvailability, children }) {
  const teacherReveals = mode === 'SAY_IT' || mode === 'LUCKY_WHEEL'
    || mode === 'GUESS_PICTURE' && mysterySettings(options.mystery).answerMode === 'SPOKEN'
  const reveal = mode !== 'FIND_OBJECTS' && !teacherReveals && <RevealOptions autoReveal={options.autoReveal} disabled={disabled}
    setAutoReveal={value => setOption('autoReveal', value)} />
  const intro = mode !== 'GUESS_PICTURE' && mode !== 'FIND_OBJECTS' && mode !== 'LUCKY_WHEEL' && <fieldset className="room-play-options" disabled={disabled}>
    <legend>Trước khi chơi</legend>
    <label><input type="checkbox" checked={options.introduceWords} onChange={event => setOption('introduceWords', event.target.checked)} /> Giới thiệu từ trước khi chơi</label>
  </fieldset>
  return <>
    {mode === 'WORD_RACE'  && <RaceOptionFields options={options} setOption={setOption} disabled={disabled} availability={raceAvailability} />}
    {mode === 'MISSING_LETTERS' && maxLetters != null && <LetterOptions value={options.letters}
      onChange={value => setOption('letters', value)} disabled={disabled} max={maxLetters} />}
    {mode === 'GUESS_PICTURE' && <MysteryOptions value={options.mystery} disabled={disabled} cards={cards}
      onChange={value => setOption('mystery', value)} />}
    {mode === 'LUCKY_WHEEL' && <LuckyWheelOptions value={options.wheel} disabled={disabled} cards={cards}
      onChange={value => setOption('wheel', value)} />}
    {children}
    {(reveal || intro) && <details className="study-advanced-options">
      <summary>Tuỳ chọn nâng cao <span>{[reveal && (options.autoReveal ? 'Tự động công bố đáp án' : 'Cô công bố đáp án'),
        intro && (options.introduceWords ? 'Có giới thiệu từ' : 'Không giới thiệu từ')].filter(Boolean).join(' · ')}</span></summary>
      <div className="study-advanced-fields">{reveal}{intro}</div>
    </details>}
  </>
}

function TeacherNameDialog({ dialogRef, needsCode, onCreate, options, setOption, mode, cards }) {
  const raceAvailability = useRaceOptions(mode === 'WORD_RACE', { draft: { name: 'Word Race', cards } })
  const needsWords = mode === 'GUESS_PICTURE' && mysteryOptionsInvalid(options.mystery, cards)
    || mode === 'LUCKY_WHEEL' && wheelBlocked(cards, options.wheel)
    || mode === 'WORD_RACE' && !raceCount(options.raceSettings, raceAvailability)
  const [teacherName, setTeacherName] = useState(preferredTeacherName)
  const [accessCode, setAccessCode] = useState('')
  const pupils = useRoomPupils(mode, options.oneToOne), { seating } = pupils
  const isWheel = mode === 'LUCKY_WHEEL'
  const teacherFields = <>
    <TeacherNameField value={teacherName} setValue={setTeacherName} />
    {needsCode && <label className="teacher-name-field">Mã giáo viên
      <input type="password" required autoComplete="off" value={accessCode}
        onChange={event => setAccessCode(event.target.value)} />
    </label>}
  </>
  return <dialog ref={dialogRef} className={'close-room-dialog host-name-dialog' + (isWheel ? ' wheel-preparation' : '')} aria-labelledby="host-name-title">
    <form onSubmit={event => {
      event.preventDefault()
      const name = teacherName.trim()
      if (!name || needsWords) return
      if (pupils.missing) return pupils.ask()
      sessionStorage.setItem(teacherNameKey, name)
      dialogRef.current.close()
      onCreate(name, seating)
      setAccessCode('')
    }}>
      <h2 id="host-name-title">Đặt tên giáo viên</h2>
      {!isWheel && teacherFields}
      <RoomPupils pupils={pupils} mode={mode} />
      <RoomOptionFields options={options} setOption={setOption} mode={mode} cards={cards} raceAvailability={raceAvailability}>
        {isWheel && teacherFields}
      </RoomOptionFields>
      <div className="create-actions">
        <button type="button" className="button secondary" onClick={() => dialogRef.current.close()}>Hủy</button>
        <button className="button primary" disabled={!teacherName.trim() || needsWords}>Tạo phòng <Icon name="arrow" /></button>
      </div>
    </form>
  </dialog>
}

export function TeacherLibrary({ lessonId, websitePage = false }) {
  const url = useRouteUrl()
  const params = new URLSearchParams(url.split('?')[1])
  const view = params.get('view')
  const [settings, setSettings] = useState(null)
  const [accessCode, setAccessCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [openingAttempt, setOpeningAttempt] = useState(0)

  useEffect(() => {
    if (view !== 'curricula' || (!params.has('start') && !params.has('games'))) return
    if (params.has('games') && !params.get('game') && !params.get('book')) {
      go(gamesPath, { replace: true })
      return
    }
    go(studyPath({ game: params.get('game'), book: params.get('book'), unit: params.get('unit'), lesson: params.get('lesson'),
      source: params.has('book') ? 'curriculum' : null, q: params.get('q'), level: params.get('level') }), { replace: true })
  }, [url])

  useEffect(() => {
    if (view === 'games') return
    const controller = new AbortController()
    async function openLibrary() {
      try {
        let current = await fetchJson(base + '/api/teacher-settings', undefined, controller.signal)
        if (!current.teacher && !current.child && current.supportsLibrary && !current.requiresAccessCode) {
          await fetchJson(base + '/api/teacher-session', {}, controller.signal)
          current = { ...current, teacher: true }
        }
        if (!controller.signal.aborted) setSettings(current)
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message)
      }
    }
    openLibrary()
    return () => controller.abort()
  }, [openingAttempt, view === 'games'])

  async function unlock(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await fetchJson(base + '/api/teacher-session', { accessCode })
      setSettings(current => ({ ...current, teacher: true }))
      setAccessCode('')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  const showUnlock = settings?.supportsLibrary && settings.requiresAccessCode && settings.canUnlock !== false && !settings.child
  return <main className={'shell room-content vocabulary-editor workspace-shell' + (!lessonId && !websitePage ? ' workspace-wide catalog-shell' : '') +
    (websitePage ? ' workspace-wide' : '') +
    (websitePage ? ' settings-workspace' : '')}>
    {view === 'games' || settings?.teacher ? <>
      <Suspense fallback={<CatalogStatus loading>Đang tải nội dung…</CatalogStatus>}>
        {websitePage ? <WebsiteSettingsPage /> : lessonId ? <OpenLesson key={lessonId} id={lessonId} />
          : view === 'curricula' ? <CurriculumLibrary />
            : view === 'study' ? <TeachingWorkflow QuickRoom={QuickRoom} />
              : view === 'games' ? <GameLibrary /> : <LibraryList menuRoute={url} />}
      </Suspense>
    </>
      : !settings && !error ? <LoadingState variant="page">{websitePage ? 'Đang mở cài đặt…' : 'Đang mở thư viện…'}</LoadingState> : <>
      <div className="page-heading"><h1>{workspaceRoute(url)?.label ?? 'Thư viện bài học'}</h1><a className="button secondary" href={base + '/'}><Icon name="home" /> Về trang chủ</a></div>
      {settings && error && !(websitePage && showUnlock) && <p className="error" role="alert">{error}</p>}
      {!settings && error && <CatalogStatus page error={error} onRetry={() => {
        setError('')
        setOpeningAttempt(attempt => attempt + 1)
      }} />}
      {settings && !settings.supportsLibrary && <p className="error" role="alert">{messageFor('VOCABULARY_UNAVAILABLE')}</p>}
      {settings?.child && <p className="error" role="alert">
        Trình duyệt này đang dùng phiên học sinh. Cô mở trang chủ bằng cửa sổ ẩn danh hoặc hồ sơ trình duyệt khác để bắt đầu buổi học.
      </p>}
      {settings?.canUnlock === false && !settings.child && <p className="error" role="alert">{messageFor('TEACHER_ACCESS_UNCONFIGURED')}</p>}
      {showUnlock && <form className="panel library-unlock" onSubmit={unlock}>
        <label className="access-code">Mã giáo viên
          <input type="password" required autoComplete="off" value={accessCode}
            aria-describedby={websitePage && error ? 'settings-access-error' : undefined}
            onChange={event => setAccessCode(event.target.value)} />
        </label>
        {websitePage && error && <p id="settings-access-error" className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>Xác nhận mã <Icon name="arrow" /></button>
      </form>}
    </>}
  </main>
}

function LibraryList({ menuRoute }) {
  const [lessons, setLessons] = useState(null)
  const generation = useRef()
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [readError, setReadError] = useState(null)
  const [readAttempt, setReadAttempt] = useState(0)
  const [readPending, setReadPending] = useState(true)
  const [uncertain, setUncertain] = useState('')
  useNavigationGuard(working || Boolean(uncertain))
  const [roomFor, setRoomFor] = useState(null)
  const [importedDraft, setImportedDraft] = useState(null)
  useWorkspaceTitle(importedDraft ? null : 'Thư viện bài học')
  const query = new URLSearchParams(menuRoute.split('?')[1]).get('q') ?? ''
  const setQuery = q => go(queryPath(menuRoute, { q }), { replace: true })
  useEffect(() => { setRoomFor(null); setImportedDraft(null) }, [menuRoute])
  useEffect(() => {
    const controller = new AbortController()
    fetchJson(endpoint, undefined, controller.signal, undefined, { expected: Array.isArray }).then(items => {
      if (controller.signal.aborted) return
      generation.current = generationOf(items)
      setLessons(items)
    }).catch(failure => {
      if (!controller.signal.aborted) setReadError(failure)
    }).finally(() => {
      if (!controller.signal.aborted) setReadPending(false)
    })
    return () => controller.abort()
  }, [readAttempt])
  useEffect(() => { if (lessons) restoreScroll(menuRoute) }, [Boolean(lessons), menuRoute])

  async function change(operation, lesson) {
    if (working || uncertain) return
    if (operation === 'delete' && !window.confirm('Xóa bài “' + (lesson.name || 'Bài chưa đặt tên') + '”?')) return
    setWorking(true)
    setError('')
    try {
      if (operation === 'delete') {
        await fetchJson(endpoint + '/' + lesson.id + '/delete', { revision: lesson.revision }, undefined, generation.current,
          { expected: result => result?.deleted === true })
        setLessons(current => current.filter(item => item.id !== lesson.id))
        setRoomFor(current => current === lesson.id ? null : current)
      } else {
        const created = operation === 'create'
          ? await fetchJson(endpoint, emptyDraft, undefined, generation.current, { expected: isSavedLesson })
          : await fetchJson(endpoint + '/' + lesson.id + '/duplicate', {}, undefined, generation.current, { expected: isSavedLesson })
        if (operation === 'duplicate') rememberLessonGame(created.id, lessonGamePreference(lesson.id))
        go(base + '/lessons/' + created.id, { saved: true })
      }
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUncertain(operation)
      setError(operation === 'delete' && failure.code === 'LESSON_CHANGED'
        ? 'Bài học này đã được cập nhật. Cô vui lòng tải lại danh sách trước khi xóa.' : actionErrorMessage(failure))
    } finally {
      setWorking(false)
    }
  }

  async function createRoom(lesson, settings) {
    if (working || uncertain) return
    setWorking(true)
    setError('')
    try {
      const view = await fetchJson(endpoint + '/' + lesson.id + '/rooms', settings, undefined, generation.current, { expected: isRoomSnapshot })
      go(base + '/teacher/' + view.room.code, { saved: true })
    } catch (failure) {
      if (failure.issues?.length) {
        const query = new URLSearchParams({ mode: settings.mode, choices: String(settings.choiceCount), check: '1',
          intro: settings.introduceWords ? '1' : '0', oneToOne: settings.oneToOne ? '1' : '0' })
        if (settings.letters) {
          query.set('difficulty', settings.letters.difficulty ?? 'EASY')
          query.set('rounds', settings.letters.questionCount ?? '')
          query.set('showPicture', settings.letters.showPicture === false ? '0' : '1')
        }
        go(base + '/lessons/' + lesson.id + '?' + query, { saved: true })
        return
      }
      if (isUnconfirmedMutation(failure)) setUncertain('room')
      setError(actionErrorMessage(failure))
    } finally {
      setWorking(false)
    }
  }

  if (importedDraft) return <ErrorBoundary editable><LessonEditor lesson={importedDraft} generation={generation.current}
    onReturn={() => { if (confirmNavigation()) setImportedDraft(null) }} /></ErrorBoundary>

  const matching = lessons?.filter(lesson => [lesson.name, lesson.note].filter(Boolean).join(' ')
    .toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  return <section className="curriculum-library catalog-page">
    <header className="page-heading curriculum-heading">
      <div><WorkspaceCrumbs current="Thư viện bài học" /><h1>Thư viện bài học</h1></div>
      <div className="create-actions">
        <ExcelImport cards={emptyDraft.cards} disabled={working} onImport={(cards, name) => {
          setImportedDraft({ draft: { ...emptyDraft, name, cards } })
          window.scrollTo(0, 0)
        }} />
        <button type="button" className={'button ' + (roomFor ? 'secondary' : 'primary')} disabled={working || Boolean(uncertain) || !lessons}
          onClick={() => change('create')}>
          <Icon name="plus" /> Bài học mới
        </button>
      </div>
    </header>
    {Boolean(lessons?.length) && <div className="catalog-toolbar">
      <CatalogSearch label="Tìm bài học của tôi" value={query} onChange={setQuery} />
    </div>}
    {error && <p className="error" role="alert">{error} {uncertain === 'room'
      ? ' Cô kiểm tra phòng hiện tại trước khi mở phòng khác.' : <button type="button" className="button quiet" onClick={() => {
        setError('')
        setReadError(null)
        setReadPending(true)
        setReadAttempt(attempt => attempt + 1)
      }}>Tải lại danh sách</button>}</p>}
    {uncertain && uncertain !== 'room' && !error && !readError && !readPending && <p className="ui-feedback" data-tone="warning">
      Cô đối chiếu danh sách với thao tác vừa thực hiện.
      <button type="button" className="button quiet" onClick={() => setUncertain('')}>Đã kiểm tra danh sách</button>
    </p>}
    {readError && <CatalogStatus page={!lessons} error={readError} onRetry={() => { setReadError(null); setReadPending(true); setReadAttempt(value => value + 1) }} />}
    {readPending && <CatalogStatus loading variant={lessons ? "inline" : "catalog"}>Đang tải bài học…</CatalogStatus>}
    {matching?.length === 0 && <CatalogStatus>{lessons.length ? 'Không tìm thấy bài học phù hợp.' : 'Bắt đầu bằng một bài học mới.'}</CatalogStatus>}
    {Boolean(matching?.length) && <ul className="catalog-grid">{matching.map(lesson => <LibraryLesson key={lesson.id} lesson={lesson} busy={working || Boolean(uncertain)} menuRoute={menuRoute}
      open={roomFor === lesson.id} onToggle={() => setRoomFor(roomFor === lesson.id ? null : lesson.id)}
      onChange={operation => change(operation, lesson)} openRoom={settings => createRoom(lesson, settings)} />)}</ul>}
  </section>
}

function LibraryLesson({ lesson, busy, open, onToggle, onChange, openRoom, menuRoute }) {
  function opening() {
    const requested = new URLSearchParams(location.search).get('game')
    const next = lessonGamePreference(lesson.id)
    return lessonGames.includes(requested) ? { ...next, mode: requested } : next
  }
  const [settings, setSettings] = useState(opening)
  const [pictureStatus, setPictureStatus] = useState(null)
  const checkPictures = open && ['GUESS_PICTURE', 'LUCKY_WHEEL'].includes(settings.mode)
  useEffect(() => {
    if (!checkPictures) return
    const controller = new AbortController()
    setPictureStatus(null)
    fetchJson(endpoint + '/' + lesson.id, undefined, controller.signal).then(({ draft }) => {
      const { count, pictures } = draftChecklist(draft.cards)
      if (!controller.signal.aborted) setPictureStatus({ eligible: count - pictures.length, missing: pictures.length, cards: draft.cards })
    }).catch(error => {
      if (!controller.signal.aborted) setPictureStatus({ error: error.message })
    })
    return () => controller.abort()
  }, [checkPictures, lesson.id])
  const href = base + '/lessons/' + lesson.id
  const name = lesson.name || 'Bài chưa đặt tên'
  function updateSettings(fields) {
    const next = { ...settings, ...fields }
    setSettings(next)
    const saved = lessonGamePreference(lesson.id)
    rememberLessonGame(lesson.id, {
      mode: fields.mode ?? saved.mode,
      choiceCount: fields.choiceCount ?? saved.choiceCount,
    })
  }
  const row = useRef(null)
  const empty = lesson.cardCount === 0
  useEffect(() => {
    if (open) row.current.querySelector('.quick-room')?.scrollIntoView({ block: 'nearest' })
  }, [open])
  return <li ref={row} className="panel catalog-card catalog-managed-lesson" data-expanded={open || undefined}>
    <LessonCover lessonId={lesson.id} />
    <div className="lesson-list-copy">
      <a href={href} aria-label={'Mở bài ' + (lesson.name || 'chưa đặt tên')}><h2>{name}</h2></a>
      <p>{lesson.cardCount} thẻ{lesson.note ? ' · ' + lesson.note : ''}</p>
      <span className="lesson-mode-label"><Icon name={vocabularyModes[settings.mode].icon} size={16} /> {vocabularyModes[settings.mode].title}</span>
    </div>
    <div className="lesson-list-actions">
      {empty ? <a className="button secondary lesson-room-launch" href={href}>Soạn tiếp <Icon name="arrow" size={17} /></a>
        : <button type="button" className="button secondary lesson-room-launch" disabled={busy} aria-expanded={open}
          onClick={() => { if (!open) setSettings(opening()); onToggle() }}>Tạo phòng <Icon name="arrow" size={17} /></button>}
      <TeacherActionMenu key={menuRoute} label={'Thao tác bài ' + name} buttonClass="button quiet icon-only lesson-menu-trigger"
        popupClass="lesson-action-popup" triggerContent={<Icon name="more" />}>
        <a className="button quiet" href={href}>Mở bài</a>
        {lesson.cardCount >= 2 && <a className="button quiet"
          href={studyPath({ game: 'FIND_OBJECTS', source: 'lessons', saved: lesson.id, configure: '1' })}>Chơi Tìm đồ vật</a>}
        <button type="button" className="button quiet" disabled={busy} onClick={() => onChange('duplicate')}>Nhân bản</button>
        <button type="button" className="button quiet danger-action" disabled={busy} onClick={() => onChange('delete')}>Xóa</button>
      </TeacherActionMenu>
    </div>
    {open && <QuickRoom busy={busy} cardCount={lesson.cardCount} sentenceLessonId={lesson.id} settings={settings} updateSettings={updateSettings}
      {...(checkPictures && { pictureStatus })} openRoom={openRoom} />}
  </li>
}

function QuickRoom({ busy, openRoom, cardCount, settings, updateSettings, allowedModes, defaultLetters, existingRoom, existingSolo, existingSeated, pictureStatus, cards, findObjects, showModePicker = true, roomBlocked = false, sentenceKind: configuredSentenceKind, sentenceLessonId, sentenceCardLimit, raceScope }) {
  const { mode, choiceCount } = settings
  const isWheel = mode === 'LUCKY_WHEEL'
  const fixedCount = vocabularyModes[mode].fixedChoiceCount
  const isSentence = mode === 'SENTENCE_FRAME'
  const [pickedSentence, setPickedSentence] = useState(null)
  const sentenceResult = useSentenceModes(isSentence && sentenceLessonId && base + '/api/lessons/sentence-modes', { lessonId: sentenceLessonId })
  const sentenceModes = sentenceResult?.data
  const sentenceKind = isSentence ? configuredSentenceKind ?? pickedSentence
    ?? (sentenceCount(sentenceModes, 'FILL') === 0 && sentenceCount(sentenceModes, 'ORDER') > 0 ? 'ORDER' : 'FILL') : null
  const choices = sentenceKind === 'ORDER' ? 2 : fixedCount ?? choiceCount
  const minimum = configuredSentenceKind || sentenceKind === 'ORDER' ? 1 : minimumCards(mode, choices)
  const sentenceBlocked = isSentence && sentenceLessonId && !(sentenceCount(sentenceModes, sentenceKind) > 0)
  const insufficientCards = cardCount < minimum || sentenceKind === 'FILL' && sentenceCardLimit != null && sentenceCardLimit < choices
  const picturesPending = mode === 'GUESS_PICTURE' && pictureStatus !== undefined && !pictureStatus?.eligible
  const [teacherName, setTeacherName] = useState(preferredTeacherName)
  const [options, setOptions] = useState(roomOpeningOptions)
  const isRace = mode === 'WORD_RACE'
  // Có phòng đang mở thì chọn sẵn đúng kiểu lớp của phòng đó.
  const pupils = useRoomPupils(mode, existingRoom ? existingSolo : options.oneToOne), { seating } = pupils
  const otherFormat = Boolean(existingRoom) && existingSolo !== seating.oneToOne
  const raceAvailability = useRaceOptions(isRace, raceScope ?? (sentenceLessonId && { lessonId: sentenceLessonId }))
  const playOptions = { ...options, allowDefaultImages: false, letters: options.letters ?? defaultLetters,
    ...(isRace && { raceSettings: options.raceSettings ?? mixedRace }),
    ...(mode === 'GUESS_PICTURE' && { mystery: mysterySettings(options.mystery) }),
    ...(mode === 'LUCKY_WHEEL' && { wheel: wheelSettings(options.wheel), introduceWords: false, allowDefaultImages: false }) }
  const needsWords = mode === 'GUESS_PICTURE' && mysteryOptionsInvalid(playOptions.mystery, cards ?? pictureStatus?.cards)
    || isWheel && wheelBlocked(cards ?? pictureStatus?.cards ?? [], playOptions.wheel)
    || isRace && !raceCount(playOptions.raceSettings, raceAvailability)
  const teacherField = <TeacherNameField value={teacherName} setValue={setTeacherName} disabled={busy} />
  const actions = <>
    <button className="button primary" type="submit" disabled={busy || roomBlocked || sentenceBlocked || insufficientCards || picturesPending || needsWords || !teacherName.trim()}>
      {busy ? 'Đang mở phòng…' : 'Mở phòng'} <Icon name="arrow" />
    </button>
    {existingRoom && <button className="button secondary" type="submit" value="current" disabled={busy || otherFormat || roomBlocked || sentenceBlocked || insufficientCards || needsWords} formNoValidate>
      Dùng phòng hiện tại · {existingRoom}
    </button>}
  </>
  return <form className={'quick-room' + (isWheel ? ' wheel-preparation' : '')} aria-label="Thông tin phòng học" onSubmit={event => {
    event.preventDefault()
    const name = teacherName.trim()
    const useCurrent = event.nativeEvent.submitter?.value === 'current'
    if (busy || roomBlocked || sentenceBlocked || insufficientCards || picturesPending || needsWords || (!name && !useCurrent)) return
    // Phòng hiện tại đã có bé được chọn thì không hỏi lại.
    if (pupils.missing && !(useCurrent && existingSeated)) return pupils.ask()
    if (name) sessionStorage.setItem(teacherNameKey, name)
    openRoom({ mode, choiceCount: choices, teacherName: name, ...playOptions, findObjects,
      ...(findObjects && { autoReveal: findObjects.revealMode === 'AUTO' }),
      ...(isSentence && { sentence: { kind: sentenceKind }, allowDefaultImages: false }),
      wheel: mode === 'LUCKY_WHEEL' ? playOptions.wheel : undefined, oneToOne: seating.oneToOne, pupilIds: seating.chosen }, useCurrent)
  }}>
    <RoomPupils pupils={pupils} mode={mode} disabled={busy} />
    {!isWheel && teacherField}
    {showModePicker && !findObjects && <label>Kiểu chơi
      <select value={mode} disabled={busy} onChange={event => updateSettings({ mode: event.target.value })}>
        {(allowedModes ?? lessonGames).map(key => <option key={key} value={key}>{vocabularyModes[key].title}</option>)}
      </select>
    </label>}
    {isSentence && sentenceLessonId && <SentenceModeField kind={sentenceKind} data={sentenceModes}
      disabled={busy || !sentenceModes} onChange={setPickedSentence} />}
    {isSentence && sentenceLessonId && sentenceResult?.error && <p role="alert">{sentenceResult.error.message}</p>}
    {sentenceBlocked && !sentenceResult?.error && <p role="status">{sentenceModes ? 'Chế độ này chưa có câu phù hợp.' : 'Đang kiểm tra câu…'}</p>}
    {mode !== 'MISSING_LETTERS' && sentenceKind !== 'ORDER' && fixedCount == null && <label>Phương án mỗi vòng
      <select value={choices} disabled={busy}
        onChange={event => updateSettings({ choiceCount: Number(event.target.value) })}>
        <option value={2} disabled={(!configuredSentenceKind || sentenceCardLimit != null) && (sentenceCardLimit ?? cardCount) < minimumCards(mode, 2)}>2 phương án</option>
        <option value={3} disabled={(!configuredSentenceKind || sentenceCardLimit != null) && (sentenceCardLimit ?? cardCount) < minimumCards(mode, 3)}>3 phương án</option>
        {sentenceKind === 'FILL' && <option value={4} disabled={(!configuredSentenceKind || sentenceCardLimit != null) && (sentenceCardLimit ?? cardCount) < 4}>4 phương án</option>}
      </select>
    </label>}
    {insufficientCards && <p role="status">Cấu hình này cần ít nhất {sentenceKind === 'FILL' && sentenceCardLimit != null ? choices : minimum} thẻ. Cô đổi cấu hình hoặc thêm thẻ nhé.</p>}
    {mode === 'GUESS_PICTURE' && pictureStatus !== undefined && <p role={pictureStatus?.error ? 'alert' : 'status'}>
      {pictureStatus?.error ?? (pictureStatus
        ? `${pictureStatus.eligible} từ có ảnh để chơi.${pictureStatus.missing ? ` Bỏ qua ${pictureStatus.missing} từ thiếu ảnh.` : ''}`
        : 'Đang kiểm tra ảnh…')}
    </p>}
    <RoomOptionFields options={playOptions} disabled={busy} mode={mode} maxLetters={cardCount} raceAvailability={raceAvailability}
      cards={cards ?? pictureStatus?.cards}
      setOption={(name, value) => setOptions(current => ({ ...current, [name]: value }))}>
      {isWheel && teacherField}
    </RoomOptionFields>
    <div className="create-actions study-room-actions">{actions}</div>
    {existingRoom && <p className="study-room-hint">{otherFormat
      ? 'Phòng ' + existingRoom + ' là lớp ' + (existingSolo ? '1–1' : 'nhiều bé') + '. Cô bấm Mở phòng để tạo phòng mới cho kiểu lớp vừa chọn.'
      : existingSolo ? 'Dùng phòng hiện tại thì bé trong phòng vẫn giữ chỗ, và bé cô chọn ở trên cũng vào phòng này.'
        : 'Dùng phòng hiện tại thì các bé trong phòng vẫn giữ chỗ.'}</p>}
  </form>
}

function OpenLesson({ id }) {
  const [lesson, setLesson] = useState(null)
  const [error, setError] = useState(null)
  const [attempt, retry] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    fetchJson(endpoint + '/' + id, undefined, controller.signal, undefined,
      { expected: result => isSavedLesson(result) && result.id === id && Array.isArray(result.draft?.cards) }).then(result => {
      if (!controller.signal.aborted) setLesson(result)
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure)
    })
    return () => controller.abort()
  }, [id, attempt])

  useEffect(() => { if (lesson) restoreScroll() }, [lesson])
  if (lesson) return <ErrorBoundary editable><LessonEditor lesson={lesson} /></ErrorBoundary>
  return <div className="lesson-loading">
    <a className="button quiet" href={lessonLibraryPath()} data-restore-scroll>Về thư viện</a>
    {error ? <CatalogStatus page error={error} onRetry={() => { setError(null); retry(value => value + 1) }} />
      : <LoadingState variant="form">Đang tải bài học…</LoadingState>}
  </div>
}

function FieldError({ error, id }) {
  return error && <p id={id} className="field-error">{messageFor(error.code)}</p>
}

function cardLabel(card, index) {
  const word = card?.word?.trim()
  return word ? `Thẻ “${word}”` : `Thẻ ${index + 1}`
}

function PictureEditor({ picture, change, transfer, issue, fieldId, label, disabled }) {
  const fileInput = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [picker, setPicker] = useState(false)
  const [library, setLibrary] = useState(false)
  const [catalog, setCatalog] = useState({})
  const [libraryAttempt, retryLibrary] = useState(0)
  const [unconfirmedFile, setUnconfirmedFile] = useState(null)
  const uploadSrc = picture?.kind === 'UPLOAD' ? imageRoot + picture.value : undefined
  const previewQuality = useImageQualityPreview(uploadSrc)
  const triggerId = fieldId + '-button'
  const field = useRef(null)
  const improving = useRef(null)
  const [improvement, setImprovement] = useState(null)
  const samePicture = other => Boolean(other) && picture?.kind === other.kind && picture.value === other.value
  const busy = disabled || uploading
  const lowQuality = uploadSrc && previewQuality.result

  useEffect(() => {
    if (!library) return
    const controller = new AbortController()
    fetchJson(curriculumApi + '/images', undefined, controller.signal, undefined, { expected: Array.isArray }).then(assets => {
      if (!controller.signal.aborted) setCatalog({ assets })
    }).catch(failure => {
      if (!controller.signal.aborted) setCatalog({ error: failure.message })
    })
    return () => controller.abort()
  }, [library, libraryAttempt])

  useEffect(() => () => improving.current?.abort(), [])

  // Wait for a pause in saving or uploading, and never replace a picture the teacher has changed since.
  useEffect(() => {
    if (busy || !improvement?.picture || improvement.applied) return
    setImprovement({ ...improvement, applied: true })
    if (samePicture(improvement.original)) change(improvement.picture)
  }, [busy, improvement]) // eslint-disable-line react-hooks/exhaustive-deps

  const uploadLatest = useRef(null)
  uploadLatest.current = uploadFile
  useEffect(() => {
    const card = field.current?.closest('.lesson-card')
    if (!card) return
    const paste = event => {
      const file = [...event.clipboardData?.files ?? []].find(item => item.type.startsWith('image/'))
      if (!file) return
      event.preventDefault()
      uploadLatest.current(file)
    }
    card.addEventListener('paste', paste)
    return () => card.removeEventListener('paste', paste)
  }, [])

  async function sendImage(file, signal) {
    const body = new FormData()
    body.append('image', file)
    return fetchJson(endpoint + '/images', body, signal, undefined, { expected: result => result?.kind === 'UPLOAD' && typeof result.value === 'string' })
  }

  // The original is already on the card; a sharper copy replaces it when ready. Any failure keeps the original.
  async function improve(original) {
    improving.current?.abort()
    const controller = improving.current = new AbortController()
    setImprovement({ original, pending: true })
    let sharper = null
    try {
      const file = await enhanceImage(imageRoot + original.value, controller.signal)
      if (file) sharper = await sendImage(file, controller.signal)
    } catch {
      // Sharpening is optional.
    }
    if (controller.signal.aborted) return
    setImprovement({ original, picture: sharper })
  }

  // Pictures saved before sharpening existed are improved when the teacher looks at them.
  function sharpenSmall() {
    if (!busy && !improvement && lowQuality && needsEnhancing(lowQuality.width, lowQuality.height)) void improve(picture)
  }

  function closeLibrary() {
    setLibrary(false)
    document.getElementById(triggerId)?.focus()
  }

  function pick(next) {
    improving.current?.abort()
    setImprovement(null)
    setUnconfirmedFile(null)
    setError('')
    setPicker(false)
    setLibrary(false)
    change(next)
  }

  async function uploadFile(file) {
    if (!file || unconfirmedFile || uploading || disabled) return
    setUploading(true)
    setError('')
    transfer(1)
    try {
      const uploaded = await sendImage(file)
      pick(uploaded)
      void improve(uploaded)
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setUnconfirmedFile(file)
      setError(label + '. ' + actionErrorMessage(failure))
    } finally {
      transfer(-1)
      setUploading(false)
    }
  }

  return <>
    <div ref={field} className="card-picture-field" id={fieldId} tabIndex={-1} aria-invalid={Boolean(issue)}
      aria-describedby={issue ? fieldId + '-error' : undefined}>
      <TeacherActionMenu label={(picture ? 'Đổi hình của ' : 'Thêm hình cho ') + label} align="start" buttonId={triggerId} popupClass="card-menu-popup" onOpen={sharpenSmall}
        buttonClass="picture-thumbnail" triggerContent={<>
          {uploadSrc ? <CardImage className="choice-image" src={uploadSrc} alt="Hình minh họa của thẻ" renderPolicy="balanced" onSourceStatus={previewQuality.onSourceStatus} />
            : picture ? <Picture picture={picture} imageRoot={imageRoot} /> : <span className="picture-empty">Thêm hình</span>}
          <span className="picture-edit-mark" aria-hidden="true"><Icon name="edit" size={12} /></span>
        </>}>
        <button type="button" className="button quiet" aria-expanded={picker} disabled={disabled || uploading}
          onClick={() => { setLibrary(false); setPicker(!picker) }}>{picture ? 'Đổi hình có sẵn' : 'Chọn hình có sẵn'}</button>
        <button type="button" className="button quiet" aria-expanded={library} disabled={disabled || uploading}
          onClick={() => { setCatalog({}); setPicker(false); setLibrary(!library) }}>
          <Icon name="image" /> Chọn từ kho ảnh
        </button>
        <button type="button" className="button quiet" disabled={disabled || uploading || Boolean(unconfirmedFile)} onClick={() => fileInput.current.click()}>Tải ảnh lên</button>
        {improvement?.applied && samePicture(improvement.picture) && <button type="button" className="button quiet" disabled={busy}
          onClick={() => change(improvement.original)}>Dùng ảnh gốc</button>}
        {picture && <button type="button" className="button quiet danger-action" disabled={disabled || uploading} onClick={() => pick(null)}>Gỡ hình</button>}
        <small className="picture-paste-hint">Hoặc bấm vào thẻ rồi dán ảnh (Ctrl/⌘ + V)</small>
      </TeacherActionMenu>
      <input ref={fileInput} hidden type="file" accept="image/jpeg,image/png,image/webp"
        aria-label="Chọn tệp ảnh" disabled={disabled || uploading} onChange={event => {
          const file = event.target.files[0]
          event.target.value = ''
          uploadFile(file)
        }} />
    </div>
    <div className="card-picture-panel">
      {uploading && <p className="card-uploading" role="status">Đang tải ảnh…</p>}
      {improvement && samePicture(improvement.original) && improvement.pending && <p className="card-improving" role="status">Đang làm nét ảnh… Cô cứ soạn tiếp nhé.</p>}
      {improvement?.applied && samePicture(improvement.picture) && <p className="card-improving" role="status">Đã tự làm nét ảnh.</p>}
      {lowQuality && !improvement?.pending && <ImageQualityHint result={lowQuality} />}
    {library && <ImagePicker {...catalog} busy={disabled || uploading}
      onRetry={() => { setCatalog({}); retryLibrary(value => value + 1) }}
      value={picture?.kind === 'UPLOAD' ? catalog.assets?.find(asset => asset.id === picture.value)?.key : undefined}
      onUse={asset => { closeLibrary(); const next = { kind: 'UPLOAD', value: asset.id }; pick(next); void improve(next) }} onCancel={closeLibrary} />}
    {picker && <div className="picture-palette" role="group" aria-label="Hình có sẵn">
      <button type="button" className="button quiet picture-palette-close" onClick={() => { setPicker(false); document.getElementById(triggerId)?.focus() }}>Đóng</button>
      {pictures.map(({ label, picture: option }) => <button key={option.value} type="button" className="button secondary"
        disabled={disabled || uploading} aria-label={'Chọn hình ' + label} aria-pressed={picture?.value === option.value && picture?.kind === option.kind}
        onClick={() => pick(option)}><Picture picture={option} imageRoot={imageRoot} /></button>)}
    </div>}
    {error && <p className="field-error" role="alert">{error}
      {unconfirmedFile && <> Cô có thể kiểm tra “{unconfirmedFile.name}” trong kho ảnh và chọn ảnh đã có.</>}
    </p>}
    <FieldError error={issue} id={fieldId + '-error'} />
    </div>
  </>
}

function CardEditor({ card, index, total, mode, orderingSentence, change, move, remove, transfer, issue, disabled }) {
  const [sentenceOpen, setSentenceOpen] = useState(false)
  const promptIssue = issue(index, 'readPrompt')
  const sentenceFrame = mode === 'SENTENCE_FRAME' && !orderingSentence
  // Sentence games need this field on every card, so it stays visible there.
  const sentenceRequired = mode === 'SENTENCE_FRAME'
  const sentenceShown = sentenceOpen || sentenceRequired || Boolean(promptIssue)
  const sentenceId = 'card-' + card.key + '-sentence'
  const handleId = 'card-' + card.key + '-handle'
  const place = index + 1
  const missing = [
    !card.word.trim() && 'Thiếu từ tiếng Anh',
    mode === 'MEANING_WORD' && !card.meaning.trim() && 'Thiếu nghĩa tiếng Việt',
    sentenceFrame && !(card.readPrompt ?? '').includes('___') && 'Thiếu câu có chỗ trống',
    mode !== 'SENTENCE_FRAME' && mode !== 'MEANING_WORD' && !card.picture && 'Thiếu hình',
  ].filter(Boolean)
  const fields = [
    ['word', 'Từ hoặc cụm từ tiếng Anh', 100, 'Từ tiếng Anh'],
    ['meaning', 'Nghĩa tiếng Việt', 160, 'Nghĩa tiếng Việt'],
    ['readPrompt', orderingSentence ? 'Câu tiếng Anh' : sentenceFrame ? 'Câu có chỗ trống ___' : 'Câu đọc qua Meet', 240,
      sentenceFrame ? 'I see a ___.' : 'It is rainy today.'],
  ]
  function textField([field, label, maxLength, placeholder]) {
    const problem = issue(index, field)
    const inputId = 'card-' + card.key + '-' + field
    const optional = field !== 'word' && !(sentenceFrame && field === 'readPrompt')
    return <div className={'card-text-field ' + field} key={field}>
      <label htmlFor={inputId} className={field === 'readPrompt' ? undefined : 'editor-sr-only'}>{label}{optional && <span className="optional"> (tùy chọn)</span>}</label>
      <input id={inputId} lang={field === 'meaning' ? 'vi' : 'en'} maxLength={maxLength}
        placeholder={placeholder} value={card[field]} disabled={disabled} aria-invalid={Boolean(problem)}
        aria-describedby={problem ? inputId + '-error' : undefined}
        onChange={event => change(field, event.target.value)} />
      <FieldError error={problem} id={inputId + '-error'} />
    </div>
  }

  return <li className="lesson-card" data-draft-card={card.key}>
    <h3 className="editor-sr-only">Thẻ {place}</h3>
    <div className="card-row">
      <button type="button" id={handleId} className="card-handle" disabled={disabled || total < 2} title="Kéo để đổi thứ tự"
        aria-label={'Kéo thẻ ' + place + ' để đổi thứ tự, hoặc dùng phím mũi tên lên xuống'}
        onPointerDown={event => startCardDrag(event, offset => move(card.key, offset))}
        onKeyDown={event => {
          const offset = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
          if (!offset) return
          event.preventDefault()
          if (index + offset < 0 || index + offset >= total) return
          move(card.key, offset)
          requestAnimationFrame(() => document.getElementById(handleId)?.focus())
        }}>
        <svg viewBox="0 0 12 20" aria-hidden="true">{[4, 10, 16].flatMap(y => [3, 9].map(x => <circle key={x + '-' + y} cx={x} cy={y} r="1.7" />))}</svg>
        <span>{place}</span>
      </button>
      <PictureEditor picture={card.picture} change={picture => change('picture', picture)} transfer={transfer} disabled={disabled}
        label={cardLabel(card, index)}
        issue={issue(index, 'picture')} fieldId={'card-' + card.key + '-picture'} />
      {textField(fields[0])}
      {textField(fields[1])}
      {!sentenceRequired && <button type="button" className="button quiet card-sentence-toggle" aria-expanded={sentenceShown} aria-controls={sentenceId}
        data-filled={Boolean(card.readPrompt) || undefined}
        aria-label={(card.readPrompt ? 'Câu đọc' : 'Thêm câu') + ' của thẻ ' + place} title={card.readPrompt ? 'Câu đọc' : 'Thêm câu'}
        onClick={() => setSentenceOpen(!sentenceShown)}>
        <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v11H11l-5 4v-4H4z" /></svg>
        <span>{card.readPrompt ? 'Câu đọc ✓' : 'Thêm câu'}</span>
      </button>}
      <TeacherActionMenu label={'Tùy chọn thẻ ' + place} buttonClass="button quiet card-more" popupClass="card-menu-popup" triggerContent={<Icon name="more" />}>
        <button type="button" className="button quiet" aria-label={'Đưa thẻ ' + place + ' lên'}
          disabled={disabled || index === 0} onClick={() => move(card.key, -1)}><Icon name="up" /> Đưa lên</button>
        <button type="button" className="button quiet" aria-label={'Đưa thẻ ' + place + ' xuống'}
          disabled={disabled || index === total - 1} onClick={() => move(card.key, 1)}><Icon name="down" /> Đưa xuống</button>
        <button type="button" className="button quiet danger-action" aria-label={'Xóa thẻ ' + place}
          disabled={disabled} onClick={remove}><Icon name="close" /> Xóa thẻ</button>
      </TeacherActionMenu>
      {missing.length > 0 && <p className="card-missing"><Icon name="wait" size={16} />{missing.join(' · ')}</p>}
      <div id={sentenceId} className="card-sentence" hidden={!sentenceShown}>{textField(fields[2])}</div>
    </div>
  </li>
}

function GameSettings({ mode, setMode, sentenceKind, setSentenceKind, sentenceModes, choiceCount, setChoiceCount, checks, letterChecks, letters, setLetters, allowDefaultImages, cards, wheel, setWheel, noteFilled, noteInvalid, children }) {
  const [choosing, setChoosing] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const chooser = useRef(null)
  const noteShown = noteOpen || noteInvalid
  const currentMissing = gameState(mode)
  const fixedCount = vocabularyModes[mode].fixedChoiceCount

  function gameState(code) {
    const readiness = gameReadiness(code, choiceCount,
      code === 'MISSING_LETTERS' ? letterChecks : checks, code === mode ? letters : undefined, allowDefaultImages)
    return code === 'SENTENCE_FRAME' && mode === code
      ? sentenceModes && !(sentenceCount(sentenceModes, sentenceKind) > 0) ? ['Chưa có câu phù hợp với chế độ này.'] : []
      : readiness.missing
  }

  return <section className="panel vocabulary-panel lesson-game-panel">
    <div className="lesson-game-bar">
      <div className="lesson-game-current">
        <span className="step-icon mint"><Icon name={vocabularyModes[mode].icon} size={22} /></span>
        <p><small>Trò chơi</small><strong>{vocabularyModes[mode].title}</strong></p>
      </div>
      {mode !== 'MISSING_LETTERS' && fixedCount == null && !(mode === 'SENTENCE_FRAME' && sentenceKind === 'ORDER') && <fieldset className="choice-segments">
        <legend className="editor-sr-only">Số đáp án mỗi câu</legend>
        {[2, 3].map(count => <label key={count}>
          <input type="radio" name="choice-count" checked={choiceCount === count}
            disabled={checks.count < minimumCards(mode, count)} onChange={() => setChoiceCount(count)} />
          <span>{count} đáp án</span>
        </label>)}
      </fieldset>}
      <button ref={chooser} type="button" className="button secondary" aria-expanded={choosing} aria-controls="lesson-game-list"
        onClick={() => setChoosing(!choosing)}>{choosing ? 'Đóng' : 'Đổi trò'}</button>
      <button type="button" className="button quiet" aria-expanded={noteShown} aria-controls="lesson-note-panel"
        onClick={() => setNoteOpen(!noteShown)}>{noteFilled ? 'Ghi chú ✓' : 'Ghi chú'}</button>
    </div>
    {!choosing && currentMissing.length > 0 && <p className="game-missing lesson-game-missing"><Icon name="wait" size={16} /> {currentMissing.join(' · ')}</p>}
    <div id="lesson-note-panel" className="lesson-note-panel" hidden={!noteShown}>{children}</div>
    <fieldset id="lesson-game-list" className="lesson-game-list" hidden={!choosing}>
      <legend>Chọn trò chơi</legend>
      <div className="game-groups">
        {lessonGameGroups.map(group => <section key={group.id} className="game-group" data-group={group.id} aria-labelledby={group.label ? 'game-group-' + group.id : undefined}>
          {group.label && <h2 id={'game-group-' + group.id}>{group.label}</h2>}
          <div className="game-grid">{group.modes.map(code => {
            const game = vocabularyModes[code]
            const missing = gameState(code)
            const description = 'game-help-' + code
            const issues = missing.length ? 'game-requirement-' + code : null
            return <label key={code} className="game-choice" data-ready={!missing.length}>
              <input type="radio" name="game" checked={mode === code} onChange={() => setMode(code)}
                onClick={event => {
                  // Arrow keys move between games without closing the list; a real click has made its choice.
                  if (!event.detail) return
                  setChoosing(false)
                  requestAnimationFrame(() => chooser.current?.focus())
                }}
                aria-label={game.title} aria-describedby={issues ? description + ' ' + issues : description} />
              <span className="step-icon"><Icon name={game.icon} size={23} /></span>
              <strong>{game.title}</strong>
              <span id={description} className="game-help">{game.help}{game.skill && <small className="game-skill">{game.skill}</small>}</span>
              {issues && <span id={issues} className="game-missing">
                <Icon name="wait" size={16} /> {missing.join(' · ')}
              </span>}
            </label>
          })}</div>
        </section>)}
      </div>
    </fieldset>
    {mode === 'SENTENCE_FRAME' && <SentenceModeField kind={sentenceKind} data={sentenceModes} disabled={!sentenceModes} onChange={setSentenceKind} />}
    {mode === 'GUESS_PICTURE' && <p>{checks.count - checks.pictures.length} từ có ảnh để chơi.
      {checks.pictures.length > 0 && ` Bỏ qua ${checks.pictures.length} từ thiếu ảnh.`}</p>}
    {mode === 'LUCKY_WHEEL' && <LuckyWheelOptions cards={cards} value={wheel} onChange={setWheel} />}
    {mode === 'MISSING_LETTERS' && <LetterOptions value={letters} onChange={setLetters} max={checks.count} />}
  </section>
}

function ReadinessChecklist({ checks, minimum, lessonName, ready, sentenceFrame, dirty, saving }) {
  const checklist = useRef(null)

  function jumpTo(id) {
    const target = document.getElementById(id)
    if (!target) return
    const details = target.closest('details')
    if (details) details.open = true
    checklist.current.open = false
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'center' })
  }

  const fields = [
    ['word', checks.words, 'Thiếu từ'], ['picture', checks.pictures, 'Thiếu hình'],
    ['meaning', checks.meanings, 'Thiếu nghĩa'],
  ]
  if (sentenceFrame) fields.push(['readPrompt', checks.blanks, 'Câu chưa có đúng một chỗ trống'])
  const missingFields = fields.filter(([, cards]) => cards.length > 0)
  const label = <span className="saved-status" role="status" data-micro-success={ready && !saving && !dirty || undefined}>
    {saving ? 'Đang lưu…' : dirty ? 'Chưa lưu' : 'Đã lưu'} · {ready ? 'Sẵn sàng tạo phòng' : 'Chưa sẵn sàng'}
  </span>
  const icon = <Icon name={ready && !dirty ? 'check' : 'wait'} size={18} />
  if (ready && !missingFields.length) return <p className="editor-status-chip">{icon}{label}</p>

  return <details className="editor-checklist" ref={checklist}>
    <summary className="editor-status-chip">{icon}{label}</summary>
    <div className="editor-checklist-content">
      {!lessonName.trim() && <button type="button" className="button quiet" onClick={() => jumpTo('lesson-name')}>Đặt tên bài</button>}
      {checks.count < minimum && <button type="button" className="button quiet" onClick={() => jumpTo('add-lesson-card')}>
        Thêm {minimum - checks.count} thẻ
      </button>}
      {missingFields.length > 0 && <ul>{missingFields.map(([field, cards, label]) => <li key={field}>
        <button type="button" className="button quiet" onClick={() => jumpTo('card-' + cards[0].key + '-' + field)}>
          <Icon name="wait" size={17} /> {label} · {cards.length} thẻ
        </button>
      </li>)}</ul>}
    </div>
  </details>
}

function LessonEditor({ lesson, generation = generationOf(lesson), onReturn }) {
  const hostDialog = useRef(null)
  const [name, setName] = useState(lesson.draft.name)
  const [note, setNote] = useState(lesson.draft.note)
  const [history, dispatchHistory] = useReducer(draftHistoryReducer, lesson.draft.cards,
    initial => createDraftHistory(initial.map((card, index) => ({ ...emptyCard, ...card, key: index }))))
  const { cards, past, future, notice } = history
  useEffect(() => { dispatchHistory({ type: 'reset' }) }, [generation])
  const [initialSettings] = useState(() => {
    const query = new URLSearchParams(location.search)
    const mode = query.get('mode')
    const saved = lessonGamePreference(lesson.id)
    return {
      mode: lessonGames.includes(mode) ? mode : saved.mode,
      choiceCount: query.has('choices') ? query.get('choices') === '3' ? 3 : 2 : saved.choiceCount,
      check: query.get('check') === '1',
      introduceWords: query.has('intro') ? query.get('intro') === '1' : undefined,
      oneToOne: query.has('oneToOne') ? query.get('oneToOne') === '1' : undefined,
      letters: {
        difficulty: ['EASY', 'NORMAL', 'HARD'].includes(query.get('difficulty')) ? query.get('difficulty') : 'EASY',
        questionCount: /^[1-9][0-9]{0,2}$/.test(query.get('rounds') ?? '') ? Math.min(maxLessonCards, Number(query.get('rounds'))) : null,
        showPicture: query.get('showPicture') !== '0',
      },
    }
  })
  const [mode, setMode] = useState(initialSettings.mode)
  const [choiceCount, setChoiceCount] = useState(initialSettings.choiceCount)
  const [letters, setLetters] = useState(initialSettings.letters)
  const allowDefaultImages = false
  const [roomOverrides, setRoomOverrides] = useState({
    introduceWords: initialSettings.introduceWords, oneToOne: initialSettings.oneToOne,
  })
  const suggestedOptions = roomOpeningOptions()
  const roomOptions = {
    autoReveal: roomOverrides.autoReveal ?? suggestedOptions.autoReveal,
    introduceWords: roomOverrides.introduceWords ?? suggestedOptions.introduceWords,
    oneToOne: roomOverrides.oneToOne ?? suggestedOptions.oneToOne,
    ...(mode === 'GUESS_PICTURE' && { mystery: mysterySettings(roomOverrides.mystery) }),
    ...(mode === 'LUCKY_WHEEL' && { wheel: wheelSettings(roomOverrides.wheel), introduceWords: false, allowDefaultImages: false }),
    ...(mode === 'WORD_RACE' && { raceSettings: roomOverrides.raceSettings ?? mixedRace, raceQuestions: roomOverrides.raceQuestions ?? 10 }),
  }
  const [preview, setPreview] = useState(null)
  const [operation, setOperation] = useState(null)
  const [uploads, setUploads] = useState(0)
  const [issues, setIssues] = useState([])
  const [validationError, setValidationError] = useState(null)
  const [error, setError] = useState('')
  const draft = { name, note, cards: cards.map(({ key, ...card }) => card) }
  const draftKey = JSON.stringify(draft)
  const [savedKey, setSavedKey] = useState(lesson.id ? draftKey : null)
  const [lessonId, setLessonId] = useState(lesson.id)
  const [revision, setRevision] = useState(lesson.revision)
  const [conflict, setConflict] = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)
  const dirty = savedKey !== draftKey
  useNavigationGuard(Boolean(operation) || uploads > 0 || unconfirmed || dirty && (lessonId != null || Boolean(name || note || cards.length)))
  useWorkspaceTitle(lesson.draft.name ? 'Soạn bài: ' + lesson.draft.name : 'Soạn bài')
  const checks = draftChecklist(cards)
  const letterChecks = draftChecklist(letters.questionCount == null ? cards : cards.slice(0, letters.questionCount))
  const [pickedSentenceKind, setPickedSentenceKind] = useState(null)
  const sentenceResult = useSentenceModes(mode === 'SENTENCE_FRAME' && base + '/api/lessons/sentence-modes', { draft })
  const sentenceModes = sentenceResult?.data
  const sentenceKind = pickedSentenceKind ?? (sentenceCount(sentenceModes, 'FILL') === 0 && sentenceCount(sentenceModes, 'ORDER') > 0 ? 'ORDER' : 'FILL')
  const readiness = gameReadiness(mode, choiceCount, mode === 'MISSING_LETTERS' ? letterChecks : checks, letters, allowDefaultImages)
  const ordering = mode === 'SENTENCE_FRAME' && sentenceKind === 'ORDER'
  const minimum = ordering ? 1 : readiness.minimum
  const sentenceBlocked = mode === 'SENTENCE_FRAME' && !(sentenceCount(sentenceModes, sentenceKind) > 0)
  const missing = ordering ? (sentenceBlocked ? ['Chưa có câu phù hợp để xếp từ.'] : []) : readiness.missing
  const pendingValidation = useRef(null)
  const submitting = useRef(false)
  const nextKey = useRef(cards.length)
  const editorRef = useRef(null)
  useDraftMicroFeedback(editorRef, cards, notice)
  const url = lessonId ? endpoint + '/' + lessonId : endpoint

  useEffect(() => {
    if (!initialSettings.check) return
    const controller = new AbortController()
    pendingValidation.current = controller
    fetchJson(endpoint + '/preview', {
      draft: lesson.draft, mode: initialSettings.mode, choiceCount: initialSettings.choiceCount,
      letters: initialSettings.mode === 'MISSING_LETTERS' ? initialSettings.letters : undefined,
      wheel: initialSettings.mode === 'LUCKY_WHEEL' ? wheelSettings({ acceptFewer: true }) : undefined,
    }, controller.signal, undefined, { readOnly: true }).catch(failure => {
      if (!controller.signal.aborted) {
        setIssues(failure.issues ?? [])
        if (failure.issues?.length) setValidationError(failure)
        else setError(actionErrorMessage(failure))
      }
    })
    return () => controller.abort()
  }, [initialSettings, lesson])

  useEffect(() => {
    if (issues.length && !validationError) {
      editorRef.current?.querySelector('[aria-invalid="true"], .field-error[tabindex]')?.focus()
    }
  }, [issues, validationError])

  function edited() {
    pendingValidation.current?.abort()
    setIssues([])
    setValidationError(null)
    setError('')
  }

  function addCard() {
    if (cards.length >= maxLessonCards) return
    const key = nextKey.current
    appendCards([emptyCard])
    requestAnimationFrame(() => document.getElementById('card-' + key + '-word')?.focus())
  }

  function recordCardAction(action, label) {
    dispatchHistory({ type: 'record', action, label })
    edited()
  }

  function appendCards(imported) {
    if (submitting.current || uploads > 0 || !imported.length) return
    const added = imported.map(card => ({ ...emptyCard, ...card, key: nextKey.current++ }))
    recordCardAction({ type: 'append', cards: added }, added.length === 1 ? 'thêm thẻ' : `thêm ${added.length} thẻ`)
  }

  function changeCard(key, field, value) {
    if (submitting.current) return
    if (field === 'picture') recordCardAction({ type: 'picture', key, value }, value ? 'đổi hình' : 'gỡ hình')
    else {
      dispatchHistory({ type: 'text', key, field, value })
      edited()
    }
  }

  function moveCard(key, offset) {
    if (submitting.current || uploads > 0) return
    recordCardAction({ type: 'shift', key, offset }, 'di chuyển thẻ')
  }

  function removeCard(key) {
    if (submitting.current || uploads > 0) return
    recordCardAction({ type: 'remove', keys: [key] }, 'xóa thẻ')
  }

  function travelHistory(type) {
    if (submitting.current || uploads > 0 || conflict || unconfirmed) return
    dispatchHistory({ type })
    edited()
  }

  function issue(index, field) {
    return issues.find(item => (item.cardIndex ?? null) === index && item.field === field)
  }

  async function submit(operation, teacherName, seating) {
    if (submitting.current || (!['preview', 'check'].includes(operation) && (unconfirmed || conflict))) return
    submitting.current = true
    setOperation(operation)
    edited()
    const validation = operation === 'preview' || operation === 'check' ? new AbortController() : null
    if (validation) pendingValidation.current = validation
    const settings = { mode, choiceCount: ordering ? 2 : vocabularyModes[mode].fixedChoiceCount ?? choiceCount,
      allowDefaultImages: mode !== 'SENTENCE_FRAME' && allowDefaultImages,
      ...(mode === 'SENTENCE_FRAME' && { sentence: { kind: sentenceKind } }),
      letters: mode === 'MISSING_LETTERS' ? letters : undefined, wheel: roomOptions.wheel }
    const play = { draft, ...settings, ...(mode === 'WORD_RACE' && { raceSettings: roomOptions.raceSettings, raceQuestions: roomOptions.raceQuestions }) }
    try {
      if (operation === 'save') {
        const saved = await fetchJson(url, lessonId ? { draft, revision } : draft, undefined, generation, { expected: isSavedLesson })
        setRevision(saved.revision)
        setConflict(false)
        if (!lessonId) {
          rememberLessonGame(saved.id, { mode, choiceCount })
          setLessonId(saved.id)
          go(base + '/lessons/' + saved.id, { replace: true, saved: true })
        }
        setSavedKey(draftKey)
        dispatchHistory({ type: 'reset' })
      } else if (validation) {
        const checked = await fetchJson(endpoint + '/preview', play, validation.signal, undefined,
          { readOnly: true, expected: result => typeof result?.mode === 'string' && Number.isInteger(result.totalRounds) && Boolean(result.round) })
        if (validation.signal.aborted) return
        if (operation === 'check') hostDialog.current.showModal()
        else {
          setPreview(checked)
          window.scrollTo(0, 0)
        }
      } else {
        let roomEndpoint = url + '/rooms'
        if (!lessonId) {
          const saved = await fetchJson(endpoint, draft, undefined, generation, { expected: isSavedLesson })
          rememberLessonGame(saved.id, { mode, choiceCount })
          setLessonId(saved.id)
          setRevision(saved.revision)
          setSavedKey(draftKey)
          dispatchHistory({ type: 'reset' })
          roomEndpoint = endpoint + '/' + saved.id + '/rooms'
        }
        const view = await fetchJson(roomEndpoint, {
          ...(lessonId && dirty ? { ...play, revision } : settings), teacherName, ...roomOptions, oneToOne: seating.oneToOne, pupilIds: seating.chosen,
        }, undefined, generation, { expected: isRoomSnapshot })
        go(base + '/teacher/' + view.room.code, { saved: true })
      }
    } catch (failure) {
      if (validation?.signal.aborted) return
      if (['LESSON_CHANGED', 'STORAGE_GENERATION_CONFLICT'].includes(failure.code)) {
        setConflict(failure.code)
        dispatchHistory({ type: 'reset' })
        return
      }
      if (failure.issues?.length) {
        setPreview(null)
        setIssues(failure.issues)
      }
      if (isUnconfirmedMutation(failure)) {
        hostDialog.current?.close()
        setUnconfirmed(true)
      } else if (failure.issues?.length || failure.kind === 'domain' && !isRecoverableReadError(failure)) {
        setValidationError(failure)
      } else if (!isCancelledRequest(failure)) {
        setError(actionErrorMessage(failure))
      }
    } finally {
      if (pendingValidation.current === validation) pendingValidation.current = null
      submitting.current = false
      setOperation(null)
    }
  }

  const openRoom = () => preview ? hostDialog.current.showModal() : submit('check')
  const nameDialog = <TeacherNameDialog dialogRef={hostDialog} mode={mode} cards={cards} onCreate={(teacherName, seating) => submit('room', teacherName, seating)}
    options={roomOptions} setOption={(option, value) => setRoomOverrides(current => ({ ...current, [option]: value }))} />
  const validationPopup = <ValidationDialog error={validationError} onDismiss={() => {
    if (validationError?.issues?.length) hostDialog.current?.close()
    setValidationError(null)
  }} cards={cards} />
  const conflictNotice = (conflict || unconfirmed) && <div className="panel">
    <p className="ui-feedback" data-tone="warning" role="alert">{conflict ? messageFor(conflict)
      : 'Chưa xác nhận được kết quả. Bản soạn vẫn ở đây. Cô kiểm tra bài học hoặc phòng vừa mở trước khi tiếp tục nhé.'}</p>
    <a className="button secondary" href={lessonId ? base + '/lessons/' + lessonId : base + '/lessons'} target="_blank" rel="noopener">
      Tải phiên bản mới trong tab khác
    </a>
  </div>
  if (preview) return <>
    {nameDialog}
    {validationPopup}
    {conflictNotice}
    <LessonPreview preview={preview} title={name} busy={Boolean(operation)} roomBlocked={unconfirmed || Boolean(conflict)} dirty={dirty} error={error}
      back={() => { setPreview(null); edited() }} openRoom={openRoom} />
  </>

  const blocked = Boolean(operation) || uploads > 0
  const historyBlocked = blocked || unconfirmed || Boolean(conflict)
  const saving = operation === 'save' || (operation === 'room' && dirty)
  return <div ref={editorRef}>
    {nameDialog}
    {validationPopup}
    {conflictNotice}
    <nav className="workspace-crumbs lesson-editor-crumbs" aria-label="Đường dẫn">
      <a href={lessonLibraryPath()} data-restore-scroll onClick={onReturn ? event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault(); onReturn()
      } : undefined}>← Bài học của tôi</a>
      <h1 aria-current="page">Soạn bài</h1>
    </nav>
    <div className="vocabulary-form">
      <div className="editor-toolbar">
        <div className="lesson-name-field">
          <label htmlFor="lesson-name" className="editor-sr-only">Tên bài</label>
          <input id="lesson-name" value={name} maxLength={100} placeholder="Đặt tên bài"
            aria-invalid={Boolean(issue(null, 'name'))} aria-describedby={issue(null, 'name') ? 'name-error' : undefined}
            onChange={event => { setName(event.target.value); edited() }} />
          <FieldError error={issue(null, 'name')} id="name-error" />
        </div>
        <div className="draft-history-start">
          <ReadinessChecklist checks={checks} minimum={minimum} lessonName={name}
            ready={Boolean(name.trim()) && missing.length === 0} sentenceFrame={mode === 'SENTENCE_FRAME' && !ordering} dirty={dirty} saving={saving} />
          <div className="draft-history-toolbar" role="group" aria-label="Lịch sử thay đổi chưa lưu">
            <button type="button" className="button quiet draft-history-button" aria-label="Hoàn tác"
              title="Hoàn tác (lùi một thao tác)" disabled={historyBlocked || !past.length}
              onClick={() => travelHistory('undo')}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2" />
              </svg>
            </button>
            <button type="button" className="button quiet draft-history-button" aria-label="Làm lại"
              title="Làm lại (tiến một thao tác)" disabled={historyBlocked || !future.length}
              onClick={() => travelHistory('redo')}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6v2" />
              </svg>
            </button>
          </div>
        </div>
        <div className="create-actions">
          <button type="button" className="button save-lesson" data-saved={!dirty || undefined} disabled={blocked || unconfirmed || Boolean(conflict)}
            title={dirty ? 'Bài có thay đổi chưa lưu' : 'Bài đã được lưu'} onClick={() => submit('save')} aria-busy={operation === 'save' || undefined}>
            <PendingLabel pending={operation === 'save'} label="Đang lưu…"><Icon name={dirty ? 'save' : 'check'} /> {dirty ? 'Lưu bài' : 'Đã lưu'}</PendingLabel>
          </button>
          <button type="button" className="button secondary" disabled={blocked || sentenceBlocked || mode === 'LUCKY_WHEEL' && wheelBlocked(cards, roomOptions.wheel)} onClick={() => submit('preview')}>
            <Icon name="eye" /> Xem trước
          </button>
          <button type="button" className="button primary" disabled={blocked || unconfirmed || Boolean(conflict) || sentenceBlocked || cards.length < minimum || mode === 'LUCKY_WHEEL' && wheelBlocked(cards, roomOptions.wheel)} onClick={openRoom}>
            <PendingLabel pending={['check', 'room'].includes(operation)} label={operation === 'check' ? 'Đang kiểm tra bài…' : 'Đang mở phòng…'}>{dirty ? 'Lưu và tạo phòng' : 'Tạo phòng'} <Icon name="arrow" /></PendingLabel>
          </button>
        </div>
        <span className={notice?.text.startsWith('Không thể') ? 'draft-history-error' : 'draft-history-status'} role="status">
          {notice?.text ?? ''}
        </span>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <GameSettings mode={mode} sentenceKind={sentenceKind} sentenceModes={sentenceModes}
        setSentenceKind={kind => { setPickedSentenceKind(kind); edited() }} choiceCount={choiceCount} checks={checks} allowDefaultImages={allowDefaultImages} letterChecks={mode === 'MISSING_LETTERS' ? letterChecks : checks}
        cards={cards} wheel={roomOptions.wheel} setWheel={wheel => { setRoomOverrides(current => ({ ...current, wheel })); edited() }}
        letters={letters} setLetters={value => { setLetters(value); edited() }}
        setMode={value => {
          setMode(value)
          if (lessonId) {
            rememberLessonGame(lessonId, { ...lessonGamePreference(lessonId), mode: value })
          }
          edited()
        }}
        setChoiceCount={value => {
          setChoiceCount(value)
          if (lessonId) {
            rememberLessonGame(lessonId, { ...lessonGamePreference(lessonId), choiceCount: value })
          }
          edited()
        }}
        noteFilled={Boolean(note.trim())} noteInvalid={Boolean(issue(null, 'note'))}>
        <label htmlFor="lesson-note">Chủ đề hoặc ghi chú <span className="optional">(tùy chọn)</span></label>
        <textarea id="lesson-note" value={note} maxLength={500} rows={2} placeholder="Ví dụ Ôn từ chỉ thời tiết"
          aria-invalid={Boolean(issue(null, 'note'))} aria-describedby={issue(null, 'note') ? 'note-error' : undefined}
          onChange={event => { setNote(event.target.value); edited() }} />
        <FieldError error={issue(null, 'note')} id="note-error" />
      </GameSettings>
      <section className="panel vocabulary-panel lesson-card-panel">
        <div className="lesson-section-heading">
          <h2>Thẻ từ vựng</h2><span>{cards.length} thẻ</span>
          <QuickVocabulary cards={cards} appendCards={appendCards} disabled={blocked} />
          <ExcelImport cards={cards} disabled={blocked} onImport={appendCards} />
        </div>
        {issue(null, 'cards') && <p className="field-error" tabIndex={-1}>{messageFor(issue(null, 'cards').code)}</p>}
        {cards.length > 0 && <div className="card-row card-columns" aria-hidden="true">
          <span /><span>Hình</span><span>Từ tiếng Anh</span><span>Nghĩa tiếng Việt</span>
        </div>}
        <ol className="lesson-cards">{cards.map((card, index) =>
          <CardEditor key={card.key} card={card} index={index} total={cards.length} mode={mode} orderingSentence={ordering} issue={issue}
            change={(field, value) => changeCard(card.key, field, value)}
            move={moveCard} remove={() => removeCard(card.key)} disabled={blocked} transfer={offset => setUploads(count => count + offset)} />
        )}</ol>
        <button type="button" id="add-lesson-card" className="button secondary" disabled={blocked || cards.length >= maxLessonCards} onClick={addCard}>
          <Icon name="plus" /> Thêm thẻ
        </button>
      </section>
    </div>
  </div>
}

function QuickVocabulary({ cards, appendCards, disabled }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [result, setResult] = useState(null)

  function insert(event) {
    event.preventDefault()
    if (disabled) return
    const parsed = quickWords(text, cards.map(card => card.word))
    setResult(parsed)
    if (parsed.words.length) {
      appendCards(parsed.words.map(word => ({ word })))
      setText('')
    }
  }

  const preview = quickWords(text, cards.map(card => card.word))
  return <>
    <button type="button" className="button secondary" aria-expanded={open} aria-controls="quick-vocabulary" onClick={() => {
      setOpen(!open)
      if (!open) requestAnimationFrame(() => document.getElementById('quick-vocabulary-input')?.focus())
    }}>Dán nhiều từ</button>
    <form id="quick-vocabulary" className="quick-vocabulary" hidden={!open} onSubmit={insert}>
      <label htmlFor="quick-vocabulary-input">Mỗi dòng một từ hoặc cụm từ tiếng Anh</label>
      <textarea id="quick-vocabulary-input" lang="en" value={text} disabled={disabled} rows={4} placeholder={'red\nlight blue\nyellow'}
        onChange={event => { setText(event.target.value); setResult(null) }} />
      {text.trim() && <p className="study-room-hint">Có thể thêm {preview.words.length} thẻ{preview.duplicates.length > 0 ? ` · ${preview.duplicates.length} từ trùng` : ''}{preview.tooLong + preview.overCapacity > 0 ? ` · ${preview.tooLong + preview.overCapacity} dòng vượt giới hạn` : ''}.</p>}
      <button className="button secondary" disabled={disabled || !text.trim() || cards.length >= maxLessonCards}>
        <Icon name="plus" /> Thêm các thẻ
      </button>
      {result && <div className="quick-word-result" role="status">
        <p>{result.words.length ? `Đã thêm ${result.words.length} thẻ.` : 'Chưa thêm thẻ nào.'}</p>
        {result.duplicates.length > 0 && <p>Từ trùng đã bỏ qua gồm {result.duplicates.join(', ')}.</p>}
        {result.tooLong > 0 && <p>Đã bỏ qua {result.tooLong} dòng dài hơn 100 ký tự.</p>}
        {result.overCapacity > 0 && <p>Đã bỏ qua {result.overCapacity} dòng vì bài chỉ chứa tối đa {maxLessonCards} thẻ.</p>}
      </div>}
    </form>
  </>
}

function LessonPreview({ preview, title, back, openRoom, busy, roomBlocked, dirty, error }) {
  return <>
    <div className="page-heading lesson-editor-heading"><h1>Xem trước</h1>
      <button type="button" className="button quiet" disabled={busy} onClick={back}>Quay lại soạn bài</button>
    </div>
    <LessonPreviewGame preview={preview} title={title} busy={busy} />
    {error && <p className="error" role="alert">{error}</p>}
    <div className="create-actions preview-actions">
      <button className="button primary" disabled={busy || roomBlocked} onClick={openRoom}>
        {busy ? 'Đang mở phòng…' : dirty ? 'Lưu và tạo phòng' : 'Tạo phòng'} <Icon name="arrow" />
      </button>
    </div>
  </>
}

export function LessonPreviewGame({ preview, title, busy }) {
  const [selection, setSelection] = useState(null)
  const [starEarned, setStarEarned] = useState(false)
  const revealed = Boolean(selection)
  const { mode } = preview
  const view = {
    ...preview, selection, correct: selection ? selection === preview.answer : null,
    spokenPrompt: mode === 'LISTEN_PICTURE' ? preview.prompt : null,
    room: { mode, totalRounds: preview.totalRounds, stars: Number(starEarned), lettersSettings: preview.lettersSettings,
      state: revealed ? 'ROUND_REVEALED' : 'ROUND_OPEN', showReadingPrompt: true },
  }
  return <>
    <div className="preview-instructions">
      {preview.usingDefaultImages && <small role="status">Đang sử dụng ảnh kiểm thử</small>}
      <strong>{title}</strong>
    </div>
    {mode === 'WORD_RACE' ? <div className="wr-live wr-lesson-sample">
      <p><strong>{raceTypes[preview.raceType ?? 'PICTURE_WORD']}</strong> · {preview.totalRounds} câu trong lượt</p>
      <RaceQuestion key={preview.round.attemptId} type={preview.raceType ?? 'PICTURE_WORD'} round={preview.round}
        imageRoot={imageRoot} teacherPrompt={preview.raceType === 'LISTEN_PICTURE' ? preview.prompt : undefined}
        selected={selection} answer={preview.answer} revealed={revealed}
        revealedText={preview.raceType === 'SENTENCE_FRAME' ? preview.answerPrompt : preview.answerWord} choose={setSelection} />
    </div> : mode === 'SENTENCE_FRAME' ? <SentencePreview key={preview.round.attemptId} preview={preview} />
      : mode === 'LUCKY_WHEEL' ? <LuckyWheelRound key={preview.round.attemptId} view={view} imageRoot={imageRoot} readOnly />
      : mode === 'GUESS_PICTURE' ? <MysteryPreview key={preview.round.attemptId} preview={preview} />
      : mode === 'MISSING_LETTERS' ? <MissingLettersPreview key={preview.round.attemptId} view={view} />
      : <RoundGame view={view} onSpoken={() => {
      setSelection(preview.answer)
      setStarEarned(true)
    }} choose={choice => {
      setSelection(choice)
      if (choice === preview.answer) setStarEarned(true)
    }} />}
    {revealed && <button type="button" className="button secondary" disabled={busy} onClick={() => setSelection(null)}>Thử lại</button>}
  </>
}
