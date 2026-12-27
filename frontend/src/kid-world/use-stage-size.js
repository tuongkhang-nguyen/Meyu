import { useLayoutEffect, useRef, useState } from 'react'

const gap = 10, header = 60

// Khung cảnh giữ tỉ lệ 800 x 580. Màn rộng đặt tủ đồ bên phải, nửa màn hình đặt tủ đồ bên dưới.
// partsRow: chiều cao hàng nút phần nhỏ, chỉ nằm riêng một hàng trên điện thoại.
export function stageLayout(width, height, partsRow = 0) {
  const wide = width >= 900, solo = width < 560, bar = wide ? 82 : 76
  const room = wide ? height - header - bar - gap * 2 : Math.max(170, height - header - bar - 56 - 152 - gap * 4)
  const most = wide ? width - 456 : solo ? width : width - 134
  const stageWidth = Math.floor(Math.min(most, room * 800 / 580)), stageHeight = Math.floor(stageWidth * 580 / 800)
  const area = wide ? height - header - 74 - 58 - 52 - gap * 4 : Math.max(150, height - header - bar - 56 - stageHeight - gap * 4 - (solo ? 70 + partsRow : 0))
  const cols = wide ? width - stageWidth - 16 >= 620 ? 4 : 3 : solo ? width < 330 ? 2 : 3 : 4
  const rows = wide ? Math.max(1, Math.min(3, Math.floor((area + 8) / 150))) : 1
  const card = Math.floor(Math.min(210, (area - 8 * (rows - 1)) / rows))
  return { wide, solo, shape: wide ? 'wide' : solo ? 'solo' : 'half', stageWidth, stageHeight, bar, cols, rows, card, art: Math.max(44, card - 88) }
}

export function useStageSize(full, partsRow) {
  const root = useRef(null)
  const [size, setSize] = useState([1100, 640])
  useLayoutEffect(() => {
    const measure = () => {
      const width = Math.round(root.current.clientWidth)
      const height = full ? Math.max(560, innerHeight - 20) : Math.min(820, Math.max(560, innerHeight - 90))
      setSize(old => old[0] === width && old[1] === height ? old : [width, height])
    }
    measure()
    const watcher = new ResizeObserver(measure)
    watcher.observe(root.current)
    window.addEventListener('resize', measure)
    return () => { watcher.disconnect(); window.removeEventListener('resize', measure) }
  }, [full])
  return [root, stageLayout(...size, partsRow)]
}
