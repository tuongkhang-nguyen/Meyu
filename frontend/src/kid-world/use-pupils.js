import { base } from '../base.js'
import { useEffect, useRef, useState } from 'react'
import { createKid } from './kid-state.js'
import { actionErrorMessage, fetchJson } from '../room.js'
import { catchUp, isPupil, isPupilList, mergeStates, pupilEndpoint, sameState, stateOf, toKid } from './pupils.js'

const changedElsewhere = new Set(['PUPIL_CHANGED', 'PUPIL_STARS', 'PUPIL_PRICE', 'STORAGE_GENERATION_CONFLICT'])
const mergeLimit = 3
const teacherSource = {
  list: signal => fetchJson(pupilEndpoint, undefined, signal, undefined, { expected: isPupilList }),
  one: id => pupilEndpoint + '/' + id,
  save: id => pupilEndpoint + '/' + id + '/state',
}

// Trong phòng học, bé chỉ đọc và lưu được đồ của chính mình.
export const roomSource = code => {
  const own = base + '/api/rooms/' + code + '/my-space'
  return { list: async signal => [await fetchJson(own, undefined, signal, undefined, { expected: isPupil })], one: () => own, save: () => own }
}

// Mỗi bé có một hàng đợi riêng, nên các lần lưu không bao giờ chồng lên nhau.
export function usePupils(enabled, source = teacherSource) {
  const [pupils, setPupils] = useState(null)
  const [kids, setKids] = useState({})
  const [error, setError] = useState(null)
  const [unsaved, setUnsaved] = useState(0)
  const latest = useRef(new Map())
  const waiting = useRef(new Map())
  const timers = useRef(new Map())
  const chains = useRef(new Map())
  const writes = useRef(0)

  function accept(pupil, replace = false) {
    latest.current.set(pupil.id, pupil)
    setPupils(old => old?.some(item => item.id === pupil.id) ? old.map(item => item.id === pupil.id ? pupil : item) : [...old ?? [], pupil])
    setKids(old => ({ ...old, [pupil.id]: replace || !old[pupil.id] ? toKid(pupil) : catchUp(old[pupil.id], pupil) }))
    return pupil
  }

  async function refresh(signal) {
    const started = writes.current
    try {
      const list = await source.list(signal)
      // Có lần lưu xen vào thì danh sách này đã cũ, lần mở lại trang sau sẽ tải tiếp.
      if (signal?.aborted || writes.current !== started) return
      const known = new Set(list.map(pupil => pupil.id))
      setPupils(old => old ? old.filter(pupil => known.has(pupil.id)) : [])
      for (const pupil of list) {
        const before = latest.current.get(pupil.id)
        const idle = !waiting.current.has(pupil.id) && !chains.current.has(pupil.id)
        if (idle) accept(pupil, before?.revision !== pupil.revision)
      }
      setError(old => old?.retry === 'load' ? null : old)
    } catch (failure) {
      if (!signal?.aborted && !latest.current.size) setError({ retry: 'load', message: actionErrorMessage(failure) })
    }
  }

  function enqueue(id, task) {
    writes.current++
    const next = (chains.current.get(id) ?? Promise.resolve()).then(task)
    const settled = next.catch(() => {}).then(() => { if (chains.current.get(id) === settled) chains.current.delete(id) })
    chains.current.set(id, settled)
    return next
  }

  const post = (url, body) => fetchJson(url, body, undefined, undefined, { expected: isPupil })
  const reload = id => fetchJson(source.one(id), undefined, undefined, undefined, { expected: isPupil })

  async function save(id, merges = 0) {
    const kid = waiting.current.get(id)
    if (!kid) return
    const state = stateOf(kid)
    try {
      const saved = await post(source.save(id), { revision: latest.current.get(id).revision, state })
        .catch(async failure => {
          if (!changedElsewhere.has(failure.code)) throw failure
          // Có thể chính lần lưu trước đã thành công mà câu trả lời bị mất trên đường về.
          const current = await reload(id)
          if (sameState(current.state, state)) return current
          // Cô và bé cùng đổi đồ: giữ cả hai bên, món nào cả hai cùng đổi thì chỉ tính sao một lần.
          const mine = stateOf(waiting.current.get(id) ?? kid)
          const both = failure.code === 'PUPIL_CHANGED' && merges < mergeLimit && mergeStates(latest.current.get(id).state, mine, current)
          accept(current, true)
          if (both) {
            const merged = toKid({ ...current, state: both })
            waiting.current.set(id, merged)
            setKids(old => ({ ...old, [id]: merged }))
            return null
          }
          waiting.current.delete(id)
          setError({ message: actionErrorMessage({ code: 'PUPIL_CHANGED' }) })
          return null
        })
      if (!saved) return waiting.current.has(id) ? await save(id, merges + 1) : undefined
      if (waiting.current.get(id) === kid) waiting.current.delete(id)
      accept(saved)
      setError(old => old?.retry === 'save' ? null : old)
    } catch (failure) {
      setError({ retry: 'save', message: 'Chưa lưu được thay đổi của ' + kid.name + '. ' + actionErrorMessage(failure) })
    } finally { setUnsaved(waiting.current.size) }
  }

  function flush(id) {
    clearTimeout(timers.current.get(id))
    return enqueue(id, () => save(id))
  }

  function change(kid) {
    const paying = stateOf(kid).spent !== latest.current.get(kid.id)?.state.spent
    setKids(old => ({ ...old, [kid.id]: kid }))
    waiting.current.set(kid.id, kid)
    setUnsaved(waiting.current.size)
    clearTimeout(timers.current.get(kid.id))
    timers.current.set(kid.id, setTimeout(() => flush(kid.id), paying ? 0 : 300)) // Đổi sao thì lưu ngay.
  }

  async function create({ name, note, gender, look }) {
    writes.current++
    const state = stateOf(createKid({ id: 'new', name, look }))
    return accept(await fetchJson(pupilEndpoint, { name, note, gender, state }, undefined, undefined, { expected: isPupil }))
  }

  // Sửa tên và tặng sao đi sau mọi thay đổi đang chờ lưu.
  async function update(id, path, body) {
    await flush(id)
    return enqueue(id, async () => {
      try { return accept(await post(pupilEndpoint + '/' + id + path, body(latest.current.get(id)))) }
      catch (failure) {
        if (changedElsewhere.has(failure.code)) accept(await reload(id), true)
        throw failure
      }
    })
  }

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    refresh(controller.signal)
    const visible = () => { if (!document.hidden) refresh(controller.signal) }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('focus', visible)
    return () => {
      controller.abort()
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('focus', visible)
    }
  }, [enabled])
  useEffect(() => () => { for (const id of waiting.current.keys()) flush(id) }, [])

  return { pupils, kids, error, unsaved, change, create, refresh,
    describe: (id, details) => update(id, '', pupil => ({ revision: pupil.revision, name: pupil.name, note: pupil.note, archived: pupil.archived, ...details })),
    gift: id => update(id, '/gift', () => ({})),
    retry: () => error?.retry === 'load' ? refresh() : [...waiting.current.keys()].forEach(flush) }
}
