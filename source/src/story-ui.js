import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FashionVideoMarquee from '../generated/order-ui/components/ui/fashion-video-marquee.js';

export function renderStoryMarquee(items) {
  return renderToStaticMarkup(createElement(FashionVideoMarquee, {items}));
}
