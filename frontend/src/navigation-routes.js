import { base, inSite, withoutBase } from './base.js'
import { curriculumPath, gamesPath, studyPath } from './curriculum-data.js'

// Route identity is independent of search, pagination and editor options.
export function workspaceRoute(url) {
  const [rawPath, query = ''] = withoutBase(url).split('?')
  const path = rawPath.replace(/\/+$/, '') || '/'
  const params = new URLSearchParams(query)
  const view = params.get('view')
  if (path === '/') return { section: 'home', label: 'Trang chủ' }
  if (path === '/website-settings') return { section: 'settings', label: 'Cài đặt website' }
  if (/^\/lessons\/[0-9a-f-]{36}$/i.test(path)) return { section: 'lessons', label: 'Soạn bài', detail: true }
  if (path !== '/lessons' && path !== '/vocabulary') return null
  if (view === 'curricula' && params.has('games') && !params.get('game') && !params.get('book'))
    return { section: 'games', label: 'Trò chơi' }
  if (view === 'study' || view === 'curricula' && (params.has('start') || params.has('games')))
    return { section: 'study', label: 'Bắt đầu buổi học' }
  if (view === 'curricula') return { section: 'curricula', label: 'Giáo trình' }
  if (view === 'games') return { section: 'games', label: 'Trò chơi', game: params.get('game') }
  if (view === 'world') return { section: 'world', label: 'Không gian của bé' }
  return { section: 'lessons', label: 'Thư viện bài học' }
}

export const workspaceLinks = [
  { section: 'study', href: studyPath(), label: 'Bắt đầu buổi học' },
  { section: 'curricula', href: curriculumPath, label: 'Giáo trình', icon: 'book', description: 'Quản lý chủ đề, bài học và học liệu.' },
  { section: 'lessons', href: base + '/lessons', label: 'Bài học của tôi', icon: 'edit', description: 'Soạn và quản lý bài học riêng.' },
  { section: 'games', href: gamesPath, label: 'Trò chơi', icon: 'hand', description: 'Chọn hoạt động theo kỹ năng muốn luyện.' },
  { section: 'world', href: base + '/lessons?view=world', label: 'Không gian của bé', icon: 'heart', description: 'Tạo nhân vật cho bé, xem sao và những món bé đã đổi.', preview: true },
  { section: 'settings', href: base + '/website-settings', label: 'Cài đặt', icon: 'more', description: 'Cá nhân hóa giao diện và phòng học.' },
]

export function isLessonList(url) {
  const route = workspaceRoute(url)
  return route?.section === 'lessons' && !route.detail
}

export function isLocalRoute(path) {
  return inSite(path) && (Boolean(workspaceRoute(path)) || /^\/teacher\/[A-HJ-NP-Z2-9]{8}\/?$/i.test(withoutBase(path)))
}

export function queryPath(url, changes) {
  const [path, search = ''] = url.split('?')
  const params = new URLSearchParams(search)
  for (const [key, value] of Object.entries(changes)) {
    if (value == null || value === '') params.delete(key)
    else params.set(key, value)
  }
  const query = params.toString()
  return path + (query ? '?' + query : '')
}

export function libraryReturnUrl(state) {
  const url = state?.questLibrary
  return typeof url === 'string' && isLessonList(url) && inSite(url) && /^\/(?:lessons|vocabulary)\/?(?:\?|$)/.test(withoutBase(url)) ? url : base + '/lessons'
}
