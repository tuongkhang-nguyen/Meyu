import { useEffect, useRef } from 'react'
import { cancelSpeech, speak } from '../speech.js'

const hasVietnamese = () => Boolean(globalThis.speechSynthesis?.getVoices?.().some(voice => /^vi\b/i.test(voice.lang)))

// Chỉ đọc khi bấm nút loa.
// Đọc lần lượt từng câu. Lần gọi mới dừng lần cũ nên không bao giờ chồng tiếng.
// Mỗi câu là tiếng Anh, hoặc { en, vi }: đọc tiếng Việt nếu máy có giọng Việt.
export function useKidVoice() {
  const turn = useRef(0)
  function hush() {
    turn.current++
    cancelSpeech()
  }
  function say(...lines) {
    hush()
    const mine = turn.current, queue = lines.filter(Boolean)
    const next = () => {
      const line = queue.shift()
      if (!line || turn.current !== mine) return
      const vietnamese = line.vi && hasVietnamese()
      speak(vietnamese ? line.vi : line.en ?? line, { lang: vietnamese ? 'vi-VN' : 'en-US', onFinish: next })
    }
    next()
  }
  useEffect(() => hush, [])
  return say
}
