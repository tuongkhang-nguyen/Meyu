import { base } from './base.js'
import React, { useEffect } from 'react'
import { useWebsiteBranding } from './website.jsx'
import { useRouteUrl } from './navigation.js'

export function WorkspaceCrumbs({ parents = [], current, label = 'Đường dẫn' }) {
  return <nav className="workspace-crumbs" aria-label={label}>
    <a href={base + '/'}>Trang chủ</a>
    {parents.map(({ href, label: name }) => <a key={href} href={href} data-restore-scroll>{name}</a>)}
    <span aria-current="page">{current}</span>
  </nav>
}

export function useWorkspaceTitle(label) {
  const { name } = useWebsiteBranding()
  const url = useRouteUrl()
  useEffect(() => { if (label) document.title = label + ' · ' + name }, [label, name, url])
}
