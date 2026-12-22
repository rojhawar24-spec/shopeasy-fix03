import { ArrowUpRight, Play } from 'lucide-react'

export type Story = {
  title: string
  body: string
  image: string
  video: boolean
  expiry: string
  product: string
  productId: number
  available: number
  options: number
  link: string
}

// Render only the selected store's active items. The browser handles media
// visibility, playback and keyboard navigation without a hydration bundle.
export default function FashionVideoMarquee({ items }: { items: Story[] }) {
  return <div className="story-window" data-story-window="" dir="ltr">
    <div className="story-belt">
      <div className="story-group" data-story-group="">
        {items.map((s, index) => (
          <button type="button" className="story-tile es:relative es:shrink-0 es:overflow-hidden"
            key={index} data-story-open="" data-story-index={index} aria-haspopup="dialog"
            data-story-title={s.title} data-story-body={s.body} data-story-expiry={s.expiry}
            data-story-product-url={s.product} data-story-product-id={s.productId}
            data-story-product-stock={s.available} data-story-product-variants={s.options}
            data-story-image={s.image} data-story-video={s.video ? s.image : undefined}
            data-story-link-url={s.link}>
            {s.video ? <video data-clip={s.image} aria-label={s.title} aria-hidden="true"
              muted loop playsInline preload="none" width="720" height="1080" />
              : <img alt="" src={s.image} width="720" height="1080" decoding="async"
                 loading={index < 2 ? 'eager' : 'lazy'} data-fallback-src="/assets/story.svg" />}
            <span className="story-index" aria-hidden="true">
              {s.video && <Play size={14} fill="currentColor" />} {String(index + 1).padStart(2,'0')}
            </span>
            <span className="story-caption">
              <strong dir="auto" data-no-translate="">{s.title}</strong>
              <span className="story-enter" aria-hidden="true"><ArrowUpRight size={21}/></span>
            </span>
          </button>
        ))}
      </div>
    </div>
  </div>
}
