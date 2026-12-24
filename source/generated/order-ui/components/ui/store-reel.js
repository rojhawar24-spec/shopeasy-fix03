import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowUpRight, Play } from 'lucide-react';
import { cn } from '../../lib/utils.js';
function Poster({ post, position }) {
    const extent = { width: 720, height: 1080 };
    if (!post.video) {
        return _jsx("img", { ...extent, alt: "", "data-fallback-src": "/assets/story.svg", loading: position > 1 ? 'lazy' : 'eager', decoding: "async", src: post.image });
    }
    // No URL in src until the reel controller observes a visible clip.
    return _jsx("video", { ...extent, preload: "none", muted: true, playsInline: true, loop: true, "aria-hidden": "true", "data-clip": post.image });
}
function Entry({ post, position }) {
    const product = {
        'data-story-product-id': post.productId,
        'data-story-product-url': post.product,
        'data-story-product-variants': post.options,
        'data-story-product-stock': post.available
    };
    const viewer = {
        'data-story-index': position, 'data-story-image': post.image,
        'data-story-title': post.title, 'data-story-expiry': post.expiry,
        'data-story-body': post.body, 'data-story-link-url': post.link,
        'data-story-video': post.video ? post.image : undefined
    };
    return _jsxs("button", { type: "button", className: cn('story-tile', 'es:overflow-hidden es:relative es:shrink-0'), "aria-haspopup": "dialog", "data-story-open": "", ...product, ...viewer, children: [_jsx(Poster, { post: post, position: position }), _jsxs("span", { className: "story-index", "aria-hidden": "true", children: [post.video ? _jsx(Play, { size: 14, fill: "currentColor" }) : null, (position + 1).toString().padStart(2, '0')] }), _jsxs("span", { className: "story-caption", children: [_jsx("strong", { "data-no-translate": "", dir: "auto", children: post.title }), _jsx("span", { "aria-hidden": "true", className: "story-enter", children: _jsx(ArrowUpRight, { size: 21 }) })] })] });
}
export function StoreReel({ items }) {
    const controls = items.map((post, i) => _jsx(Entry, { position: i, post: post }, i));
    return _jsx("div", { dir: "ltr", "data-story-window": "", className: "story-window", children: _jsx("div", { className: "story-belt", children: _jsx("div", { "data-story-group": "", className: "story-group", children: controls }) }) });
}
