import { base } from '../base.js'
import React from 'react'
import { useSentenceModes } from '../sentence-round.jsx'

export const raceTypes = {
  PICTURE_WORD: 'Nhìn hình, chọn từ',
  LISTEN_PICTURE: 'Nghe và chạm hình',
  MEANING_WORD: 'Đọc nghĩa, chọn từ',
  MISSING_LETTERS: 'Điền chữ còn thiếu',
  TRUE_FALSE: 'Đúng sai nhanh',
  SENTENCE_FRAME: 'Đọc nghĩa, điền từ vào câu',
}
export const mixedRace = { mode: 'MIXED' }
const vocabularyTypes = ['PICTURE_WORD', 'LISTEN_PICTURE', 'MEANING_WORD']

export function useRaceOptions(enabled, scope) {
  return useSentenceModes(enabled && scope && base + '/api/lessons/word-race/options', scope)
}

export function raceCount(settings = mixedRace, availability) {
  const types = settings.mode === 'CUSTOM' ? settings.types ?? []
    : settings.mode === 'VOCABULARY' ? vocabularyTypes : Object.keys(raceTypes)
  if (!types.length) return 0
  if (!availability?.data) return null
  return types.reduce((count, type) => count + (availability.data[type] ?? 0), 0)
}

export function RaceOptionFields({ options, availability, setOption, disabled }) {
  const settings = options.raceSettings ?? mixedRace
  const selected = settings.types ?? []
  const count = raceCount(settings, availability)
  const limit = options.raceQuestions ?? 10
  return <fieldset className="room-play-options" disabled={disabled}>
    <legend>Word Race</legend>
    <label className="teacher-name-field">Cách chơi
      <select value={settings.gameplay ?? 'CLASSIC'} onChange={event => setOption('raceSettings', { ...settings, gameplay: event.target.value })}>
        <option value="CLASSIC">Đua xe cổ điển – Trả lời để tiến về đích</option>
        <option value="ADVENTURE">Đua xe phiêu lưu – Lái xe và học tại các trạm</option>
      </select>
    </label>
    <label className="teacher-name-field">Dạng câu hỏi
      <select value={settings.mode} onChange={event => setOption('raceSettings', { ...settings, mode: event.target.value })}>
        <option value="VOCABULARY">Đua từ vựng</option>
        <option value="MIXED">Đua tổng hợp</option>
        <option value="CUSTOM">Đua tùy chọn</option>
      </select>
    </label>
    {settings.mode === 'CUSTOM' && Object.entries(raceTypes).map(([type, label]) => {
      const available = availability?.data?.[type] ?? 0
      return <label key={type}>
        <input type="checkbox" checked={selected.includes(type)} disabled={!available && !selected.includes(type)} onChange={event => {
          const types = event.target.checked ? [...selected, type] : selected.filter(value => value !== type)
          setOption('raceSettings', { ...settings, types })
        }} />
        <span>{label}{availability?.data && ' · ' + available + ' câu'}</span>
      </label>
    })}
    <label className="teacher-name-field">Số câu Word Race
      <select value={limit} onChange={event => setOption('raceQuestions', Number(event.target.value))}>
        <option value={5}>5 câu</option><option value={10}>10 câu</option><option value={15}>15 câu</option><option value={0}>Tất cả câu hợp lệ</option>
      </select>
    </label>
    <p role="status">{availability?.error ? availability.error.message
      : settings.mode === 'CUSTOM' && !selected.length ? 'Cô chọn ít nhất một dạng thử thách.'
        : count === 0 ? 'Các dạng đã chọn chưa có câu hợp lệ. Cô chọn dạng khác hoặc đổi nội dung bài.'
          : count != null ? (limit && count < limit ? `Chỉ có ${count}/${limit} câu hợp lệ. Lượt đua sẽ dùng ${count} câu.` : `${count} câu hợp lệ.`)
            : 'Đang kiểm tra câu hỏi hợp lệ…'}</p>
  </fieldset>
}
