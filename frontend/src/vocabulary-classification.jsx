import React, { useEffect, useState } from 'react'
import { fetchJson } from './room.js'

const categories = {
  SCHOOL_SUPPLIES: 'Đồ dùng học tập', FURNITURE: 'Nội thất', FIXTURES: 'Vật dụng cố định',
  HOUSEHOLD: 'Đồ dùng gia đình', KITCHENWARE: 'Đồ dùng nhà bếp', FOOD: 'Thức ăn', FRUIT: 'Trái cây',
  VEGETABLE: 'Rau củ', DRINK: 'Đồ uống', ANIMAL: 'Động vật', INSECT: 'Côn trùng', TOY: 'Đồ chơi',
  SPORTS: 'Thể thao', TRANSPORT: 'Phương tiện', CLOTHING: 'Quần áo', ACCESSORY: 'Phụ kiện',
  ELECTRONICS: 'Thiết bị điện tử', NATURE: 'Thiên nhiên', WEATHER: 'Thời tiết', BODY_PART: 'Bộ phận cơ thể',
  PERSON: 'Con người', OCCUPATION: 'Nghề nghiệp', PLACE: 'Địa điểm', COLOR: 'Màu sắc', SHAPE: 'Hình dạng',
  NUMBER: 'Số đếm', ACTION: 'Hành động', EMOTION: 'Cảm xúc', ABSTRACT: 'Khái niệm', MATERIAL: 'Vật liệu', GENERAL: 'Chưa phân loại',
}
const topics = {
  SCHOOL: 'Trường học', HOME: 'Nhà ở', TOYS: 'Đồ chơi', FOOD: 'Đồ ăn và thức uống', ANIMALS: 'Động vật',
  NATURE: 'Thiên nhiên', TRANSPORT: 'Phương tiện', CLOTHING: 'Trang phục và phụ kiện', BODY: 'Cơ thể',
  FAMILY: 'Gia đình', SPORTS: 'Thể thao', COLORS_AND_SHAPES: 'Màu sắc và hình dạng', ACTIONS: 'Hành động',
  MIXED: 'Nhiều chủ đề', GENERAL: 'Chưa rõ chủ đề',
}
const scenes = {
  CLASSROOM: 'Lớp học', PLAYROOM: 'Phòng chơi', BEDROOM: 'Phòng ngủ', LIVING_ROOM: 'Phòng khách', KITCHEN: 'Nhà bếp',
  MARKET: 'Chợ', GARDEN: 'Khu vườn', ZOO: 'Sở thú', STREET: 'Đường phố', MAGIC_PLAYGROUND: 'Giữ bố cục chung',
}
const zones = {
  GENERAL_DISPLAY: 'Vùng trưng bày chung', DESK: 'Bàn học', TABLE: 'Mặt bàn', SHELF: 'Kệ', FLOOR: 'Sàn',
  WALL: 'Tường', CABINET: 'Tủ', BASKET: 'Giỏ', COUNTER: 'Mặt quầy', BED: 'Giường', GROUND: 'Mặt đất',
  TREE: 'Trên cây', ROAD: 'Đường', SKY: 'Bầu trời', WATER: 'Dưới nước',
}

export function useVocabularyClassification(source) {
  const key = source ? JSON.stringify(source) : null
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    const { path, body } = JSON.parse(key)
    fetchJson(path, body, controller.signal, undefined, { readOnly: true, expected: data => Array.isArray(data?.entries) }).then(data => {
      if (!controller.signal.aborted) setResult({ key, data })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key, error: true })
    })
    return () => controller.abort()
  }, [key])
  if (!key) return null
  return result?.key === key ? result : { pending: true }
}

export function VocabularyClassification({ result }) {
  if (!result) return null
  if (result.pending) return <small role="status">Đang phân loại từ đã chọn…</small>
  if (result.error) return <small role="status">Chưa tải được phân loại. Cô vẫn có thể mở phòng.</small>
  const { topic, scene, classified, entries, declaredTopic } = result.data
  return <div className="playground-classification" key={result.key}>
    <p><strong>Chủ đề nhận diện</strong> {topics[topic]} · <strong>Bối cảnh đề xuất</strong> {scenes[scene]} · {classified}/{entries.length} từ đã phân loại</p>
    <details>
      <summary>Xem phân loại</summary>
      {declaredTopic && <p>Chủ đề ghi trong giáo trình · {declaredTopic}</p>}
      <ul>
        {entries.map((item, index) => <li key={item.vocabularyId + ':' + index}>
          <strong lang="en">{item.word}</strong> · {categories[item.category]}
          {item.ambiguous ? ' · Có nhiều nghĩa' : ''} · {item.preferredZones.map(zone => zones[zone]).join(', ')}
        </li>)}
      </ul>
    </details>
  </div>
}
