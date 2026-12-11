'use client';
import React, { useState } from 'react'
import { LOT_PLACEHOLDER_IMAGE } from '@/lib/propertyImages'

const ERROR_IMG_SRC =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iODgiIGhlaWdodD0iODgiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgc3Ryb2tlPSIjMDAwIiBzdHJva2UtbGluZWpvaW49InJvdW5kIiBvcGFjaXR5PSIuMyIgZmlsbD0ibm9uZSIgc3Ryb2tlLXdpZHRoPSIzLjciPjxyZWN0IHg9IjE2IiB5PSIxNiIgd2lkdGg9IjU2IiBoZWlnaHQ9IjU2IiByeD0iNiIvPjxwYXRoIGQ9Im0xNiA1OCAxNi0xOCAzMiAzMiIvPjxjaXJjbGUgY3g9IjUzIiBjeT0iMzUiIHI9IjciLz48L3N2Zz4KCg=='

/**
 * Every image in the app goes through here -- there are zero `next/image` imports in `src/`, and
 * that is deliberate: `images: { unoptimized: true }` is half the fix for the 2026-09-04 outage, so
 * the optimizer is off and must stay off (see DEVELOPER_GUIDE.md). That makes this component the only place
 * image loading behaviour can be set app-wide.
 *
 * `loading="lazy"` and `decoding="async"` are therefore defaulted here rather than at call sites.
 * The landing page and the property grid render many photos at once, and without this the browser
 * fetched and decoded every one before first paint, including the ones below the fold.
 *
 * Both are DEFAULTS, not overrides -- `{...rest}` is spread after them, so a call site that needs an
 * eager image (an above-the-fold hero, where lazy loading would delay the LCP rather than help it)
 * passes `loading="eager"` and wins.
 */
export function ImageWithFallback(props: React.ImgHTMLAttributes<HTMLImageElement>) {
  const [didError, setDidError] = useState(false)

  const handleError = () => {
    setDidError(true)
  }

  const { src, alt, style, className, ...rest } = props
  const safeSrc = src === LOT_PLACEHOLDER_IMAGE ? '/images/lot-placeholder.png' : typeof src === 'string' && src.trim().length > 0 ? src : undefined

  return didError ? (
    <div
      className={`inline-block bg-muted text-center align-middle ${className ?? ''}`}
      style={style}
    >
      <div className="flex items-center justify-center w-full h-full">
        <img
          src={ERROR_IMG_SRC}
          alt="Error loading image"
          {...rest}
          data-original-url={typeof src === 'string' ? src : undefined}
        />
      </div>
    </div>
  ) : (
    <img
      src={safeSrc}
      alt={alt}
      className={className}
      style={style}
      loading="lazy"
      decoding="async"
      {...rest}
      onError={handleError}
    />
  )
}
