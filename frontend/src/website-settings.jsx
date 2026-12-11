import React, { useEffect, useRef, useState } from 'react'
import { LoadingState, PendingLabel } from './loading-state.jsx'
import { actionErrorMessage, fetchJson, generationOf, isPlayerName, isUnconfirmedMutation, isWebsiteSettings, maxDisplayName, RequestError } from './room.js'
import { CatalogStatus } from './catalog-ui.jsx'
import { ErrorBoundary } from './error-boundary.jsx'
import { defaultBranding, useWebsiteBranding, websiteManageUrl } from './website.jsx'
import { PreviewBrand, ThemeSettings } from './theme-settings.jsx'
import { restoreScroll, useNavigationGuard } from './navigation.js'
import { MascotSettingsPreview } from './mascot-preview.jsx'
import { playTap, useGameAudio } from './audio.jsx'
import { gameMusicEnabled, rewardMotion, setGameMusic, setRewardMotion, saveTeachingDefaults, setWheelSound, teachingDefaults, wheelSoundEnabled } from './website-preferences.js'
import { BackupSettings } from './backup-settings.jsx'
import { WorkspaceCrumbs } from './workspace-navigation.jsx'

const tabs = { general: 'Tổng quan', appearance: 'Giao diện', identity: 'Cá nhân hóa', sound: 'Âm thanh', backup: 'Sao lưu & Khôi phục' }
const settingsResponse = { expected: isWebsiteSettings }

function sections({ branding: { palette, name, welcome, logoId }, theme, reduceMotion }) {
  return {
    appearance: { theme, palette, reduceMotion: Boolean(reduceMotion) },
    general: { name, ...teachingDefaults() },
    identity: { welcome, logoId: logoId ?? null },
    sound: { wheel: wheelSoundEnabled(), music: gameMusicEnabled(), rewardMotion: rewardMotion() },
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
  const { hear } = useGameAudio()
  const { applySettings } = useWebsiteBranding()
  const [saved, setSaved] = useState(() => sections(settings))
  const [generation, setGeneration] = useState(() => generationOf(settings))
  const [draft, setDraft] = useState(saved)
  const [tab, setTab] = useState('appearance')
  const [soundCheck, setSoundCheck] = useState(null)
  const [operation, setOperation] = useState(null)
  const [backupBusy, setBackupBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [unconfirmed, setUnconfirmed] = useState({})
  const [logoFile, setLogoFile] = useState(null)
  const busy = useRef(false)
  const fileInput = useRef(null)
  const changed = Object.keys(tabs).filter(group => JSON.stringify(draft[group]) !== JSON.stringify(saved[group]))
  const dirty = changed.includes(tab)
  const invalid = tab === 'general' ? !draft.general.name.trim() ||
    Boolean(draft.general.teacherName && !isPlayerName(draft.general.teacherName))
    : tab === 'identity' && !draft.identity.welcome.trim()
  useNavigationGuard(changed.length > 0 || backupBusy || Boolean(operation) || Boolean(logoFile))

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
      edit('identity', { logoId: id })
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) setLogoFile(file)
      else setNotice({ group: 'identity', error: actionErrorMessage(failure) })
    } finally {
      busy.current = false
      setOperation(null)
    }
  }

  async function persist(reset = false) {
    if (busy.current || unconfirmed[tab] || (!reset && (!dirty || invalid))) return
    if (reset && !window.confirm('Khôi phục mặc định cho mục ' + tabs[tab] + '?')) return
    busy.current = true
    setOperation('save')
    setNotice(null)
    let result
    try {
      if (tab === 'appearance') {
        result = await fetchJson(websiteManageUrl + (reset ? '/reset' : '/appearance'),
          reset ? { group: tab } : draft.appearance, undefined, generation, settingsResponse)
      } else if (tab === 'sound') {
        setWheelSound(reset || draft.sound.wheel)
        setGameMusic(reset || draft.sound.music)
        setRewardMotion(reset ? 'full' : draft.sound.rewardMotion)
      } else {
        const current = await fetchJson(websiteManageUrl, undefined, undefined, undefined, settingsResponse)
        if (generationOf(current) !== generation) throw new RequestError('STORAGE_GENERATION_CONFLICT')
        const { name, welcome, logoId } = current.branding
        const identity = { name, welcome, logoId }
        if (tab === 'general') {
          const next = reset ? { name: defaultBranding.name, teacherName: '', oneToOne: false } : draft.general
          if (next.name.trim() !== name) {
            result = await fetchJson(websiteManageUrl + '/details', { ...identity, name: next.name.trim() }, undefined, generation, settingsResponse)
          } else result = current
          if (reset || next.teacherName !== saved.general.teacherName || next.oneToOne !== saved.general.oneToOne) {
            saveTeachingDefaults({ teacherName: next.teacherName.trim(), oneToOne: next.oneToOne })
          }
        } else {
          result = await fetchJson(websiteManageUrl + '/details',
            { ...identity, ...(reset ? { welcome: defaultBranding.welcome, logoId: null } : draft.identity) }, undefined, generation, settingsResponse)
        }
      }
      if (result) applySettings(result)
      const next = result ? sections(result) : { ...saved, general: { ...saved.general, ...teachingDefaults() },
        sound: { wheel: wheelSoundEnabled(), music: gameMusicEnabled(), rewardMotion: rewardMotion() } }
      setSaved(next)
      setDraft(current => Object.fromEntries(Object.keys(tabs).map(group =>
        [group, group !== tab && changed.includes(group) ? current[group] : next[group]])))
      setNotice({ group: tab, status: reset ? 'Đã khôi phục mặc định' : 'Đã lưu thay đổi' })
    } catch (failure) {
      if (tab === 'general' && result) {
        applySettings(result)
        setSaved(previous => ({ ...previous, general: { ...previous.general, name: result.branding.name } }))
        setDraft(previous => ({ ...previous, general: { ...previous.general, name: result.branding.name } }))
      }
      if (isUnconfirmedMutation(failure) || failure.code === 'STORAGE_GENERATION_CONFLICT') {
        setUnconfirmed(current => ({ ...current, [tab]: actionErrorMessage(failure) }))
      } else setNotice({ group: tab, error: actionErrorMessage(failure) })
    } finally {
      busy.current = false
      setOperation(null)
    }
  }

  function cancel() {
    setDraft(current => ({ ...current, [tab]: saved[tab] }))
    setNotice(null)
  }

  const logo = draft.identity.logoId ? websiteManageUrl + '/logos/' + draft.identity.logoId : null
  const identity = { ...draft.identity, name: draft.general.name }
  const currentNotice = notice?.group === tab ? notice : null

  return <div className="website-settings ui-panel">
    <div className="website-tabs" role="tablist" aria-label="Danh mục cài đặt" onKeyDown={event => {
      if (operation || backupBusy || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const keys = Object.keys(tabs)
      const step = ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 1
      const next = event.key === 'Home' ? keys[0] : event.key === 'End' ? keys.at(-1)
        : keys[(keys.indexOf(tab) + step + keys.length) % keys.length]
      setTab(next)
      event.currentTarget.querySelector('#website-tab-' + next).focus()
    }}>
      {Object.entries(tabs).map(([id, title]) =>
        <button key={id} type="button" role="tab" id={'website-tab-' + id} aria-controls={'website-panel-' + id}
          disabled={Boolean(operation) || backupBusy}
          aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} className={'button ' + (tab === id ? 'secondary' : 'quiet')}
          onClick={() => setTab(id)}>{title}{changed.includes(id) && <span className="settings-dirty-dot" aria-hidden="true" />}</button>)}
    </div>
    <div className="website-settings-content">
    <section role="tabpanel" id="website-panel-general" aria-labelledby="website-tab-general" hidden={tab !== 'general'}>
      <div className="website-section website-fields">
        <h2>Tổng quan</h2>
        <label>Tên website<input required maxLength={64} value={draft.general.name} disabled={Boolean(operation)}
          onChange={event => edit('general', { name: event.target.value })} /></label>
        <label>Tên giáo viên mặc định<input maxLength={maxDisplayName} value={draft.general.teacherName} disabled={Boolean(operation)}
          onChange={event => edit('general', { teacherName: event.target.value })} /></label>
        <label>Hình thức dạy mặc định<select value={String(draft.general.oneToOne)} disabled={Boolean(operation)}
          onChange={event => edit('general', { oneToOne: event.target.value === 'true' })}>
          <option value="false">Lớp nhiều học sinh</option><option value="true">Một cô – một bé</option>
        </select></label>
        <p>Tên cô và hình thức dạy mặc định chỉ áp dụng cho phòng mới trên trình duyệt này.</p>
      </div>
    </section>
    <div role="tabpanel" id="website-panel-appearance" aria-labelledby="website-tab-appearance" hidden={tab !== 'appearance'}>
      <ThemeSettings saved={saved.appearance} look={draft.appearance} identity={identity} logo={logo}
        blocked={Boolean(operation)} onChange={fields => edit('appearance', fields)} />
    </div>
    <div role="tabpanel" id="website-panel-identity" aria-labelledby="website-tab-identity" hidden={tab !== 'identity'}>
        <fieldset className="website-section website-fieldset" disabled={Boolean(operation)}>
          <legend className="sr-only">Nhận diện website</legend>
          <div className="website-brand-grid">
            <div className="website-fields">
              <label>Lời chào ở trang chủ
                <input required maxLength={110} value={draft.identity.welcome}
                  onChange={event => edit('identity', { welcome: event.target.value })} />
              </label>
              <div className="website-settings-actions">
                <input ref={fileInput} hidden aria-label="Logo website" type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} />
                <button type="button" className="button secondary" disabled={Boolean(logoFile)} onClick={() => fileInput.current.click()}>Thay đổi logo</button>
                {draft.identity.logoId && <button type="button" className="button quiet"
                  onClick={() => edit('identity', { logoId: null })}>Dùng logo mặc định</button>}
              </div>
            </div>
            <div>
              <h3>Xem trước nhận diện</h3>
              <div className="website-preview" data-website-palette={draft.appearance.palette}>
                <PreviewBrand name={identity.name} logo={logo} />
                <strong>{draft.identity.welcome}</strong>
              </div>
            </div>
          </div>
        </fieldset>
      {tab === 'identity' && <MascotSettingsPreview palette={draft.appearance.palette} reduceMotion={draft.appearance.reduceMotion} />}
    </div>
    <section role="tabpanel" id="website-panel-sound" aria-labelledby="website-tab-sound" hidden={tab !== 'sound'}>
      <div className="website-section">
        <h2>Âm thanh</h2>
        <label className="website-check"><input type="checkbox" checked={draft.sound.wheel}
          disabled={Boolean(operation)} onChange={event => edit('sound', { wheel: event.target.checked })} /> Âm thanh vòng quay và phần thưởng</label>
        <p>Điều khiển tiếng vòng quay và tiếng nhận sao trên trình duyệt này. Nút phát âm từ vựng vẫn hoạt động riêng.</p>
        <label className="website-check"><input type="checkbox" checked={draft.sound.music}
          disabled={Boolean(operation)} onChange={event => edit('sound', { music: event.target.checked })} /> Nhạc nền trò chơi</label>
        <label className="website-reward-motion">Hiệu ứng phần thưởng <select value={draft.sound.rewardMotion}
          disabled={Boolean(operation)} onChange={event => edit('sound', { rewardMotion: event.target.value })}>
          <option value="full">Đầy đủ</option>
          <option value="light">Nhẹ</option>
          <option value="off">Tắt animation</option>
        </select></label>
        <small className="ui-help">Áp dụng trên trình duyệt này.</small>
        <div className="create-actions">
          <button className="button secondary" type="button" onClick={() => {
            setSoundCheck(null)
            hear("Hello", result => setSoundCheck(result === "ended" ? "Đã phát âm Hello." : result))
          }}>Phát âm thử Hello</button>
          <button className="button secondary" type="button" onClick={() => playTap(740, result => setSoundCheck(result === "played" ? "Đã phát hiệu ứng đúng." : result))}>Nghe thử hiệu ứng đúng</button>
          <button className="button secondary" type="button" onClick={() => playTap(330, result => setSoundCheck(result === "played" ? "Đã phát hiệu ứng sai." : result))}>Nghe thử hiệu ứng sai</button>
        </div>
        {soundCheck && <p role="status">{{ blocked: "Bấm để bật âm thanh rồi thử lại.", unsupported: "Trình duyệt không hỗ trợ hiệu ứng âm thanh.",
          unavailable: "Chưa phát được âm thanh. Cô kiểm tra giọng đọc tiếng Anh và thử lại." }[soundCheck] ?? soundCheck}</p>}
      </div>
    </section>
    <div role="tabpanel" id="website-panel-backup" aria-labelledby="website-tab-backup" hidden={tab !== 'backup'}>
      <BackupSettings active={tab === 'backup'} onBusy={setBackupBusy} onRestored={result => {
        setGeneration(result.generation ?? generationOf(result.settings))
        applySettings(result.settings)
        const restored = sections(result.settings)
        setSaved(restored)
        setDraft(restored)
        setNotice(null)
      }} />
    </div>
    </div>
    {tab !== 'backup' && <div className="website-settings-footer">
      {currentNotice?.error && <p className="error" role="alert">{currentNotice.error}</p>}
      {unconfirmed[tab] && <p className="ui-feedback" data-tone="warning" role="alert">{unconfirmed[tab]}
        {' '}<a href={location.href} target="_blank" rel="noopener">Kiểm tra cài đặt trong tab khác</a>
      </p>}
      {tab === 'identity' && logoFile && <p className="ui-feedback" data-tone="warning" role="alert">
        Chưa xác nhận được lượt tải logo “{logoFile.name}”. Bản chỉnh sửa vẫn ở đây.
      </p>}
      <div className="website-settings-actions">
        <button type="button" className="button primary" disabled={Boolean(operation) || Boolean(unconfirmed[tab]) || !dirty || invalid} onClick={() => persist()}><PendingLabel pending={Boolean(operation) && operation !== "upload"} label="Đang lưu…">Lưu thay đổi</PendingLabel></button>
        <button type="button" className="button secondary" disabled={Boolean(operation) || !dirty} onClick={cancel}>Hủy thay đổi</button>
        <button type="button" className="button quiet" disabled={Boolean(operation) || Boolean(unconfirmed[tab])} onClick={() => persist(true)}>Khôi phục mặc định</button>
        <span role="status" data-micro-success={!operation && !dirty && Boolean(currentNotice?.status) || undefined}>{operation === 'upload' ? 'Đang tải logo…' : operation ? 'Đang lưu…'
          : dirty ? 'Chưa lưu' : currentNotice?.status}</span>
      </div>
    </div>}
  </div>
}
