import { ArrowUpRight, Play } from 'lucide-react'
import { cn } from '../../lib/utils.js'

type StorePost = Readonly<{
  title:string, body:string, expiry:string, image:string, video:boolean,
  link:string, product:string, productId:number, options:number, available:number
}>

function Poster({post, position}: {post: StorePost, position:number}) {
  const extent = {width:720, height:1080}
  if (!post.video) {
    return <img {...extent} alt="" data-fallback-src="/assets/story.svg"
      loading={position > 1 ? 'lazy' : 'eager'} decoding="async" src={post.image}/>
  }
  // No URL in src until the reel controller observes a visible clip.
  return <video {...extent} preload="none" muted playsInline loop
    aria-hidden="true" data-clip={post.image}/>
}

function Entry({post, position}: {post:StorePost, position:number}) {
  const product = {
    'data-story-product-id':post.productId,
    'data-story-product-url':post.product,
    'data-story-product-variants':post.options,
    'data-story-product-stock':post.available
  }
  const viewer = {
    'data-story-index':position, 'data-story-image':post.image,
    'data-story-title':post.title, 'data-story-expiry':post.expiry,
    'data-story-body':post.body, 'data-story-link-url':post.link,
    'data-story-video':post.video ? post.image : undefined
  }
  return <button type="button" className={cn('story-tile','es:overflow-hidden es:relative es:shrink-0')}
    aria-haspopup="dialog" data-story-open="" {...product} {...viewer}>
    <Poster post={post} position={position}/>
    <span className="story-index" aria-hidden="true">
      {post.video ? <Play size={14} fill="currentColor"/> : null}
      {(position+1).toString().padStart(2,'0')}
    </span>
    <span className="story-caption">
      <strong data-no-translate="" dir="auto">{post.title}</strong>
      <span aria-hidden="true" className="story-enter"><ArrowUpRight size={21}/></span>
    </span>
  </button>
}

export function StoreReel({items}:{items:readonly StorePost[]}) {
  const controls = items.map((post,i)=><Entry key={i} position={i} post={post}/>)
  return <div dir="ltr" data-story-window="" className="story-window">
    <div className="story-belt"><div data-story-group="" className="story-group">{controls}</div></div>
  </div>
}
