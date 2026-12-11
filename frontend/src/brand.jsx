import React, { useEffect, useState } from 'react'
import { BRAND_ICON, BRAND_NAME } from './brand.js'

export function BrandMark({ logoUrl, className = '' }) {
  return <BrandImage key={logoUrl ?? BRAND_ICON} logoUrl={logoUrl} className={className} />
}

function BrandImage({ logoUrl, className }) {
  const [failed, setFailed] = useState(0)
  const hasCustom = Boolean(logoUrl && logoUrl !== BRAND_ICON)
  const custom = hasCustom && failed === 0
  const exhausted = failed >= (hasCustom ? 2 : 1)
  useEffect(() => {
    if (!failed) return
    const retry = () => setFailed(0)
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [failed])

  return <span className={['brand-mark', className].filter(Boolean).join(' ')}
    data-custom={custom || undefined} aria-hidden="true">
    {exhausted ? <span className="brand-mark-fallback">M</span>
      : <img key={custom ? logoUrl : BRAND_ICON} src={custom ? logoUrl : BRAND_ICON} alt="" width="44" height="44"
          onError={() => setFailed(failed + 1)} />}
  </span>
}

export function BrandName({ name = BRAND_NAME, className = '', as: Tag = 'span' }) {
  return <Tag className={['brand-name', className].filter(Boolean).join(' ')} data-default={name === BRAND_NAME || undefined}>
    {name}
  </Tag>
}

export function BrandIdentity({ name, logoUrl }) {
  return <><BrandMark logoUrl={logoUrl} /><BrandName name={name} /></>
}
