import React, { useEffect, useRef, useState } from 'react'
import { animalArt, animalNames, Icon } from './art.jsx'
import { ExcelImport } from './excel-import.jsx'
import { Picture, RoundGame, vocabularyModes } from './play.jsx'
import { fetchJson, maxDisplayName, messageFor } from './room.js'
import { draftChecklist, gameReadiness, lessonGameGroups, lessonGamePreference, lessonRoomDefaults,
  maxLessonCards, quickWords, rememberLessonGame } from './lesson.js'

const endpoint = '/api/lessons'
const imageRoot = endpoint + '/images/'
const emptyDraft = { name: '', note: '', cards: [] }
const emptyCard = { word: '', meaning: '', picture: null, readPrompt: '' }
const emojis = ['☀️', '🌧️', '☁️', '🌈', '🌙', '⭐', '🟥', '🟦', '🟨', '🟩', '🟪', '🍎', '🍌', '🍊', '🍇', '🥕', '🚗', '🚲', '📚', '👟', '🐱', '🐶']
const pictures = [
  ...emojis.map(value => ({ label: value, picture: { kind: 'EMOJI', value } })),
  ...Object.entries(animalArt).map(([animal, value]) => ({ label: animalNames[animal], picture: { kind: 'ANIMAL', value } })),
]

const teacherNameKey = 'little-english-quest.teacherName'
const preferredTeacherName = () => sessionStorage.getItem(teacherNameKey) ?? ''

function TeacherNameField({ value, setValue, disabled }) {
  return <label className="teacher-name-field">Tên giáo viên
    <input type="text" required maxLength={maxDisplayName} placeholder="Ví dụ Mai" autoComplete="nickname"
      disabled={disabled} value={value} onChange={event => setValue(event.target.value)} />
  </label>
}

export function RoomOptionFields({ options, setOption, disabled, mode }) {
  return <fieldset className="room-play-options" disabled={disabled}>
    <legend>Trước khi chơi</legend>
    <label>
      <input type="checkbox" checked={options.introduceWords} onChange={event => setOption('introduceWords', event.target.checked)} />
      Giới thiệu từ trước khi chơi
    </label>
    {mode !== 'RELAY' && <label>
      <input type="checkbox" checked={options.autoReview} onChange={event => setOption('autoReview', event.target.checked)} />
      Tự chèn vòng ôn
    </label>}
  </fieldset>
}

function TeacherNameDialog({ dialogRef, needsCode, onCreate, options, setOption, mode }) {
  const [teacherName, setTeacherName] = useState(preferredTeacherName)
  const [accessCode, setAccessCode] = useState('')
  return <dialog ref={dialogRef} className="close-room-dialog host-name-dialog" aria-labelledby="host-name-title">
    <form onSubmit={event => {
      event.preventDefault()
      const name = teacherName.trim()
      if (!name) return
      sessionStorage.setItem(teacherNameKey, name)
      dialogRef.current.close()
      onCreate(name, accessCode)
      setAccessCode('')
    }}>
      <h2 id="host-name-title">Đặt tên giáo viên</h2>
      <TeacherNameField value={teacherName} setValue={setTeacherName} />
      {needsCode && <label className="teacher-name-field">Mã giáo viên
        <input type="password" required autoComplete="off" value={accessCode}
          onChange={event => setAccessCode(event.target.value)} />
      </label>}
      <RoomOptionFields options={options} setOption={setOption} mode={mode} />
      <div className="create-actions">
        <button type="button" className="button secondary" onClick={() => dialogRef.current.close()}>Hủy</button>
        <button className="button primary" disabled={!teacherName.trim()}>Tạo phòng <Icon name="arrow" /></button>
      </div>
    </form>
  </dialog>
}

export function FarmRoomForm() {
  const hostDialog = useRef(null)
  const [needsCode, setNeedsCode] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [options, setOptions] = useState({ introduceWords: false, autoReview: false })

  async function prepareRoom() {
    setPending(true)
    setError('')
    try {
      const settings = await fetchJson('/api/teacher-settings')
      setNeedsCode(settings.requiresAccessCode && !settings.teacher)
      hostDialog.current.showModal()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setPending(false)
    }
  }

  async function createRoom(teacherName, accessCode) {
    setPending(true)
    setError('')
    try {
      const view = await fetchJson('/api/rooms', { accessCode, teacherName, ...options })
      location.assign('/teacher/' + view.room.code)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setPending(false)
    }
  }

  return <div className="farm-room-form">
    <button type="button" className="button quiet hero-button" disabled={pending} onClick={prepareRoom}>
      {pending ? 'Đang mở phòng…' : 'Bài chơi thử'}
    </button>
    <TeacherNameDialog dialogRef={hostDialog} needsCode={needsCode} onCreate={createRoom} options={options}
      setOption={(name, value) => setOptions(current => ({ ...current, [name]: value }))} />
    {error && <p className="error" role="alert">{error}</p>}
  </div>
}

export function TeacherLibrary({ lessonId }) {
  const [settings, setSettings] = useState(null)
  const [accessCode, setAccessCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetchJson('/api/teacher-settings', undefined, controller.signal).then(setSettings).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [])

  async function unlock(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await fetchJson('/api/teacher-session', { accessCode })
      setSettings(current => ({ ...current, teacher: true }))
      setAccessCode('')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <main className="shell room-content vocabulary-editor">
    {settings?.teacher ? (lessonId ? <OpenLesson id={lessonId} /> : <LibraryList />) : <>
      <div className="page-heading"><h1>Thư viện bài học</h1><a className="button quiet" href="/">Về trang chủ</a></div>
      {error && <p className="error" role="alert">{error}</p>}
      {!settings && !error && <p role="status">Đang mở thư viện…</p>}
      {settings && !settings.supportsLibrary && <p className="error" role="alert">{messageFor('VOCABULARY_UNAVAILABLE')}</p>}
      {settings?.child && <p className="error" role="alert">{messageFor('LIBRARY_TEACHER_ONLY')}</p>}
      {settings?.supportsLibrary && !settings.child && <form className="panel library-unlock" onSubmit={unlock}>
        <h2>Phiên giáo viên</h2>
        {settings.requiresAccessCode && <label className="access-code">Mã giáo viên
          <input type="password" required autoComplete="off" value={accessCode}
            onChange={event => setAccessCode(event.target.value)} />
        </label>}
        <button className="button primary" disabled={busy}>Mở thư viện <Icon name="arrow" /></button>
      </form>}
    </>}
  </main>
}

function LibraryList() {
  const [lessons, setLessons] = useState(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const [roomFor, setRoomFor] = useState(null)
  const [importedDraft, setImportedDraft] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchJson(endpoint, undefined, controller.signal).then(setLessons).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [])

  async function change(operation, lesson) {
    if (working) return
    if (operation === 'delete' && !window.confirm('Xóa bài “' + (lesson.name || 'Bài chưa đặt tên') + '”?')) return
    setWorking(true)
    setError('')
    try {
      if (operation === 'delete') {
        await fetchJson(endpoint + '/' + lesson.id + '/delete', {})
        setLessons(current => current.filter(item => item.id !== lesson.id))
        setRoomFor(current => current === lesson.id ? null : current)
      } else {
        const created = operation === 'create'
          ? await fetchJson(endpoint, emptyDraft)
          : await fetchJson(endpoint + '/' + lesson.id + '/duplicate', {})
        if (operation === 'duplicate') rememberLessonGame(created.id, lessonGamePreference(lesson.id))
        location.assign('/lessons/' + created.id)
      }
    } catch (failure) {
      setError(failure.message)
    } finally {
      setWorking(false)
    }
  }

  async function createRoom(lesson, settings) {
    if (working) return
    setWorking(true)
    setError('')
    try {
      const view = await fetchJson(endpoint + '/' + lesson.id + '/rooms', settings)
      location.assign('/teacher/' + view.room.code)
    } catch (failure) {
      if (failure.issues?.length) {
        const query = new URLSearchParams({ mode: settings.mode, choices: String(settings.choiceCount), check: '1',
          intro: settings.introduceWords ? '1' : '0', review: settings.autoReview ? '1' : '0' })
        location.assign('/lessons/' + lesson.id + '?' + query)
        return
      }
      setError(failure.message)
    } finally {
      setWorking(false)
    }
  }

  if (importedDraft) return <LessonEditor lesson={importedDraft} />

  return <>
    <div className="page-heading library-heading">
      <h1>Thư viện bài học</h1>
      <div className="create-actions">
        <ExcelImport cards={emptyDraft.cards} disabled={working} onImport={(cards, name) => {
          setImportedDraft({ draft: { ...emptyDraft, name, cards } })
          window.scrollTo(0, 0)
        }} />
        <button type="button" className={'button ' + (roomFor ? 'secondary' : 'primary')} disabled={working} onClick={() => change('create')}>
          <Icon name="plus" /> Bài học mới
        </button>
      </div>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {!lessons && !error && <p role="status">Đang tải bài học…</p>}
    {lessons?.length === 0 && <section className="panel library-empty">
      <span className="step-icon mint"><Icon name="book" size={24} /></span>
      <p>Bắt đầu bằng một bài học mới.</p>
    </section>}
    <ul className="lesson-list">{lessons?.map(lesson => <LibraryLesson key={lesson.id} lesson={lesson} busy={working}
      open={roomFor === lesson.id} onToggle={() => setRoomFor(roomFor === lesson.id ? null : lesson.id)}
      onChange={operation => change(operation, lesson)} openRoom={settings => createRoom(lesson, settings)} />)}</ul>
  </>
}

function LessonCover({ lessonId }) {
  const cover = useRef(null)
  const [picture, setPicture] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      fetchJson(endpoint + '/' + lessonId, undefined, controller.signal)
        .then(lesson => { if (!controller.signal.aborted) setPicture(lesson.draft.cards.find(card => card.picture)?.picture) })
        .catch(() => { /* Keep the default cover when the image information is unavailable. */ })
    }, { rootMargin: '160px' })
    observer.observe(cover.current)
    return () => { controller.abort(); observer.disconnect() }
  }, [lessonId])
  return <span ref={cover} className="lesson-cover" aria-hidden="true">
    {picture ? <Picture picture={picture} imageRoot={imageRoot} /> : <Icon name="book" size={27} />}
  </span>
}

function LibraryLesson({ lesson, busy, open, onToggle, onChange, openRoom }) {
  const [settings, setSettings] = useState(() => lessonGamePreference(lesson.id))
  const href = '/lessons/' + lesson.id
  const name = lesson.name || 'Bài chưa đặt tên'
  function updateSettings(fields) {
    const next = { ...settings, ...fields }
    setSettings(next)
    rememberLessonGame(lesson.id, next)
  }
  return <li className="panel lesson-list-item">
    <LessonCover lessonId={lesson.id} />
    <div className="lesson-list-copy">
      <a href={href} aria-label={'Mở bài ' + (lesson.name || 'chưa đặt tên')}><h2>{name}</h2></a>
      <p>{lesson.cardCount} thẻ{lesson.note ? ' · ' + lesson.note : ''}</p>
      <span className="lesson-mode-label"><Icon name={vocabularyModes[settings.mode].icon} size={16} /> {vocabularyModes[settings.mode].title}</span>
    </div>
    <div className="lesson-list-actions">
      <button type="button" className="button secondary lesson-room-launch" disabled={busy} aria-expanded={open}
        onClick={onToggle}>Tạo phòng <Icon name="arrow" size={17} /></button>
      <details className="lesson-menu">
        <summary className="button quiet" aria-label={'Thao tác bài ' + name}><Icon name="more" /></summary>
        <div className="lesson-menu-actions">
          <a className="button quiet" href={href}>Mở bài</a>
          <button type="button" className="button quiet" disabled={busy} onClick={() => onChange('duplicate')}>Nhân bản</button>
          <button type="button" className="button quiet danger-action" disabled={busy} onClick={() => onChange('delete')}>Xóa</button>
        </div>
      </details>
    </div>
    {open && <QuickRoom busy={busy} cardCount={lesson.cardCount} settings={settings} updateSettings={updateSettings} openRoom={openRoom} />}
  </li>
}

function QuickRoom({ busy, openRoom, cardCount, settings, updateSettings }) {
  const { mode, choiceCount } = settings
  const fixedCount = vocabularyModes[mode].fixedChoiceCount
  const [teacherName, setTeacherName] = useState(preferredTeacherName)
  const [options, setOptions] = useState(() => lessonRoomDefaults(cardCount))
  return <form className="quick-room" onSubmit={event => {
    event.preventDefault()
    const name = teacherName.trim()
    if (!name || busy) return
    sessionStorage.setItem(teacherNameKey, name)
    openRoom({ mode, choiceCount: fixedCount ?? choiceCount, teacherName: name, ...options })
  }}>
    <TeacherNameField value={teacherName} setValue={setTeacherName} disabled={busy} />
    <label>Kiểu chơi
      <select value={mode} disabled={busy} onChange={event => updateSettings({ mode: event.target.value })}>
        {Object.entries(vocabularyModes).map(([key, game]) => <option key={key} value={key}>{game.title}</option>)}
      </select>
    </label>
    <label>Phương án mỗi vòng
      <select value={fixedCount ?? choiceCount} disabled={busy || fixedCount != null}
        onChange={event => updateSettings({ choiceCount: Number(event.target.value) })}>
        {fixedCount === 0 ? <option value={0}>Cô đánh giá từng bé</option> : <>
          <option value={2}>2 phương án</option><option value={3}>3 phương án</option>
        </>}
      </select>
    </label>
    {mode === 'RELAY' && <p>{vocabularyModes.RELAY.help}</p>}
    <RoomOptionFields options={options} disabled={busy} mode={mode}
      setOption={(name, value) => setOptions(current => ({ ...current, [name]: value }))} />
    <button className="button primary" disabled={busy || !teacherName.trim()}>
      {busy ? 'Đang mở phòng…' : 'Mở phòng'} <Icon name="arrow" />
    </button>
  </form>
}

function OpenLesson({ id }) {
  const [lesson, setLesson] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetchJson(endpoint + '/' + id, undefined, controller.signal).then(setLesson).catch(failure => {
      if (!controller.signal.aborted) setError(failure.message)
    })
    return () => controller.abort()
  }, [id])

  if (lesson) return <LessonEditor lesson={lesson} />
  return <div className="lesson-loading">
    <a className="button quiet" href="/lessons">Về thư viện</a>
    {error ? <p className="error" role="alert">{error}</p> : <p role="status">Đang tải bài học…</p>}
  </div>
}

function FieldError({ error, id }) {
  return error && <p id={id} className="field-error">{messageFor(error.code)}</p>
}

function cardLabel(card, index) {
  const word = card?.word?.trim()
  return word ? `Thẻ “${word}”` : `Thẻ ${index + 1}`
}

function lessonIssueMessage(failure, cards) {
  const issue = failure.issues?.[0]
  if (issue?.cardIndex == null) return failure.message
  const label = cardLabel(cards[issue.cardIndex], issue.cardIndex)
  return issue.code === 'REQUIRED_PICTURE' ? label + ' chưa có hình.' : label + '. ' + messageFor(issue.code)
}

function PictureEditor({ picture, change, transfer, issue, fieldId, label }) {
  const fileInput = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [picker, setPicker] = useState(false)

  function pick(next) {
    setError('')
    setPicker(false)
    change(next)
  }

  async function upload(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setUploading(true)
    setError('')
    transfer(1)
    try {
      const body = new FormData()
      body.append('image', file)
      pick(await fetchJson(endpoint + '/images', body))
    } catch (failure) {
      setError(label + '. ' + failure.message)
    } finally {
      transfer(-1)
      setUploading(false)
    }
  }

  return <div className="card-picture-field" id={fieldId} tabIndex={-1} aria-invalid={Boolean(issue)}
    aria-describedby={issue ? fieldId + '-error' : undefined}>
    <span className="field-label">Hình minh họa</span>
    <div className="picture-editor">
      <div className="picture-thumbnail">
        {picture ? <Picture picture={picture} imageRoot={imageRoot} label="Hình minh họa của thẻ" /> : <Icon name="image" size={28} />}
      </div>
      <div className="picture-actions">
        <button type="button" className="button secondary" aria-expanded={picker} disabled={uploading}
          onClick={() => setPicker(!picker)}>{picture ? 'Đổi hình có sẵn' : 'Chọn hình có sẵn'}</button>
        <input ref={fileInput} hidden type="file" accept="image/jpeg,image/png,image/webp"
          aria-label="Chọn tệp ảnh" onChange={upload} />
        <button type="button" className="button secondary" disabled={uploading} onClick={() => fileInput.current.click()}>
          {uploading ? 'Đang tải ảnh…' : 'Tải ảnh lên'}
        </button>
        {picture && <button type="button" className="button quiet" disabled={uploading} onClick={() => pick(null)}>Gỡ hình</button>}
      </div>
    </div>
    {picker && <div className="picture-palette" role="group" aria-label="Hình có sẵn">
      {pictures.map(({ label, picture: option }) => <button key={option.value} type="button" className="button secondary"
        aria-label={'Chọn hình ' + label} aria-pressed={picture?.value === option.value && picture?.kind === option.kind}
        onClick={() => pick(option)}><Picture picture={option} imageRoot={imageRoot} /></button>)}
    </div>}
    {error && <p className="field-error" role="alert">{error}</p>}
    <FieldError error={issue} id={fieldId + '-error'} />
  </div>
}

function CardEditor({ card, index, total, mode, change, move, remove, transfer, issue }) {
  const detail = useRef(null)
  const meaningIssue = issue(index, 'meaning')
  const promptIssue = issue(index, 'readPrompt')
  const needsDetail = Boolean(meaningIssue || promptIssue)
  const sentenceFrame = mode === 'SENTENCE_FRAME'
  useEffect(() => {
    if (needsDetail) detail.current.open = true
  }, [needsDetail])
  const missing = [
    !card.word.trim() && 'Thiếu từ tiếng Anh',
    mode === 'MEANING_WORD' && !card.meaning.trim() && 'Thiếu nghĩa tiếng Việt',
    sentenceFrame && !(card.readPrompt ?? '').includes('___') && 'Thiếu câu có chỗ trống',
    !sentenceFrame && mode !== 'MEANING_WORD' && !card.picture && 'Thiếu hình',
  ].filter(Boolean)
  const fields = [
    ['word', 'Từ hoặc cụm từ tiếng Anh', 100, 'rainy'],
    ['meaning', 'Nghĩa tiếng Việt', 160, 'Có mưa'],
    ['readPrompt', sentenceFrame ? 'Câu có chỗ trống ___' : 'Câu đọc qua Meet', 240,
      sentenceFrame ? 'I see a ___.' : 'It is rainy today.'],
  ]
  function textField([field, label, maxLength, placeholder]) {
    const problem = issue(index, field)
    const inputId = 'card-' + card.key + '-' + field
    const optional = field !== 'word' && !(sentenceFrame && field === 'readPrompt')
    return <div className={'card-text-field ' + field} key={field}>
      <label htmlFor={inputId}>{label}{optional && <span className="optional"> (tùy chọn)</span>}</label>
      <input id={inputId} lang={field === 'meaning' ? 'vi' : 'en'} maxLength={maxLength}
        placeholder={placeholder} value={card[field]} aria-invalid={Boolean(problem)}
        aria-describedby={problem ? inputId + '-error' : undefined}
        onChange={event => change(field, event.target.value)} />
      <FieldError error={problem} id={inputId + '-error'} />
    </div>
  }

  return <li className="lesson-card">
    <div className="lesson-card-heading">
      <h3>Thẻ {index + 1}</h3>
      <div className="card-order">
        <button type="button" className="button secondary" aria-label={'Đưa thẻ ' + (index + 1) + ' lên'}
          disabled={index === 0} onClick={() => move(index, -1)}><Icon name="up" /></button>
        <button type="button" className="button secondary" aria-label={'Đưa thẻ ' + (index + 1) + ' xuống'}
          disabled={index === total - 1} onClick={() => move(index, 1)}><Icon name="down" /></button>
        <button type="button" className="button quiet" aria-label={'Xóa thẻ ' + (index + 1)}
          onClick={remove}><Icon name="close" /></button>
      </div>
    </div>
    <div className="card-summary">
      <div>{textField(fields[0])}
        {missing.length > 0 && <p className="card-missing"><Icon name="wait" size={16} />{missing.join(' · ')}</p>}
      </div>
      <PictureEditor picture={card.picture} change={picture => change('picture', picture)} transfer={transfer}
        label={cardLabel(card, index)}
        issue={issue(index, 'picture')} fieldId={'card-' + card.key + '-picture'} />
    </div>
    <details ref={detail} className="card-extra">
      <summary>Nghĩa và câu đọc</summary>
      <div className="card-fields">{fields.slice(1).map(textField)}</div>
    </details>
  </li>
}

function GameSettings({ mode, setMode, choiceCount, setChoiceCount, checks }) {
  const fixedCount = vocabularyModes[mode].fixedChoiceCount
  return <section className="panel vocabulary-panel">
    <fieldset>
      <legend>Kiểu chơi</legend>
      <div className="game-groups">
        {lessonGameGroups.map(group => <section key={group.id} className="game-group" data-group={group.id} aria-labelledby={'game-group-' + group.id}>
          <h2 id={'game-group-' + group.id}>{group.label}</h2>
          <div className="game-grid">{group.modes.map(code => {
            const game = vocabularyModes[code]
            const { missing } = gameReadiness(code, choiceCount, checks)
            const requirements = code === 'RELAY' ? [...missing, messageFor('RELAY_NEEDS_PLAYERS')] : missing
            const description = 'game-help-' + code
            const issues = requirements.length ? 'game-requirement-' + code : null
            return <label key={code} className="game-choice" data-ready={!missing.length}>
              <input type="radio" name="game" checked={mode === code} onChange={() => setMode(code)}
                aria-label={game.title} aria-describedby={issues ? description + ' ' + issues : description} />
              <span className="step-icon"><Icon name={game.icon} size={23} /></span>
              <strong>{game.title}</strong>
              <span id={description} className="game-help">{game.help}</span>
              {issues && <span id={issues} className="game-missing">
                <Icon name="wait" size={16} /> {requirements.join(' · ')}
              </span>}
            </label>
          })}</div>
        </section>)}
      </div>
    </fieldset>
    <fieldset className="choice-settings" disabled={fixedCount != null}>
      <legend>Phương án mỗi vòng</legend>
      {(fixedCount == null ? [2, 3] : [fixedCount]).map(count => <label key={count}>
        <input type="radio" name="choice-count" checked={(fixedCount ?? choiceCount) === count} onChange={() => setChoiceCount(count)} />
        {count === 0 ? 'Cô đánh giá từng bé' : `${count} phương án`}
      </label>)}
    </fieldset>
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
  const label = <span className="saved-status" role="status">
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

function LessonEditor({ lesson }) {
  const hostDialog = useRef(null)
  const [name, setName] = useState(lesson.draft.name)
  const [note, setNote] = useState(lesson.draft.note)
  const [cards, setCards] = useState(() => lesson.draft.cards.map((card, index) => ({ ...emptyCard, ...card, key: index })))
  const [initialSettings] = useState(() => {
    const query = new URLSearchParams(location.search)
    const mode = query.get('mode')
    const saved = lessonGamePreference(lesson.id)
    return {
      mode: Object.hasOwn(vocabularyModes, mode) ? mode : saved.mode,
      choiceCount: query.has('choices') ? query.get('choices') === '3' ? 3 : 2 : saved.choiceCount,
      check: query.get('check') === '1',
      introduceWords: query.has('intro') ? query.get('intro') === '1' : undefined,
      autoReview: query.has('review') ? query.get('review') === '1' : undefined,
    }
  })
  const [mode, setMode] = useState(initialSettings.mode)
  const [choiceCount, setChoiceCount] = useState(initialSettings.choiceCount)
  const [roomOverrides, setRoomOverrides] = useState({
    introduceWords: initialSettings.introduceWords, autoReview: initialSettings.autoReview,
  })
  const suggestedOptions = lessonRoomDefaults(cards.length)
  const roomOptions = {
    introduceWords: roomOverrides.introduceWords ?? suggestedOptions.introduceWords,
    autoReview: roomOverrides.autoReview ?? suggestedOptions.autoReview,
  }
  const [preview, setPreview] = useState(null)
  const [operation, setOperation] = useState(null)
  const [uploads, setUploads] = useState(0)
  const [issues, setIssues] = useState([])
  const [error, setError] = useState('')
  const draft = { name, note, cards: cards.map(({ key, ...card }) => card) }
  const draftKey = JSON.stringify(draft)
  const [savedKey, setSavedKey] = useState(lesson.id ? draftKey : null)
  const [lessonId, setLessonId] = useState(lesson.id)
  const dirty = savedKey !== draftKey
  const checks = draftChecklist(cards)
  const { minimum, missing } = gameReadiness(mode, choiceCount, checks)
  const pendingValidation = useRef(null)
  const nextKey = useRef(cards.length)
  const editorRef = useRef(null)
  const url = lessonId ? endpoint + '/' + lessonId : endpoint

  useEffect(() => {
    if (!initialSettings.check) return
    const controller = new AbortController()
    pendingValidation.current = controller
    fetchJson(endpoint + '/preview', {
      draft: lesson.draft, mode: initialSettings.mode, choiceCount: initialSettings.choiceCount,
    }, controller.signal).catch(failure => {
      if (!controller.signal.aborted) {
        setIssues(failure.issues ?? [])
        setError(lessonIssueMessage(failure, lesson.draft.cards))
      }
    })
    return () => controller.abort()
  }, [initialSettings, lesson])

  useEffect(() => {
    if (issues.length) {
      editorRef.current?.querySelector('[aria-invalid="true"], .field-error[tabindex]')?.focus()
    }
  }, [issues])

  function edited() {
    pendingValidation.current?.abort()
    setIssues([])
    setError('')
  }

  function addCard() {
    if (cards.length < maxLessonCards) appendCards([emptyCard])
  }

  function appendCards(imported) {
    const added = imported.map(card => ({ ...emptyCard, ...card, key: nextKey.current++ }))
    setCards(current => [...current, ...added])
    edited()
  }

  function changeCard(key, field, value) {
    setCards(current => current.map(card => card.key === key ? { ...card, [field]: value } : card))
    edited()
  }

  function moveCard(index, offset) {
    setCards(current => {
      const result = [...current]
      const [card] = result.splice(index, 1)
      result.splice(index + offset, 0, card)
      return result
    })
    edited()
  }

  function removeCard(key) {
    setCards(current => current.filter(card => card.key !== key))
    edited()
  }

  function issue(index, field) {
    return issues.find(item => (item.cardIndex ?? null) === index && item.field === field)
  }

  async function submit(operation, teacherName) {
    setOperation(operation)
    edited()
    const validation = operation === 'preview' || operation === 'check' ? new AbortController() : null
    if (validation) pendingValidation.current = validation
    const settings = { mode, choiceCount: vocabularyModes[mode].fixedChoiceCount ?? choiceCount }
    const play = { draft, ...settings }
    try {
      if (operation === 'save') {
        const saved = await fetchJson(url, draft)
        if (!lessonId) {
          rememberLessonGame(saved.id, { mode, choiceCount })
          setLessonId(saved.id)
          history.replaceState(null, '', '/lessons/' + saved.id)
        }
        setSavedKey(draftKey)
      } else if (validation) {
        const checked = await fetchJson(endpoint + '/preview', play, validation.signal)
        if (validation.signal.aborted) return
        if (operation === 'check') hostDialog.current.showModal()
        else {
          setPreview(checked)
          window.scrollTo(0, 0)
        }
      } else {
        let roomEndpoint = url + '/rooms'
        if (!lessonId) {
          const saved = await fetchJson(endpoint, draft)
          rememberLessonGame(saved.id, { mode, choiceCount })
          setLessonId(saved.id)
          setSavedKey(draftKey)
          history.replaceState(null, '', '/lessons/' + saved.id)
          roomEndpoint = endpoint + '/' + saved.id + '/rooms'
        }
        const view = await fetchJson(roomEndpoint, { ...(lessonId && dirty ? play : settings), teacherName, ...roomOptions })
        location.assign('/teacher/' + view.room.code)
      }
    } catch (failure) {
      if (validation?.signal.aborted) return
      if (failure.issues?.length) {
        setPreview(null)
        setIssues(failure.issues)
      }
      setError(lessonIssueMessage(failure, cards))
    } finally {
      if (pendingValidation.current === validation) pendingValidation.current = null
      setOperation(null)
    }
  }

  const openRoom = () => preview ? hostDialog.current.showModal() : submit('check')
  const nameDialog = <TeacherNameDialog dialogRef={hostDialog} mode={mode} onCreate={teacherName => submit('room', teacherName)}
    options={roomOptions} setOption={(option, value) => setRoomOverrides(current => ({ ...current, [option]: value }))} />
  if (preview) return <>
    {nameDialog}
    <LessonPreview preview={preview} title={name} busy={Boolean(operation)} dirty={dirty} error={error}
      back={() => { setPreview(null); edited() }} openRoom={openRoom} />
  </>

  const blocked = Boolean(operation) || uploads > 0
  const saving = operation === 'save' || (operation === 'room' && dirty)
  return <div ref={editorRef}>
    {nameDialog}
    <div className="page-heading lesson-editor-heading">
      <h1>Soạn bài</h1>
      <a className="button quiet" href="/lessons">Về thư viện</a>
    </div>
    <div className="vocabulary-form">
      <div className="editor-toolbar">
        <ReadinessChecklist checks={checks} minimum={minimum} lessonName={name}
          ready={Boolean(name.trim()) && missing.length === 0} sentenceFrame={mode === 'SENTENCE_FRAME'} dirty={dirty} saving={saving} />
        <div className="create-actions">
          <button type="button" className="button quiet" disabled={blocked} onClick={() => submit('save')}>Lưu bài</button>
          <button type="button" className="button secondary" disabled={blocked} onClick={() => submit('preview')}>
            <Icon name="eye" /> Xem trước
          </button>
          <button type="button" className="button primary" disabled={blocked} onClick={openRoom}>
            {operation === 'check' ? 'Đang kiểm tra bài…' : operation === 'room' ? 'Đang mở phòng…'
              : dirty ? 'Lưu và tạo phòng' : 'Tạo phòng'} <Icon name="arrow" />
          </button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <section className="panel vocabulary-panel lesson-details">
        <div>
          <label htmlFor="lesson-name">Tên bài</label>
          <input id="lesson-name" value={name} maxLength={100} placeholder="Weather"
            aria-invalid={Boolean(issue(null, 'name'))} aria-describedby={issue(null, 'name') ? 'name-error' : undefined}
            onChange={event => { setName(event.target.value); edited() }} />
          <FieldError error={issue(null, 'name')} id="name-error" />
        </div>
        <div>
          <label htmlFor="lesson-note">Chủ đề hoặc ghi chú <span className="optional">(tùy chọn)</span></label>
          <textarea id="lesson-note" value={note} maxLength={500} rows={2} placeholder="Ví dụ Ôn từ chỉ thời tiết"
            aria-invalid={Boolean(issue(null, 'note'))} aria-describedby={issue(null, 'note') ? 'note-error' : undefined}
            onChange={event => { setNote(event.target.value); edited() }} />
          <FieldError error={issue(null, 'note')} id="note-error" />
        </div>
      </section>
      <GameSettings mode={mode} choiceCount={choiceCount} checks={checks}
        setMode={value => { setMode(value); if (lessonId) rememberLessonGame(lessonId, { mode: value, choiceCount }); edited() }}
        setChoiceCount={value => { setChoiceCount(value); if (lessonId) rememberLessonGame(lessonId, { mode, choiceCount: value }); edited() }} />
      <section className="panel vocabulary-panel lesson-card-panel">
        <div className="lesson-section-heading">
          <h2>Thẻ từ vựng</h2><span>{cards.length} thẻ</span>
        </div>
        <QuickVocabulary cards={cards} appendCards={appendCards} />
        <ExcelImport cards={cards} disabled={blocked} onImport={appendCards} />
        {issue(null, 'cards') && <p className="field-error" tabIndex={-1}>{messageFor(issue(null, 'cards').code)}</p>}
        <ol className="lesson-cards">{cards.map((card, index) =>
          <CardEditor key={card.key} card={card} index={index} total={cards.length} mode={mode} issue={issue}
            change={(field, value) => changeCard(card.key, field, value)}
            move={moveCard} remove={() => removeCard(card.key)} transfer={offset => setUploads(count => count + offset)} />
        )}</ol>
        <button type="button" id="add-lesson-card" className="button secondary" disabled={cards.length >= maxLessonCards} onClick={addCard}>
          <Icon name="plus" /> Thêm thẻ
        </button>
      </section>
    </div>
  </div>
}

function QuickVocabulary({ cards, appendCards }) {
  const [text, setText] = useState('')
  const [result, setResult] = useState(null)

  function insert(event) {
    event.preventDefault()
    const parsed = quickWords(text, cards.map(card => card.word))
    setResult(parsed)
    if (parsed.words.length) {
      appendCards(parsed.words.map(word => ({ word })))
      setText('')
    }
  }

  return <details className="quick-vocabulary">
    <summary><Icon name="plus" /> Nhập nhanh từ vựng</summary>
    <form onSubmit={insert}>
      <label htmlFor="quick-vocabulary-input">Mỗi dòng một từ hoặc cụm từ tiếng Anh</label>
      <textarea id="quick-vocabulary-input" lang="en" value={text} rows={4} placeholder={'red\nlight blue\nyellow'}
        onChange={event => { setText(event.target.value); setResult(null) }} />
      <button className="button secondary" disabled={!text.trim() || cards.length >= maxLessonCards}>
        <Icon name="plus" /> Thêm các thẻ
      </button>
      {result && <div className="quick-word-result" role="status">
        <p>{result.words.length ? `Đã thêm ${result.words.length} thẻ.` : 'Chưa thêm thẻ nào.'}</p>
        {result.duplicates.length > 0 && <p>Từ trùng đã bỏ qua gồm {result.duplicates.join(', ')}.</p>}
        {result.tooLong > 0 && <p>Đã bỏ qua {result.tooLong} dòng dài hơn 100 ký tự.</p>}
        {result.overCapacity > 0 && <p>Đã bỏ qua {result.overCapacity} dòng vì bài chỉ chứa tối đa {maxLessonCards} thẻ.</p>}
      </div>}
    </form>
  </details>
}

function LessonPreview({ preview, title, back, openRoom, busy, dirty, error }) {
  const [selection, setSelection] = useState(null)
  const [starEarned, setStarEarned] = useState(false)
  const revealed = Boolean(selection)
  const relay = preview.mode === 'RELAY'
  const mode = relay ? 'LISTEN_PICTURE' : preview.mode
  const view = {
    ...preview, selection, correct: selection ? selection === preview.answer : null,
    spokenPrompt: mode === 'LISTEN_PICTURE' ? preview.prompt : null,
    room: { mode, totalRounds: preview.totalRounds, stars: Number(starEarned),
      state: revealed ? 'ROUND_REVEALED' : 'ROUND_OPEN', showReadingPrompt: true },
  }
  return <>
    <div className="page-heading lesson-editor-heading"><h1>Xem trước</h1>
      <button type="button" className="button quiet" disabled={busy} onClick={back}>Quay lại soạn bài</button>
    </div>
    <div className="preview-instructions">
      <strong>{title}</strong>
      {relay && <p>Xem trước bước tìm hình. Mở phòng với hai bé để thử cả bước trao lượt và đặt hình.</p>}
    </div>
    <RoundGame view={view} onSpoken={() => {
      setSelection(preview.answer)
      setStarEarned(true)
    }} choose={choice => {
      setSelection(choice)
      if (choice === preview.answer) setStarEarned(true)
    }} />
    {error && <p className="error" role="alert">{error}</p>}
    <div className="create-actions preview-actions">
      {revealed && <button className="button secondary" disabled={busy} onClick={() => setSelection(null)}>Thử lại</button>}
      <button className="button primary" disabled={busy} onClick={openRoom}>
        {busy ? 'Đang mở phòng…' : dirty ? 'Lưu và tạo phòng' : 'Tạo phòng'} <Icon name="arrow" />
      </button>
    </div>
  </>
}
