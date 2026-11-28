import React, { useState } from 'react'
import { Rss } from 'lucide-react'

interface FeedIconProps {
  url?: string | null
  size: number
  title?: string
}

export const FeedIcon: React.FC<FeedIconProps> = ({ url, size, title }) => {
  const [failed, setFailed] = useState(false)

  if (!url || failed) {
    return (
      <span
        className="sidebar-symbol"
        title={title}
        style={{
          width: size,
          height: size,
          borderRadius: 4,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--nnw-accent-soft)',
          color: 'var(--nnw-accent)',
          flexShrink: 0
        }}
      >
        <Rss size={Math.max(10, Math.round(size * 0.62))} strokeWidth={2.2} />
      </span>
    )
  }

  const src = url.startsWith('data:') ? url : `nnw-icon://icon?url=${encodeURIComponent(url)}`
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className="feed-icon-img"
      style={{ width: size, height: size, borderRadius: 4 }}
      onError={() => setFailed(true)}
    />
  )
}
