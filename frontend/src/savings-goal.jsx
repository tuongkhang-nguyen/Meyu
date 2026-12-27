import React, { lazy, Suspense } from 'react'

// Hình món đồ khá nặng nên chỉ tải khi bé có món đang ghim. Tải lỗi thì bỏ qua, phòng học vẫn chạy.
const WishGoal = lazy(() => import('./kid-world/wish-goal.jsx').then(module => ({ default: module.WishGoal }), () => ({ default: () => null })))

export function SavingsGoal({ savings, avatar }) {
  return savings?.wish ? <Suspense fallback={null}><WishGoal savings={savings} avatar={avatar} /></Suspense> : null
}
