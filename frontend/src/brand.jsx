import React, { useState } from 'react'
import { BRAND_ICON, BRAND_NAME } from './brand.js'

export function BrandMark({ logoUrl, className = '' }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const custom = Boolean(logoUrl && logoUrl !== BRAND_ICON && failedUrl !== logoUrl)
  return <span className={['brand-mark', className].filter(Boolean).join(' ')}
    data-custom={custom || undefined} aria-hidden="true">
    <img src={custom ? logoUrl : BRAND_ICON} alt="" width="44" height="44"
      onError={custom ? () => setFailedUrl(logoUrl) : undefined} />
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
