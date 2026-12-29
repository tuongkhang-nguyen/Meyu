import { base } from './base.js'
import React, { useEffect, useRef, useState } from 'react'
import { LoadingState } from './loading-state.jsx'
import { Icon } from './art.jsx'
import { actionErrorMessage, fetchJson, isUnconfirmedMutation, isWebsiteSettings, messageFor, requestJson, RequestError, storageGenerationHeader } from './room.js'
import { CatalogStatus } from './catalog-ui.jsx'
import './backup-settings.css'

const endpoint = base + '/api/admin/backup'
const number = new Intl.NumberFormat('vi-VN')
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

const size = bytes => {
  if (bytes == null) return 'Không xác định'
  const units = ['B', 'KB', 'MB', 'GB']
  let unit = 0
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000
    unit++
  }
  return number.format(Math.round(bytes * 10) / 10) + ' ' + units[unit]
}

const cloudStatus = data => typeof data?.configuration === 'string' && typeof data.state === 'string' && typeof data.busy === 'boolean'
const hasCounts = data => ['curriculumCount', 'lessonCount', 'vocabularyCount', 'imageCount', 'totalUncompressedBytes']
  .every(key => Number.isInteger(data?.[key]) && data[key] >= 0)
const ticket = data => typeof data?.token === 'string' && typeof data.filename === 'string'
const backupResponses = {
  '/status': data => typeof data?.recoveryRequired === 'boolean' && (data.recoveryRequired || hasCounts(data.data)),
  '/prepare-download': ticket,
  '/preview': data => ticket(data) && hasCounts(data.data) && Number.isFinite(Date.parse(data.createdAt)),
  '/discard': data => data === true,
  '/restore': data => hasCounts(data?.data) && isWebsiteSettings(data.settings) && typeof data.generation === 'string',
  '/recover': data => data && typeof data === 'object' && !Array.isArray(data)
    && (Object.keys(data).length === 0 || typeof data.restored === 'boolean'),
}

function request(path, options, readOnly = false) {
  return requestJson(endpoint + path, { cache: 'no-store', ...options }, {
    expected: path.startsWith('/cloud/') ? cloudStatus : backupResponses[path], readOnly,
  })
}

const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

const driveState = {
  DISABLED: 'Đã tắt', NOT_CONFIGURED: 'Chưa cấu hình', READY: 'Sẵn sàng',
  PREPARING: 'Đang chuẩn bị bản sao lưu…', UPLOADING: 'Đang tải lên Google Drive…',
  VERIFYING: 'Đang hoàn tất sao lưu…',
  FAILED: 'Thao tác chưa hoàn tất', AUTH_REQUIRED: 'Cần cấp lại quyền Google Drive',
}
const driveConnection = {
  UNCHECKED: 'Chưa kết nối', CHECKING: 'Đang kiểm tra…', CONNECTED: 'Đã kết nối',
  FAILED: 'Lỗi kết nối', AUTH_REQUIRED: 'Cần cấp lại quyền',
}

const historyPageSize = 5

const driveActions = {
  start: {
    title: 'Sao lưu dữ liệu?',
    description: 'Toàn bộ giáo trình, bài học, hình ảnh và cài đặt hiện tại sẽ được sao lưu lên Google Drive.',
    label: 'Sao lưu ngay',
  },
  trash: {
    title: 'Chuyển bản sao lưu vào thùng rác?',
    description: 'Bản sao lưu sẽ được chuyển vào thùng rác Google Drive. Cô vẫn có thể khôi phục từ thùng rác nếu cần.',
    label: 'Chuyển vào thùng rác',
  },
  delete: {
    title: 'Xóa vĩnh viễn bản sao lưu?',
    description: 'Bản sao lưu sẽ bị xóa vĩnh viễn khỏi Google Drive và không thể khôi phục. Dữ liệu giảng dạy hiện tại không bị ảnh hưởng.',
    label: 'Xóa vĩnh viễn',
  },
}

const driveMessage = code => code === 'CLOUD_BACKUP_INTEGRITY'
  ? 'Meyu chưa thể hoàn tất bản sao lưu. Cô thử lại nhé.' : messageFor(code)

function DriveHistory({ items, busy, confirmAction, completedId }) {
  const [page, setPage] = useState(0)
  const seenBackup = useRef(completedId)
  const pageCount = Math.ceil((items?.length ?? 0) / historyPageSize)
  const lastPage = Math.max(0, pageCount - 1)
  const current = Math.min(page, lastPage)
  useEffect(() => {
    if (completedId && completedId !== seenBackup.current) {
      seenBackup.current = completedId
      setPage(0)
    } else {
      setPage(previous => Math.min(previous, lastPage))
    }
  }, [completedId, lastPage])
  return <section className="backup-history" aria-label="Lịch sử sao lưu Google Drive">
    <header className="backup-history-heading">
      <h3>Lịch sử sao lưu</h3>
      {items && <span>{number.format(items.length)} bản sao lưu</span>}
    </header>
    {items?.length ? <ul className="backup-drive-history">
      {items.slice(current * historyPageSize, (current + 1) * historyPageSize).map(item => <li key={item.id} className="backup-history-row">
        <div className="backup-history-file">
          <strong className="backup-filename" title={item.name}>{item.name}</strong>
          <span className="backup-history-meta">
            <time dateTime={item.createdAt}>{date.format(new Date(item.createdAt))}</time>
            <span>{size(item.bytes)}</span>
            {item.id === items[0].id && <span className="backup-badge ui-badge">Mới nhất</span>}
          </span>
        </div>
        <div className="backup-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => confirmAction('trash', item)}>Chuyển vào thùng rác</button>
          <button type="button" className="button quiet danger-action backup-destructive" disabled={busy} onClick={() => confirmAction('delete', item)}>Xóa vĩnh viễn</button>
        </div>
      </li>)}
    </ul> : <p>{items ? 'Chưa có bản sao lưu.' : 'Chưa tải được lịch sử sao lưu.'}</p>}
    {pageCount > 1 && <div className="backup-history-pages">
      <button type="button" className="button quiet" disabled={current === 0} onClick={() => setPage(current - 1)}>Trang trước</button>
      <span aria-live="polite">Trang {current + 1} / {pageCount}</span>
      <button type="button" className="button quiet" disabled={current + 1 >= pageCount} onClick={() => setPage(current + 1)}>Trang sau</button>
    </div>}
  </section>
}

function GoogleDriveBackup({ active, estimatedBytes }) {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')
  const [readError, setReadError] = useState(null)
  const [readAttempt, retryRead] = useState(0)
  const [unconfirmed, setUnconfirmed] = useState(null)
  const [sending, setSending] = useState(false)
  const [pending, setPending] = useState(null)
  const [confirmed, setConfirmed] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const dialog = useRef(null)
  const action = useRef(false)
  const revision = useRef(0)
  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    let timer
    async function read() {
      let delay = 8000
      const current = revision.current
      try {
        const next = await request('/cloud/status', { signal: controller.signal })
        if (!controller.signal.aborted && !action.current && current === revision.current) {
          setStatus(next)
          setReadError(null)
          setUnconfirmed(operation => {
            if (operation?.kind === 'start' && next.lastSuccess?.backupId && next.lastSuccess.backupId !== operation.previousId) return null
            if (operation?.kind === 'delete' && next.connection === 'CONNECTED' && Array.isArray(next.history)
              && !next.history.some(item => item.id === operation.id)) return null
            return operation
          })
        }
        if (next.busy || action.current) delay = 1250
      } catch (failure) {
        if (!controller.signal.aborted && current === revision.current)
          setReadError(previous => previous?.code === failure.code ? previous : failure)
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(read, delay)
      }
    }
    void read()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [active, status?.busy, readAttempt])

  async function submit(kind, payload = {}) {
    if (action.current || status?.busy || status?.configuration !== 'READY' || unconfirmed && kind !== 'check') return false
    action.current = true
    revision.current++
    setSending(true)
    setError('')
    try {
      const options = post(payload)
      if (kind === 'start') options.headers[storageGenerationHeader] = status.generation
      setStatus(await request('/cloud/' + kind, options, kind === 'check'))
      return true
    } catch (failure) {
      if (isUnconfirmedMutation(failure)) {
        setUnconfirmed({ kind, id: payload.id, previousId: status.lastSuccess?.backupId })
        dialog.current?.close()
        retryRead(value => value + 1)
      } else if (pending) setDialogError(driveMessage(failure.code))
      else setError(driveMessage(failure.code))
      return false
    } finally {
      action.current = false
      revision.current++
      setSending(false)
    }
  }

  const ready = status?.configuration === 'READY'
  const last = status?.lastSuccess
  const refreshingBlocked = !ready || status.busy || sending
  const busy = refreshingBlocked || Boolean(unconfirmed)
  const quota = status?.quota
  const usagePercent = quota?.limit > 0 && quota.usage != null ? 100 * quota.usage / quota.limit : null
  const history = status?.history
  const backupBytes = history?.reduce((total, item) => total + item.bytes, 0)
  const lastTime = history?.[0]?.createdAt ?? last?.snapshotAt
  const progress = status?.state === 'UPLOADING' && status.totalBytes > 0 && status.uploadedBytes > 0
  const confirmation = driveActions[pending?.kind]
  const connectionTone = { CONNECTED: 'success', AUTH_REQUIRED: 'danger', FAILED: 'warning', CHECKING: 'info' }[status?.connection]

  function confirmAction(kind, item) {
    setPending({ kind, item })
    setConfirmed(false)
    setDialogError('')
  }

  useEffect(() => {
    if (pending && !dialog.current.open) dialog.current.showModal()
  }, [pending])

  return <section className="website-section backup-section backup-drive">
    <header className="backup-drive-header">
      <div className="backup-drive-title">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
          strokeLinejoin="round" aria-hidden="true"><path d="M9 3h6l7 12-3 5H5l-3-5L9 3Zm0 0 7 12M15 3 5 20m0-5h17" /></svg>
        <h2>Google Drive</h2>
        <span className="backup-badge ui-badge" role="status" data-tone={connectionTone}>
          {!status ? 'Đang tải trạng thái…' : ready ? driveConnection[status.connection] : driveState[status.state]}
        </span>
      </div>
      <button type="button" className="button quiet icon-only backup-refresh" disabled={refreshingBlocked}
        title="Làm mới dung lượng và lịch sử" aria-label="Làm mới dung lượng và lịch sử" onClick={() => submit('check')}>
        <Icon name="retry" size={18} />
      </button>
    </header>
    {status?.restoredFrom && <p className="ui-feedback" data-tone="warning" role="alert">
      Máy chủ đã khởi động lại và khôi phục từ bản sao lưu lúc {date.format(new Date(status.restoredFrom))}. Các chỉnh sửa sau thời điểm đó
      có thể đã mất. Cô kiểm tra lại giáo trình và bài học nhé.
    </p>}
    {ready && <>
      <div className="backup-drive-overview">
        <section className="backup-storage" aria-label="Dung lượng tài khoản Google">
          <h3>Dung lượng tài khoản Google</h3>
          <p><strong>{size(quota?.available)}</strong> còn trống / {size(quota?.limit)} tổng dung lượng</p>
          {usagePercent != null && <progress className="backup-drive-quota" aria-label="Tỷ lệ dung lượng Google Drive đã sử dụng"
            max={100} value={Math.min(100, usagePercent)} />}
          {usagePercent >= 80 && <p className={usagePercent >= 95 ? 'error ui-feedback' : 'ui-feedback'}
            data-tone={usagePercent >= 95 ? 'danger' : 'warning'} role="status">
            Google Drive đã dùng {number.format(Math.floor(usagePercent))}% dung lượng.
          </p>}
          {status.quotaStale && <p>Đang hiển thị số liệu gần nhất từ Google Drive.</p>}
          <details className="backup-disclosure">
            <summary>Chi tiết dung lượng <Icon name="down" size={16} /></summary>
            <dl className="backup-storage-details">
              <div><dt>Đã sử dụng trên tài khoản</dt><dd>{size(quota?.usage)}</dd></div>
              <div><dt>Đã sử dụng riêng trong Drive</dt><dd>{size(quota?.usageInDrive)}</dd></div>
              <div><dt>Trong thùng rác Drive</dt><dd>{size(quota?.usageInDriveTrash)}</dd></div>
            </dl>
          </details>
        </section>
        <section className="backup-storage" aria-label="Bản sao lưu Meyu">
          <h3>Bản sao lưu Meyu</h3>
          <p><strong>{size(backupBytes)}</strong> · {history ? `${number.format(history.length)} bản đang lưu` : 'Chưa tải danh sách'}</p>
          {lastTime && <p className="backup-last">Sao lưu gần nhất · <time dateTime={lastTime}>{date.format(new Date(lastTime))}</time></p>}
        </section>
      </div>
      <div className="backup-actions">
        <button type="button" className="button primary" disabled={busy} onClick={() => confirmAction('start')}>Sao lưu ngay lên Google Drive</button>
      </div>
      {(sending || status.busy) && <p role="status">
        {['PREPARING', 'UPLOADING', 'VERIFYING'].includes(status.state) ? driveState[status.state] : 'Đang xử lý yêu cầu…'}
      </p>}
      {progress && <progress className="backup-drive-quota" aria-label="Tiến độ tải lên Google Drive" max={status.totalBytes} value={status.uploadedBytes} />}
      {status.state === 'SUCCESS' && !status.busy && <p className="ui-feedback" data-tone="success" role="status">Đã sao lưu lên Google Drive.</p>}
    </>}
    {readError && <CatalogStatus error={readError} onRetry={() => { setReadError(null); retryRead(value => value + 1) }} />}
    {unconfirmed && <p className="ui-feedback" data-tone="warning" role="alert">
      Chưa xác nhận được kết quả. Cô kiểm tra lịch sử sao lưu trước khi thực hiện tiếp nhé.
      <button type="button" className="button quiet" disabled={sending} onClick={() => submit('check')}>Làm mới lịch sử</button>
    </p>}
    {(error || !unconfirmed && status?.error) && <p className="error" role="alert">{error || driveMessage(status.error)}</p>}
    {ready && <>
      {status.managementError && <p className="error" role="alert">{messageFor(status.managementError)}</p>}
      {status.managementMessage && <p role="status">{messageFor(status.managementMessage)}</p>}
      <DriveHistory items={history} busy={busy} confirmAction={confirmAction} completedId={last?.backupId} />
    </>}
    <dialog ref={dialog} className="close-room-dialog backup-drive-dialog" aria-labelledby="backup-drive-confirm"
      onClose={() => setPending(null)} onCancel={event => { if (action.current) event.preventDefault() }}>
      {confirmation && <form onSubmit={async event => {
        event.preventDefault()
        if (busy || pending.kind === 'delete' && !confirmed) return
        setDialogError('')
        const accepted = pending.kind === 'start' ? await submit('start') : await submit('delete', {
          id: pending.item.id, mode: pending.kind === 'trash' ? 'TRASH' : 'PERMANENT', confirmed,
        })
        if (accepted) dialog.current?.close()
      }}>
        <h3 id="backup-drive-confirm">{confirmation.title}</h3>
        {pending.item && <p><strong>{pending.item.name}</strong><br />
          {date.format(new Date(pending.item.createdAt))} · {size(pending.item.bytes)}</p>}
        <p>{confirmation.description}</p>
        {pending.kind === 'start' && estimatedBytes != null && <p>Dung lượng dữ liệu ước tính · {size(estimatedBytes)}</p>}
        {pending.kind === 'delete' && <label className="backup-drive-confirm">
          <input type="checkbox" checked={confirmed} disabled={sending} onChange={event => setConfirmed(event.target.checked)} />
          Tôi hiểu rằng bản sao lưu này không thể khôi phục sau khi xóa.
        </label>}
        {dialogError && <p className="error" role="alert">{dialogError}</p>}
        {sending && <p role="status">Đang gửi yêu cầu…</p>}
        <div className="backup-actions">
          <button type="button" className="button secondary" autoFocus disabled={sending} onClick={() => dialog.current.close()}>Hủy</button>
          <button type="submit" className={'button ' + (pending.kind === 'delete' ? 'danger backup-destructive' : 'primary')}
            disabled={busy || pending.kind === 'delete' && !confirmed}>
            {confirmation.label}
          </button>
        </div>
      </form>}
    </dialog>
  </section>
}

function Counts({ data }) {
  return <dl className="backup-counts">
    <div><dt><Icon name="book" size={16} /> Giáo trình</dt><dd>{number.format(data.curriculumCount)}</dd></div>
    <div><dt><Icon name="edit" size={16} /> Bài học</dt><dd>{number.format(data.lessonCount)}</dd></div>
    <div><dt><Icon name="speaker" size={16} /> Từ vựng</dt><dd>{number.format(data.vocabularyCount)}</dd></div>
    <div><dt><Icon name="image" size={16} /> Hình ảnh</dt><dd>{number.format(data.imageCount)}</dd></div>
    <div><dt>Tổng dung lượng</dt><dd>{size(data.totalUncompressedBytes)}</dd></div>
  </dl>
}

export function BackupSettings({ active, onBusy, onRestored, onRecovered }) {
  const dialog = useRef(null)
  const input = useRef(null)
  const working = useRef(false)
  const [status, setStatus] = useState(null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [confirmed, setConfirmed] = useState(false)
  const [operation, setOperation] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState(null)
  const [statusError, setStatusError] = useState(null)
  const [statusAttempt, retryStatus] = useState(0)
  const [unconfirmed, setUnconfirmed] = useState('')
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    if (!active) return
    const controller = new AbortController()
    request('/status', { signal: controller.signal }).then(next => {
      if (!controller.signal.aborted) { setStatus(next); setStatusError(null) }
    }).catch(failure => {
      if (!controller.signal.aborted) setStatusError(failure)
    })
    return () => controller.abort()
  }, [active, statusAttempt])

  async function run(label, work, critical = '') {
    if (working.current) return
    working.current = true
    onBusy?.(true)
    setOperation(label)
    setError(null)
    setNotice('')
    try {
      await work()
    } catch (failure) {
      if (critical && isUnconfirmedMutation(failure)) {
        setUnconfirmed(critical)
        retryStatus(value => value + 1)
      } else setError(failure)
      if (failure.code === 'BACKUP_RECOVERY_REQUIRED') {
        dialog.current?.close()
        setStatus(current => ({ ...current, recoveryRequired: true }))
      }
      if (failure.code === 'BACKUP_ROLLED_BACK' || failure.code === 'BACKUP_TICKET') setPreview(null)
    } finally {
      working.current = false
      onBusy?.(false)
      setOperation('')
    }
  }

  function pick(next) {
    if (!next || working.current) return
    if (!/\.zip$/i.test(next.name)) {
      setError(new RequestError('BACKUP_INVALID'))
      return
    }
    if (next.size === 0 || status?.maxArchiveBytes && next.size > status.maxArchiveBytes) {
      setError(new RequestError(next.size ? 'BACKUP_LIMIT' : 'BACKUP_INVALID'))
      return
    }
    setFile(next)
    setPreview(null)
    setError(null)
    setNotice('')
  }

  function discard() {
    setFile(null)
    if (!preview) return
    const { token } = preview
    setPreview(null)
    void run('Đang hủy kiểm tra…', async () => {
      try { await request('/discard', post({ token })) }
      catch (failure) { if (failure.code !== 'BACKUP_TICKET') throw failure }
    })
  }

  function download() {
    void run('Đang chuẩn bị bản sao lưu…', async () => {
      const ticket = await request('/prepare-download', post({}), true)
      const link = document.createElement('a')
      link.href = endpoint + '/download?ticket=' + encodeURIComponent(ticket.token)
      link.download = ticket.filename
      const container = dialog.current?.open ? dialog.current : document.body
      container.append(link)
      link.click()
      link.remove()
      setNotice('Đã gửi yêu cầu tải xuống. Cô xem tiến độ trong mục Tải xuống của trình duyệt.')
    })
  }

  function validate() {
    if (!file) return
    void run('Đang tải lên và kiểm tra bản sao lưu…', async () => {
      const result = await request('/preview', { method: 'POST', body: file, headers: {
        'Content-Type': 'application/zip', 'X-Backup-Filename': encodeURIComponent(file.name),
      } }, true)
      setPreview(result)
    })
  }

  function restore() {
    if (!preview || !confirmed || working.current || unconfirmed) return
    dialog.current.close()
    void run('Đang khôi phục dữ liệu…', async () => {
      const result = await request('/restore', post({ token: preview.token, confirmed: true }))
      setPreview(null)
      setFile(null)
      setStatus(current => ({ ...current, data: result.data }))
      onRestored?.(result)
      setNotice(`Khôi phục dữ liệu thành công! Đã khôi phục ${result.data.curriculumCount} giáo trình, ${result.data.lessonCount} bài học và ${result.data.imageCount} ảnh.`)
    }, 'restore')
  }

  return <div className="backup-settings">
    <section className="website-section backup-section">
      <h2>Sao lưu &amp; Khôi phục</h2>
      {status?.data && <Counts data={status.data} />}
      {statusError ? <CatalogStatus error={statusError} onRetry={() => { setStatusError(null); retryStatus(value => value + 1) }} />
        : !status && <LoadingState>Đang tải thống kê…</LoadingState>}
    </section>
    {!status?.recoveryRequired && !unconfirmed && <GoogleDriveBackup active={active} estimatedBytes={status?.data?.totalUncompressedBytes} />}
    {status?.recoveryRequired ? <section className="website-section">
      <h2>Xử lý lượt khôi phục bị gián đoạn</h2>
      <p>Meyu đang tạm khóa dữ liệu giảng dạy. Cô có thể tiếp tục xử lý từ đây.</p>
      <button type="button" className="button primary" disabled={Boolean(operation) || Boolean(unconfirmed)} onClick={() => {
        void run('Đang xử lý lượt khôi phục…', async () => {
          const result = await request('/recover', post({}))
          const next = await request('/status').catch(() => null)
          if (next?.recoveryRequired !== false) throw new RequestError('BAD_RESPONSE', undefined, { outcome: 'unconfirmed' })
          setStatus(next)
          const message = result.restored == null ? 'Dữ liệu đã sẵn sàng.'
            : result.restored ? 'Đã hoàn tất lượt khôi phục trước.' : 'Đã khôi phục dữ liệu cũ.'
          setNotice(message)
          const settings = await fetchJson(base + '/api/website-settings/manage', undefined, undefined, undefined, { expected: isWebsiteSettings })
          if (onRecovered) onRecovered(settings)
          else {
            onRestored?.({ settings })
          }
        }, 'recover')
      }}>Xử lý lượt khôi phục</button>
    </section> : <section className="website-section backup-section backup-manual">
      <h2>Sao lưu &amp; Khôi phục thủ công</h2>
      <div className="backup-manual-grid">
      <section>
        <h3>Tải bản sao lưu ZIP</h3>
        <p>Tải bản sao lưu về máy trước khi cập nhật hệ thống, nhất là khi máy chủ dùng lưu trữ tạm thời.</p>
        <button type="button" className="button primary" disabled={Boolean(operation)} onClick={download}>Tải bản sao lưu ZIP</button>
        {status?.lastPreparedAt && <p>Máy chủ chuẩn bị bản sao lưu gần nhất lúc {date.format(new Date(status.lastPreparedAt))}.</p>}
      </section>
      <section>
        <h3>Khôi phục từ tệp ZIP</h3>
        <p>Khôi phục giáo trình, bài học, hình ảnh và cài đặt từ bản sao lưu Meyu trước đó.</p>
        <div className="backup-drop" onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault()
          pick(event.dataTransfer.files[0])
        }}>
          <input ref={input} hidden type="file" accept=".zip,application/zip" onChange={event => {
            pick(event.target.files[0])
            event.target.value = ''
          }} />
          <button type="button" className="button secondary" disabled={Boolean(operation)} onClick={() => input.current.click()}>Chọn tệp ZIP</button>
          <span>Kéo tệp ZIP vào đây{status?.maxArchiveBytes ? ` · Tối đa ${size(status.maxArchiveBytes)}` : ''}</span>
        </div>
        {file && <div className="backup-file">
          <span>{file.name} · {size(file.size)}</span>
          <button type="button" className="button quiet" disabled={Boolean(operation)} onClick={discard}>Hủy lựa chọn</button>
          {!preview && <button type="button" className="button secondary" disabled={Boolean(operation)} onClick={validate}>Kiểm tra tệp</button>}
        </div>}
        {preview && <section className="backup-preview" aria-label="Thông tin bản sao lưu">
          <h3>Thông tin bản sao lưu</h3>
          <p>{date.format(new Date(preview.createdAt))} · Meyu {preview.applicationVersion} · Tương thích</p>
          <Counts data={preview.data} />
          {preview.warnings?.map(warning => <p key={warning}>{warning}</p>)}
          <button type="button" className="button primary" disabled={Boolean(operation) || Boolean(unconfirmed)} onClick={() => {
            setConfirmed(false)
            setConfirming(true)
            dialog.current.showModal()
          }}>Khôi phục dữ liệu</button>
        </section>}
      </section>
      </div>
    </section>}
    <div aria-live="polite">{operation || notice}</div>
    {unconfirmed && <p className="ui-feedback" data-tone="warning" role="alert">
      Chưa xác nhận được kết quả khôi phục. Cô kiểm tra dữ liệu hiện tại trước khi tiếp tục nhé.
      <a className="button quiet" href={location.href} target="_blank" rel="noopener">Kiểm tra trong tab khác</a>
    </p>}
    {error && !confirming && <p role="alert" className="error">{actionErrorMessage(error)}</p>}
    <dialog ref={dialog} className="close-room-dialog" aria-labelledby="backup-confirm-title"
      onClose={() => setConfirming(false)}
      onCancel={event => { if (working.current) event.preventDefault() }}>
      <h2 id="backup-confirm-title">Xác nhận khôi phục dữ liệu</h2>
      <p>Dữ liệu giảng dạy và cài đặt hiện tại sẽ được thay thế bằng dữ liệu trong bản sao lưu. Cô nên tải bản sao lưu của dữ liệu hiện tại trước khi tiếp tục.</p>
      <label className="website-check"><input type="checkbox" checked={confirmed} disabled={Boolean(operation)}
        onChange={event => setConfirmed(event.target.checked)} /> Cô hiểu dữ liệu hiện tại sẽ được thay thế.</label>
      <div className="create-actions">
        <button type="button" className="button quiet" disabled={Boolean(operation)} onClick={() => dialog.current.close()}>Hủy</button>
        <button type="button" className="button secondary" disabled={Boolean(operation)} onClick={download}>Tải bản sao lưu hiện tại</button>
        <button type="button" className="button primary" disabled={Boolean(operation) || !confirmed} onClick={restore}>Xác nhận khôi phục</button>
      </div>
      <div aria-live="polite">{operation || notice}</div>
      {error && confirming && <p role="alert" className="error">{actionErrorMessage(error)}</p>}
    </dialog>
  </div>
}
