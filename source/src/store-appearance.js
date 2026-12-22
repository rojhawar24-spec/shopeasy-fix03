// Customer-facing appearance preferences. All persisted inputs are allowlisted before
// interpolation into a self-hosted CSS response; never embed arbitrary manager CSS.
export const APPEARANCE_SWITCHES = Object.freeze({
  darkMode: true,
  motion: true,
  quickView: true,
  compare: true,
  stickyPurchase: true,
  freeShipping: false,
  newsletter: false,
  reviews: false,
  stockAlerts: false,
  cartDrawer: false,
  filterChips: true
});
export const DEFAULT_APPEARANCE = Object.freeze({
  brandPrimary: '#244C40', brandAccent: '#D8B68A', font: 'inter', logo: '',
  freeShippingMinimum: 0,
  ...APPEARANCE_SWITCHES
});
export const allowedFonts = Object.freeze(['inter','system','editorial']);
const HEX = /^#[0-9a-fA-F]{6}$/;
const isHex = value => typeof value === 'string' && HEX.test(value);
export function safeHex(value, fallback){ return isHex(value) ? value.toUpperCase() : fallback; }
const luminance = value => {
  const rgb = [1,3,5].map(index => parseInt(value.slice(index,index+2),16)/255)
    .map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));
  return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
};
// Buttons and links on the primary colour carry white labels; minimum AA contrast.
export function validPrimary(value){ return isHex(value) && (1.05/(luminance(value)+0.05)) >= 4.5; }
export function normalizeAppearance(record={}) {
  const out={...DEFAULT_APPEARANCE};
  out.brandPrimary=validPrimary(record.brandPrimary)?record.brandPrimary.toUpperCase():DEFAULT_APPEARANCE.brandPrimary;
  out.brandAccent=safeHex(record.brandAccent,DEFAULT_APPEARANCE.brandAccent);
  out.font=allowedFonts.includes(record.font)?record.font:DEFAULT_APPEARANCE.font;
  out.logo=typeof record.logo==='string' && /^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp)$/.test(record.logo) ? record.logo : '';
  const amount=Number(record.freeShippingMinimum);
  out.freeShippingMinimum=Number.isSafeInteger(amount)&&amount>=0&&amount<=100000000 ? amount : 0;
  for(const [key,defaultValue] of Object.entries(APPEARANCE_SWITCHES)){
    const v=record[key]; out[key]= v===undefined ? defaultValue : v===true||v==='1';
  }
  return out;
}
export function appearanceCss(record){
  const a=normalizeAppearance(record);
  const font = a.font==='system' ? 'system-ui,-apple-system,"Segoe UI",sans-serif'
    : a.font==='editorial' ? 'Georgia,"Times New Roman",serif'
      : '"Inter",system-ui,sans-serif';
  // Status colours are deliberately independent of the manager's brand palette:
  // white text on these dark colours remains legible in light and dark mode.
  return `:root{--brand-primary:${a.brandPrimary};--brand-highlight:${a.brandAccent};--brand-font:${font};}
body.is-storefront-app .se-ribbon-stack{position:absolute;inset-block-start:12px;inset-inline-start:0;inset-inline-end:auto;z-index:3;display:flex;flex-direction:column;align-items:flex-start;gap:4px;pointer-events:none;max-inline-size:calc(100% - 44px);margin:0;padding:0;}
body.is-storefront-app .se-ribbon-stack[dir=rtl]{direction:rtl;}
body.is-storefront-app .se-ribbon-stack .se-product-ribbon{display:inline-flex;align-items:center;justify-content:center;min-block-size:24px;min-inline-size:48px;box-sizing:border-box;padding:4px 16px 4px 10px;color:#fff;font-size:clamp(.68rem,1vw,.8rem);line-height:1.2;font-weight:750;font-variant-numeric:tabular-nums;white-space:nowrap;clip-path:polygon(0 0,100% 0,calc(100% - 6px) 50%,100% 100%,0 100%);}
body.is-storefront-app .se-ribbon-stack[dir=rtl] .se-product-ribbon{padding:4px 10px 4px 16px;clip-path:polygon(0 0,100% 0,100% 100%,0 100%,6px 50%);}
body.is-storefront-app .se-product-ribbon.se-ribbon-sale{background:#a5233d;}
body.is-storefront-app .se-product-ribbon.se-ribbon-new{background:#205b47;}
body.is-storefront-app .se-ribbon-stack .product-badge{align-self:flex-start;margin-inline-start:6px;max-inline-size:100%;}
body.is-storefront-app .se-ribbon-stack .product-badge.out{font-size:.65rem;}
@media(max-width:600px){body.is-storefront-app .se-ribbon-stack{inset-block-start:8px;gap:3px;}body.is-storefront-app .se-ribbon-stack .se-product-ribbon{min-block-size:22px;min-inline-size:40px;padding-block:3px;font-size:.68rem;}}
@media(forced-colors:active){body.is-storefront-app .se-ribbon-stack .se-product-ribbon{clip-path:none;border:1px solid CanvasText;background:Canvas;color:CanvasText;}}
`;

}
