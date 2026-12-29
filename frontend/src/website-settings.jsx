import { base } from './base.js'
import React, { useEffect, useId, useRef, useState } from 'react'
import { LoadingState, PendingLabel } from './loading-state.jsx'
import { actionErrorMessage, fetchJson, generationOf, isPlayerName, isUnconfirmedMutation, isWebsiteSettings, maxDisplayName } from './room.js'
import { Icon } from './art.jsx'
import { CatalogStatus } from './catalog-ui.jsx'
import { ErrorBoundary } from './error-boundary.jsx'
import { defaultSound, useWebsiteBranding, websiteManageUrl } from './website.jsx'
import { PreviewBrand, ThemeSettings } from './theme-settings.jsx'
import { queryPath } from './navigation-routes.js'
import { go, restoreScroll, useNavigationGuard, useRouteUrl } from './navigation.js'
import { MascotSettingsPreview } from './mascot-preview.jsx'
import { playTap, useGameAudio } from './audio.jsx'
import { initialTeachingDefaults, saveTeachingDefaults, teachingDefaults } from './website-preferences.js'
import { useRaceMusic } from './word-race/race-audio.js'
import { BackupSettings } from './backup-settings.jsx'
import { WorkspaceCrumbs } from './workspace-navigation.jsx'

const tabs = {
  classroom: { title: 'Lớp học', icon: 'users', scope: 'Chỉ máy này', help: 'Điền sẵn khi cô mở phòng mới trên trình duyệt này.' },
  brand: { title: 'Thương hiệu', icon: 'heart', scope: 'Toàn website', help: 'Hiện ở trang chủ và đầu trang của cô và bé.' },
  appearance: { title: 'Giao diện', icon: 'palette', scope: 'Website và phòng mới', help: 'Phòng đang mở giữ giao diện cũ.' },
  sound: { title: 'Âm thanh', icon: 'speaker', scope: 'Phòng mới', help: 'Áp dụng cho máy của cô và bé. Bé không tự tắt được. Phòng đang mở giữ cài đặt cũ.' },
  backup: { title: 'Sao lưu', icon: 'archive' },
}
const resetGroups = { appearance: 'appearance', brand: 'identity', sound: 'sound' }
const settingsResponse = { expected: isWebsiteSettings }
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other)

function sections({ branding: { palette, name, welcome, logoId }, theme, reduceMotion, sound }) {
  return {
    classroom: teachingDefaults(),
    brand: { name, welcome, logoId: logoId ?? null },
    appearance: { theme, palette, reduceMotion: Boolean(reduceMotion) },
    sound: { ...defaultSound, ...sound },
  }
}

function fieldErrors({ classroom, brand }) {
  return {
    classroom: { teacherName: classroom.teacherName.trim() && !isPlayerName(classroom.teacherName.trim())
      ? 'Tên có ký tự không hiển thị được. Cô nhập lại tên nhé.' : null },
    brand: {
      name: brand.name.trim() ? null : 'Cô nhập tên website để lưu.',
      welcome: brand.welcome.trim() ? null : 'Cô nhập lời chào để lưu.',
    },
  }
}

export function WebsiteSettingsPage() {
  const { applySettings } = useWebsiteBranding()
  const [state, setState] = useState({})
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchJson(websiteManageUrl, undefined, controller.signal, undefined, settingsResponse).then(settings => {
      if (!controller.signal.aborted) setState({ settings })
    }).catch(error => {
      if (!controller.signal.aborted) setState({ error, recovery: error.code === 'BACKUP_RECOVERY_REQUIRED' })
    })
    return () => controller.abort()
  }, [attempt])

  useEffect(() => { if (state.settings) restoreScroll() }, [state.settings])
  return <>
    <div className="page-heading"><div><WorkspaceCrumbs current="Cài đặt website" /><h1>Cài đặt website</h1></div></div>
    {state.settings ? <ErrorBoundary editable><SettingsForm settings={state.settings} /></ErrorBoundary>
      : state.recovery ? <BackupSettings active onRecovered={settings => {
        applySettings(settings)
        setState({ settings })
      }} />
      : state.error ? <CatalogStatus page error={state.error} onRetry={() => { setState({}); retry(value => value + 1) }} />
        : <LoadingState variant="form">Đang tải cài đặt website…</LoadingState>}
  </>
}

function SettingsForm({ settings }) {
  const { applySettings } = useWebsiteBranding()
  const [saved, setSaved] = useState(() => sections(settings))
  const [generation, setGeneration] = useState(() => generationOf(settings))
  const [draft, setDraft] = useState(saved)
  const requestedTab = new URLSearchParams(useRouteUrl().split('?')[1]).get('tab')
  const tab = Object.hasOwn(tabs, requestedTab ?? '') ? requestedTab : 'appearance'
  const [operation, setOperation] = useState(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [unconfirmed, setUnconfirmed] = useState({})
  const [logoFile, setLogoFile] = useState(null)
  const busy = useRef(false)
  const fileInput = useRef(null)
  const changed = Object.keys(draft).filter(group => !same(draft[group], saved[group]))
  const dirty = changed.includes(tab)
  const errors = fieldErrors(draft)
  const invalid = Object.values(errors[tab] ?? {}).some(Boolean)
  const blocked = Boolean(operation)
  const needsCheck = unconfirmed[tab] || (tab === 'brand' && logoFile &&
    'Chưa xác nhận được lượt tải logo “' + logoFile.name + '”. Bản chỉnh sửa vẫn ở đây.')
  useNavigationGuard(changed.length > 0 || backupBusy || blocked || Boolean(logoFile))

  // The page stays mounted, so drafts in other sections survive a tab change.
  function openTab(id) {
    go(queryPath(base + '/website-settings', { tab: id === 'appearance' ? '' : id }), { replace: true, saved: true })
  }

  function edit(group, fields) {
    setDraft(current => ({ ...current, [group]: { ...current[group], ...fields } }))
    setNotice(null)
  }

  async function upload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || busy.current || logoFile) return
    busy.current = true
    const form = new FormData()
    form.set('image', file)
    setOperation('upload')
    setNotice(null)
    try {
      const { id } = await fetchJson(websiteManageUrl + '/logos', form, undefined, undefined, { expected: data => typeof data?.id === 'string' })
      edit('brand', { logoId: id })
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setLogoFile(file)
      else setNotice({ group: 'brand', error: actionErrorMessage(failure) })
    } finally {
      busy.current = false
      setOperation(null)
    }
  }

  async function persist(reset = false) {
    if (busy.current || needsCheck || (!reset && (!dirty || invalid))) return
    if (reset && !window.confirm('Khôi phục mặc định cho mục ' + tabs[tab].title + '?')) return
    busy.current = true
    setOperation('save')
    setNotice(null)
    try {
      let next
      if (tab === 'classroom') {
        const { teacherName, oneToOne } = reset ? initialTeachingDefaults : draft.classroom
        saveTeachingDefaults({ teacherName: teacherName.trim(), oneToOne })
        next = { classroom: teachingDefaults() }
      } else {
        const { name, welcome, logoId } = draft.brand
        const [path, body] = reset ? ['/reset', { group: resetGroups[tab] }]
          : tab === 'brand' ? ['/details', { name: name.trim(), welcome: welcome.trim(), logoId }]
            : ['/' + tab, draft[tab]]
        const result = await fetchJson(websiteManageUrl + path, body, undefined, generation, settingsResponse)
        applySettings(result)
        next = sections(result)
      }
      setSaved(current => ({ ...current, ...next }))
      setDraft(current => ({ ...current, ...Object.fromEntries(Object.entries(next).filter(([group]) =>
        group === tab || !changed.includes(group))) }))
      setNotice({ group: tab, status: reset ? 'Đã khôi phục mặc định' : 'Đã lưu thay đổi' })
    } catch (failure) {
      if (isUnconfirmedMutation(failure) || failure.code === 'STORAGE_GENERATION_CONFLICT') {
        setUnconfirmed(current => ({ ...current, [tab]: actionErrorMessage(failure) }))
      } else setNotice({ group: tab, error: tab === 'classroom'
        ? 'Trình duyệt này không cho lưu cài đặt. Cô kiểm tra chế độ ẩn danh rồi thử lại.' : actionErrorMessage(failure) })
    } finally {
      busy.current = false
      setOperation(null)
    }
  }

  // After an unclear answer, read what the server really holds before allowing another save.
  async function recheck() {
    if (busy.current) return
    busy.current = true
    setOperation('check')
    try {
      const current = await fetchJson(websiteManageUrl, undefined, undefined, undefined, settingsResponse)
      const next = sections(current)
      applySettings(current)
      setGeneration(generationOf(current))
      setSaved(next)
      setDraft(edits => Object.fromEntries(Object.entries(next).map(([group, value]) =>
        [group, changed.includes(group) ? edits[group] : value])))
      setUnconfirmed({})
      setLogoFile(null)
      setNotice({ group: tab, status: logoFile ? 'Logo chưa được đổi. Cô có thể tải lại.'
        : same(draft[tab], next[tab]) ? 'Đã lưu thay đổi' : 'Thay đổi chưa được lưu. Cô có thể lưu lại.' })
    } catch (failure) {
      setNotice({ group: tab, error: actionErrorMessage(failure) })
    } finally {
      busy.current = false
      setOperation(null)
    }
  }

  function cancel() {
    setDraft(current => ({ ...current, [tab]: saved[tab] }))
    setNotice(null)
  }

  const logo = draft.brand.logoId ? websiteManageUrl + '/logos/' + draft.brand.logoId : null
  const currentNotice = notice?.group === tab ? notice : null
  const panel = id => ({ role: 'tabpanel', id: 'website-panel-' + id, 'aria-labelledby': 'website-tab-' + id, hidden: tab !== id })

  return <div className="website-settings ui-panel">
    <div className="website-tabs" role="tablist" aria-label="Danh mục cài đặt" onKeyDown={event => {
      if (blocked || backupBusy || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const keys = Object.keys(tabs)
      const step = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1
      const next = event.key === 'Home' ? keys[0] : event.key === 'End' ? keys.at(-1)
        : keys[(keys.indexOf(tab) + step + keys.length) % keys.length]
      openTab(next)
      event.currentTarget.querySelector('#website-tab-' + next).focus()
    }}>
      {Object.entries(tabs).map(([id, { title, icon }]) =>
        <button key={id} type="button" role="tab" id={'website-tab-' + id} aria-controls={'website-panel-' + id}
          disabled={blocked || backupBusy}
          aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} className={'button ' + (tab === id ? 'secondary' : 'quiet')}
          onClick={() => openTab(id)}><Icon name={icon} size={20} /><span>{title}</span>
          {changed.includes(id) && <span className="settings-dirty-dot" aria-hidden="true" />}</button>)}
    </div>
    <div className="website-settings-content">
    <section {...panel('classroom')}>
      <div className="website-section website-fields">
        <SectionHeading group="classroom" />
        <SettingField label="Tên giáo viên mặc định" error={errors.classroom.teacherName} maxLength={maxDisplayName}
          value={draft.classroom.teacherName} disabled={blocked} onChange={teacherName => edit('classroom', { teacherName })} />
        <label>Hình thức dạy mặc định<select value={String(draft.classroom.oneToOne)} disabled={blocked}
          onChange={event => edit('classroom', { oneToOne: event.target.value === 'true' })}>
          <option value="true">Một cô – một bé</option><option value="false">Lớp nhiều học sinh</option>
        </select></label>
      </div>
    </section>
    <section {...panel('brand')}>
      <div className="website-section">
        <SectionHeading group="brand" />
        <div className="website-brand-grid">
          <div className="website-fields">
            <SettingField label="Tên website" error={errors.brand.name} maxLength={64} required
              value={draft.brand.name} disabled={blocked} onChange={name => edit('brand', { name })} />
            <SettingField label="Lời chào ở trang chủ" error={errors.brand.welcome} maxLength={110} required
              value={draft.brand.welcome} disabled={blocked} onChange={welcome => edit('brand', { welcome })} />
            <div className="website-settings-actions">
              <input ref={fileInput} hidden aria-label="Logo website" type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} />
              <button type="button" className="button secondary" disabled={blocked || Boolean(logoFile)} onClick={() => fileInput.current.click()}>Thay đổi logo</button>
              {draft.brand.logoId && <button type="button" className="button quiet" disabled={blocked}
                onClick={() => edit('brand', { logoId: null })}>Dùng logo mặc định</button>}
            </div>
          </div>
          <div>
            <h3>Xem trước nhận diện</h3>
            <div className="website-preview" data-website-palette={draft.appearance.palette}>
              <PreviewBrand name={draft.brand.name} logo={logo} />
              <strong>{draft.brand.welcome}</strong>
            </div>
          </div>
        </div>
      </div>
      {tab === 'brand' && <MascotSettingsPreview palette={draft.appearance.palette} reduceMotion={draft.appearance.reduceMotion} />}
    </section>
    <section {...panel('appearance')}>
      <div className="website-section">
        <SectionHeading group="appearance" />
        <ThemeSettings saved={saved.appearance} look={draft.appearance} identity={draft.brand} logo={logo}
          blocked={blocked} onChange={fields => edit('appearance', fields)} />
      </div>
    </section>
    <section {...panel('sound')}>
      <div className="website-section">
        <SectionHeading group="sound" />
        {tab === 'sound' && <SoundSettings sound={draft.sound} blocked={blocked} onChange={fields => edit('sound', fields)} />}
      </div>
    </section>
    <div {...panel('backup')}>
      <BackupSettings active={tab === 'backup'} onBusy={setBackupBusy} onRestored={result => {
        setGeneration(result.generation ?? generationOf(result.settings))
        applySettings(result.settings)
        const restored = sections(result.settings)
        setSaved(restored)
        setDraft(restored)
        setUnconfirmed({})
        setNotice(null)
      }} />
    </div>
    </div>
    {tab !== 'backup' && <div className="website-settings-footer" data-dirty={dirty || undefined}>
      {currentNotice?.error && <p className="error" role="alert">{currentNotice.error}</p>}
      {needsCheck && <div className="ui-feedback website-recheck" data-tone="warning" role="alert"><span>{needsCheck}</span>
        <button type="button" className="button secondary" disabled={blocked} onClick={recheck}>
          <PendingLabel pending={operation === 'check'} label="Đang kiểm tra…">Kiểm tra lại</PendingLabel></button>
      </div>}
      <div className="website-settings-actions">
        <button type="button" className="button primary" disabled={blocked || Boolean(needsCheck) || !dirty || invalid} onClick={() => persist()}><PendingLabel pending={operation === 'save'} label="Đang lưu…">Lưu thay đổi</PendingLabel></button>
        <button type="button" className="button secondary" disabled={blocked || !dirty} onClick={cancel}>Hủy thay đổi</button>
        <span role="status" data-micro-success={!operation && !dirty && Boolean(currentNotice?.status) || undefined}>{
          operation === 'upload' ? 'Đang tải logo…' : operation === 'check' ? 'Đang kiểm tra…' : operation ? 'Đang lưu…'
            : currentNotice?.status ?? (dirty ? 'Chưa lưu' : null)}</span>
        <button type="button" className="button quiet website-reset" disabled={blocked || Boolean(needsCheck)}
          onClick={() => persist(true)}>Khôi phục mặc định: {tabs[tab].title}</button>
      </div>
    </div>}
  </div>
}

function SectionHeading({ group }) {
  const { title, scope, help } = tabs[group]
  return <div className="website-section-heading">
    <h2>{title}</h2><span className="ui-badge" data-tone="info">{scope}</span><p>{help}</p>
  </div>
}

function SettingField({ label, error, onChange, ...input }) {
  const id = useId()
  return <div className="website-field">
    <label htmlFor={id}>{label}</label>
    <input {...input} id={id} aria-invalid={Boolean(error)} aria-describedby={error ? id + '-error' : undefined}
      onChange={event => onChange(event.target.value)} />
    {error && <small id={id + '-error'} className="website-field-error" role="alert">{error}</small>}
  </div>
}

function SoundSettings({ sound, blocked, onChange }) {
  const { hear } = useGameAudio()
  const [result, setResult] = useState(null)
  const music = useRaceMusic({ enabled: true, manual: true, phase: 'driving' })
  const tone = (frequency, played) => playTap(frequency, outcome => setResult(outcome === 'played' ? played : outcome))

  return <div className="sound-settings">
    <div className="sound-row">
      <div><label className="website-check"><input type="checkbox" checked={sound.effects} disabled={blocked}
        onChange={event => onChange({ effects: event.target.checked })} /> Âm thanh vòng quay và phần thưởng</label>
        <p>Tiếng vòng quay, tiếng nhận sao và tiếng chạm tranh.</p></div>
      <div className="website-settings-actions">
        <button className="button secondary" type="button" onClick={() => tone(740, 'Đã phát hiệu ứng đúng.')}>Nghe thử hiệu ứng đúng</button>
        <button className="button secondary" type="button" onClick={() => tone(330, 'Đã phát hiệu ứng sai.')}>Nghe thử hiệu ứng sai</button>
      </div>
    </div>
    <div className="sound-row">
      <div><label className="website-check"><input type="checkbox" checked={sound.music} disabled={blocked}
        onChange={event => onChange({ music: event.target.checked })} /> Nhạc nền trò chơi</label>
        <p>Phát trên máy của bé trong trò đua xe và phiêu lưu.</p></div>
      <div className="website-settings-actions">
        <button className="button secondary" type="button" aria-pressed={music.requested} onClick={music.toggle}>
          {music.requested ? 'Dừng nhạc nền' : 'Nghe thử nhạc nền'}</button>
      </div>
    </div>
    <div className="sound-row">
      <div><label className="website-reward-motion">Hiệu ứng phần thưởng <select value={sound.rewardMotion} disabled={blocked}
        onChange={event => onChange({ rewardMotion: event.target.value })}>
        <option value="FULL">Đầy đủ</option><option value="LIGHT">Nhẹ</option><option value="OFF">Tắt animation</option>
      </select></label></div>
    </div>
    <div className="sound-row">
      <div><strong>Giọng đọc tiếng Anh</strong><p>Luôn bật để bé nghe từ vựng. Giọng đọc tùy theo từng máy.</p></div>
      <div className="website-settings-actions">
        <button className="button secondary" type="button" onClick={() => {
          setResult(null)
          hear('Hello', outcome => setResult(outcome === 'ended' ? 'Đã phát âm Hello.' : outcome))
        }}>Phát âm thử Hello</button>
      </div>
    </div>
    {(music.unavailable || result) && <p role="status">{music.unavailable ? 'Chưa phát được nhạc nền. Cô thử lại sau.'
      : { blocked: 'Bấm để bật âm thanh rồi thử lại.', unsupported: 'Trình duyệt không hỗ trợ hiệu ứng âm thanh.',
        unavailable: 'Chưa phát được âm thanh. Cô kiểm tra giọng đọc tiếng Anh và thử lại.' }[result] ?? result}</p>}
  </div>
}
