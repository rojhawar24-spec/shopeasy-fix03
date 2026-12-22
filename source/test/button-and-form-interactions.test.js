import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const viewsRoot = path.join(root, 'views');
const appJs = fs.readFileSync(path.join(root, 'public/js/app.js'), 'utf8');
// MFA setup intentionally has a small page-specific script so QR controls do not
// get coupled to all storefront interactions. Validate handlers in that script too.
const mfaSetupJs = fs.readFileSync(path.join(root, 'public/js/mfa-setup.js'), 'utf8');
const retailJs = fs.readFileSync(path.join(root, 'public/js/retail-2027.js'), 'utf8');
const photoZoomJs = fs.readFileSync(path.join(root, 'public/js/product-photo-zoom.js'), 'utf8');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : entry.isFile() && file.endsWith('.ejs') ? [file] : [];
  });
}

const templates = walk(viewsRoot).map((file) => ({
  file,
  source: fs.readFileSync(file, 'utf8'),
}));

// EJS expressions can contain `>` before the real HTML tag terminator. Skip
// `<% ... %>` blocks so the scanner inspects the complete HTML opening tag.
function openingTags(source, tagName) {
  const out = [];
  const startPattern = new RegExp(`<${tagName}\\b`, 'gi');
  for (const match of source.matchAll(startPattern)) {
    let index = match.index + match[0].length;
    while (index < source.length) {
      if (source.startsWith('<%', index)) {
        const end = source.indexOf('%>', index + 2);
        if (end < 0) break;
        index = end + 2;
        continue;
      }
      if (source[index] === '>') {
        out.push({ index: match.index, tag: source.slice(match.index, index + 1) });
        break;
      }
      index += 1;
    }
  }
  return out;
}

test('EJS templates do not nest HTML forms', () => {
  const nested = [];
  for (const template of templates) {
    let depth = 0;
    const tokens = [
      ...[...template.source.matchAll(/<form\b[^>]*>/gis)].map((match) => ({ index: match.index, type: 'open' })),
      ...[...template.source.matchAll(/<\/form\s*>/gis)].map((match) => ({ index: match.index, type: 'close' })),
    ].sort((a, b) => a.index - b.index);

    for (const token of tokens) {
      if (token.type === 'open') {
        if (depth > 0) nested.push(`${path.relative(root, template.file)}:${template.source.slice(0, token.index).split('\n').length}`);
        depth += 1;
      } else {
        depth = Math.max(0, depth - 1);
      }
    }
  }
  assert.deepEqual(nested, [], `Nested forms are invalid HTML and can send buttons to the wrong action:\n${nested.join('\n')}`);
});

test('every non-submit button in EJS has a matching app.js interaction handler', () => {
  const missing = [];
  const homeLoginJs = fs.readFileSync(path.join(root, 'public/js/home-login.js'), 'utf8');
  const cartStudioJs = fs.readFileSync(path.join(root, 'public/js/cart-studio.js'), 'utf8');
  const checkoutAutoJs = fs.readFileSync(path.join(root, 'public/js/checkout-auto-price-v1.js'), 'utf8');
  const railControls = [
  ["data-rail-play", "home-arrivals", "play"],
  ["data-rail-forward", "home-arrivals", "next"],
  ["data-rail-back", "home-arrivals", "back"],
  ["data-rail-close", "home-arrivals", "closeDetail"],
  ["data-rail-item", "home-arrivals", "button"]
  ];
  const scopedHandlers = [
  ...railControls,
  [
    "data-design-reset",
    "manager-content-easy",
    "reset"
  ],
  [
    "data-category-reset",
    "manager-categories-easy",
    "reset"
  ],
  [
    "data-gallery-add",
    "product-image-preview",
    "addButton"
  ],
  [
    "data-gallery-clear",
    "product-image-preview",
    "clearButton"
  ],
  [
    "data-home-category-left",
    "category-scroll",
    "left"
  ],
  [
    "data-home-category-right",
    "category-scroll",
    "right"
  ],
  [
    "data-manager-nav-toggle",
    "manager-workspace-easy",
    "toggle"
  ],
  [
    "data-manager-nav-clear",
    "manager-workspace-easy",
    "clear"
  ],
  [
    "data-spotlight-toggle",
    "home-spotlight",
    "toggle"
  ],
  [
    "data-spotlight-prev",
    "home-spotlight",
    "prev"
  ],
  [
    "data-spotlight-next",
    "home-spotlight",
    "next"
  ],
  [
    "data-spotlight-go",
    "home-spotlight",
    "dot"
  ],
  [
    "data-record-reset",
    "manager-content-easy",
    "reset"
  ],
  [
    "data-news-prev",
    "product-news",
    "prev"
  ],
  [
    "data-news-toggle",
    "product-news",
    "toggle"
  ],
  [
    "data-news-next",
    "product-news",
    "next"
  ],
  [
    "data-shop-category-left",
    "shop-category-nav",
    "left"
  ],
  [
    "data-shop-category-right",
    "shop-category-nav",
    "right"
  ]
].map(([attribute,script,listenerVariable])=>({
    attribute, source:script, handler:new RegExp(String.raw`\b${listenerVariable}(?:\?\.)?\.?addEventListener\('click'`)
  }));
  const scopedSources=Object.fromEntries([...new Set(scopedHandlers.map(item=>item.source))].map(name=>[name,fs.readFileSync(path.join(root,'public/js',name+'.js'),'utf8')]));
  for(const [attribute,script] of [["data-design-reset","manager-content-easy"],["data-category-reset","manager-categories-easy"],["data-gallery-add","product-image-preview"],["data-gallery-clear","product-image-preview"],["data-home-category-left","category-scroll"],["data-home-category-right","category-scroll"],["data-manager-nav-toggle","manager-workspace-easy"],["data-manager-nav-clear","manager-workspace-easy"],["data-spotlight-toggle","home-spotlight"],["data-spotlight-prev","home-spotlight"],["data-spotlight-next","home-spotlight"],["data-spotlight-go","home-spotlight"],["data-record-reset","manager-content-easy"],["data-news-prev","product-news"],["data-news-toggle","product-news"],["data-news-next","product-news"],["data-shop-category-left","shop-category-nav"],["data-shop-category-right","shop-category-nav"]]){
    assert.ok(scopedSources[script].includes('['+attribute+']'),attribute+' is selected by '+script);
    assert.ok(fs.readFileSync(path.join(viewsRoot,'partials/footer.ejs'),'utf8').includes('/js/'+script+'.js?v='),script+' must be loaded by the shell');
  }
  const home = fs.readFileSync(path.join(viewsRoot, 'home.ejs'), 'utf8');
  for(const [attribute,script] of railControls){
    assert.ok(home.includes(attribute) && home.includes('/js/'+script+'.js?v='));
    assert.ok(scopedSources[script].includes('['+attribute+']'),attribute+' is selected by '+script);
  }
  const handlers = [
    ...scopedHandlers,
    { attribute:'data-colour-preset', handler:/querySelectorAll\('\[data-colour-preset\]'\)\.forEach\(button=>button\.addEventListener\('click'/ },
    { attribute:'data-add-variant-colour', handler:/querySelectorAll\('\[data-add-variant-colour\]'\)\.forEach\(b=>b\.addEventListener\('click'/ },
    { attribute:'data-add-custom-colour', handler:/querySelector\('\[data-add-custom-colour\]'\)\?\.addEventListener\('click'/ },
    { attribute:'data-cart-quantity-revert', handler:/revert\?\.addEventListener\('click',\(\)=>\{if\(busy\)return;input\.value=input\.defaultValue;syncDraft\(\);input\.focus\(\);\}\)/,source:'cart-studio' },
    { attribute:'data-cart-remove-cancel', handler:/cancel\.addEventListener\('click'/,source:'cart-studio' },
    { attribute:'data-cart-remove-confirm', handler:/confirm\.addEventListener\('click'/,source:'cart-studio' },
    { attribute:'data-checkout-price-retry', handler:/retry=form\.querySelector\('\[data-checkout-price-retry\]'\)[\s\S]*?retry\?\.addEventListener\('click',\(\)=>\{if\(reviewRequired\)\{window\.location\.assign\('\/cart'\);return;\}schedule\(\);\}\)/,source:'checkout-auto' },
    { attribute:'data-cart-confirmation-close', handler:/close=notice\.querySelector\('\[data-cart-confirmation-close\]'\)[\s\S]*?close\.addEventListener\('click',dismiss\)/ },
    { attribute:'data-product-qty-step', handler:/steps=\[\.\.\.form\.querySelectorAll\('\[data-product-qty-step\]'\)\][\s\S]*?b\.addEventListener\('click'/ },
    { attribute:'data-filter-close', handler:/close=panel\.querySelector\('\[data-filter-close\]'\)[\s\S]*?close\?\.addEventListener\('click'/ },
    { attribute:'data-cinema-pause', handler:/pause\.addEventListener\('click'/ },
    { attribute:'data-cinema-open', handler:/querySelector\('\[data-cinema-open\]'\)\.addEventListener\('click'/ },
    { attribute:'data-cinema-prev', handler:/querySelector\('\[data-cinema-prev\]'\)\.addEventListener\('click'/ },
    { attribute:'data-cinema-next', handler:/querySelector\('\[data-cinema-next\]'\)\.addEventListener\('click'/ },
    { attribute: 'data-copy-recovery', handler: /querySelector\('\[data-copy-recovery\]'\)[\s\S]*?copyCode\.addEventListener\('click'[\s\S]*?navigator\.clipboard\.writeText\(savedCode\.value\)/ },
    { attribute: 'data-password-toggle', handler: /toggle\.addEventListener\('click'/, source:'home-login' },
    { attribute: 'data-story-open', handler: /storyButtons\.forEach\([\s\S]*?addEventListener\('click'/ },
    { attribute: 'data-story-close', handler: /close\.addEventListener\('click'/ },
    { attribute: 'data-story-prev', handler: /previous\.addEventListener\('click'/ },
    { attribute: 'data-story-next', handler: /next\.addEventListener\('click'/ },
    { attribute: 'data-cart-qty-step', handler: /querySelectorAll\('\.cart-qty-stepper \[data-cart-qty-step\]'\)[\s\S]*?addEventListener\('click'/ },
    { attribute: 'data-shop-filter-toggle', handler: /toggle\.addEventListener\('click'/ },
    { attribute: 'data-menu-toggle', handler: /menu\.addEventListener\('click'/ },
    { attribute: 'data-search-toggle', handler: /searchToggle\.addEventListener\('click'/ },
    { attribute: 'data-search-close', handler: /mobileSearchClose\?\.addEventListener\('click'/ },
    { attribute: 'data-wishlist-toggle', handler: /querySelectorAll\('\[data-wishlist-toggle\]'\)/ },
    { attribute: 'data-ai-ask', handler: /ask\.addEventListener\('click'/ },
    { attribute: 'data-print-order', handler: /querySelectorAll\('\[data-print-order\]'\)/ },
    { attribute: 'data-smart-back', handler: /querySelectorAll\('\[data-smart-back\]'\)/ },
    { attribute: 'data-variant-remove', handler: /querySelectorAll\('\[data-variant-remove\]'\)/ },
    { attribute: 'data-variant-add', handler: /querySelector\('\[data-variant-add\]'\)[\s\S]*?addEventListener\('click'/ },
    { attribute: 'data-variant-preset', handler: /querySelectorAll\('\[data-variant-preset\]'\)[\s\S]*?addEventListener\('click'/ },
    { attribute: 'data-generate-matrix', handler: /querySelector\('\[data-generate-matrix\]'\)\?\.addEventListener\('click'/ },
    { attribute: 'data-gallery-image', handler: /querySelectorAll\('\[data-gallery-image\]'\)[\s\S]*?addEventListener\('click'/ },
    { attribute: 'data-cookie-open', handler: /querySelectorAll\('\[data-cookie-open\]'\)[\s\S]*?addEventListener\('click', openCookiePreferences\)/ },
    { attribute: 'data-cookie-accept', handler: /querySelectorAll\('\[data-cookie-accept\]'\)[\s\S]*?addEventListener\('click'/ },
    { attribute: 'data-cookie-reject', handler: /querySelectorAll\('\[data-cookie-reject\]'\)[\s\S]*?addEventListener\('click'/ },
    { attribute: 'data-cookie-customize', handler: /querySelectorAll\('\[data-cookie-customize\]'\)[\s\S]*?addEventListener\('click', openCookiePreferences\)/ },
    { attribute: 'data-cookie-close', handler: /querySelectorAll\('\[data-cookie-close\]'\)[\s\S]*?addEventListener\('click'/ },
    { attribute: 'data-cookie-save', handler: /querySelector\('\[data-cookie-save\]'\)\?\.addEventListener\('click'/ },
    { attribute: 'data-cookie-reset', handler: /querySelector\('\[data-cookie-reset\]'\)\?\.addEventListener\('click'/ },
    { attribute: 'class="nav-category-trigger"', handler: /trigger\.addEventListener\('click'/ },
    // These progressive-enhancement controls are handled in retail-2027.js,
    // which is loaded by the shared footer; they must not be treated as dead buttons.
    { attribute: 'data-cart-drawer-close', handler: /const close=q\('\[data-cart-drawer-close\]'\);[\s\S]*?const closeDrawer=\(\)=>\{\s*if\(!drawer\.open\)return;\s*invalidateRequest\(\);\s*drawer\.close\(\);[\s\S]*?restoreOpenerFocus\(\);\s*\};[\s\S]*?close\.addEventListener\('click',closeDrawer\)/, source:'retail' },
    { attribute: 'data-language-suggestion-dismiss', handler: /data-language-suggestion-dismiss[\s\S]*?addEventListener\('click'/, source:'retail' },
    { attribute: 'data-quick-close', handler: /data-quick-close[\s\S]*?addEventListener\('click'/, source:'retail' },
    { attribute: 'data-compare-open', handler: /compareButton\.addEventListener\('click'/, source:'retail' },
    { attribute: 'data-compare-close', handler: /data-compare-close[\s\S]*?addEventListener\('click'/, source:'retail' },
    { attribute: 'data-theme-toggle', handler: /themeButtons[\s\S]*?button\.addEventListener\('click'/, source:'retail' },
    { attribute: 'data-detail-copy', handler: /copy\.addEventListener\('click',\s*async/, source:'photo-zoom' },
    { attribute: 'data-product-photo-close', handler: /close\.addEventListener\('click',\s*\(\)\s*=>\s*dialog\.close\(\)\)/, source:'photo-zoom' },
    { attribute: 'data-quick-view', handler: /closest\('\[data-quick-view\]'\)/, source:'retail' },
    { attribute: 'data-compare-add', handler: /closest\('\[data-compare-add\]'\)/, source:'retail' },
    { attribute: 'data-purchase-focus', handler: /mobilePurchase[\s\S]*?addEventListener\('click'/, source:'retail' },
    { attribute: 'data-arrival-rail-prev', handler: /previous\.addEventListener\('click',\(\)=>manualMove\(-1\)\)/, source:'retail' },
    { attribute: 'data-arrival-rail-next', handler: /next\.addEventListener\('click',\(\)=>manualMove\(1\)\)/, source:'retail' },

  ];
  const pageSpecificHandlers = [
    { attribute: 'id="mfa-download-qr"', handler: /downloadButton\.addEventListener\('click'/ },
    { attribute: 'id="mfa-copy-key"', handler: /copyButton\.addEventListener\('click'/ },
  ];

  for (const template of templates) {
    for (const match of openingTags(template.source, 'button')) {
      const tag = match.tag;
      if (!/\btype\s*=\s*(["'])button\1/i.test(tag)) continue;
      if (/\bdisabled(?:\s|>|$)/i.test(tag)) continue;
      const registered = handlers.some(({ attribute, handler, source }) => tag.includes(attribute) && handler.test(source === 'home-login' ? homeLoginJs : source === 'photo-zoom' ? photoZoomJs : source === 'retail' ? retailJs : source === 'cart-studio' ? cartStudioJs : source === 'checkout-auto' ? checkoutAutoJs : scopedSources[source] || appJs))
        || pageSpecificHandlers.some(({ attribute, handler }) => tag.includes(attribute) && handler.test(mfaSetupJs));
      if (!registered) {
        const line = template.source.slice(0, match.index).split('\n').length;
        missing.push(`${path.relative(root, template.file)}:${line} ${tag.replace(/\s+/g, ' ').slice(0, 160)}`);
      }
    }
  }
  assert.deepEqual(missing, [], `Buttons without a known frontend click handler:\n${missing.join('\n')}`);
});

test('quick-restock forms are independent from product-save and refresh CSRF before submitting', () => {
  const productForm = fs.readFileSync(path.join(viewsRoot, 'admin/product-form.ejs'), 'utf8');
  const firstRestock = productForm.indexOf('action="/admin/products/restock"');
  const productSave = productForm.indexOf('action="/admin/products/save"');
  assert.ok(firstRestock >= 0, 'variant quick-restock action should exist');
  assert.ok(productSave > firstRestock, 'quick-restock controls must be outside and before the product-save form');
  assert.equal((productForm.match(/action="\/admin\/products\/restock"[^>]*data-refresh-csrf/g) || []).length, 1,
    'the unified variant/simple restock form must refresh its CSRF token');
  assert.match(productForm,/name="batch" value="1"/);
  assert.match(productForm,/name="quantities"/);
  assert.match(productForm,/name="quantity"/);
  assert.equal((productForm.match(/action="\/admin\/products\/save"/g) || []).length, 1,
    'there should be exactly one product-save form');
});

test('static preview search, mobile menu and clear-search buttons have click/submit handlers', () => {
  const preview = fs.readFileSync(path.join(root, 'PREVIEW.html'), 'utf8');
  assert.match(preview, /id="preview-search-form"/);
  assert.match(preview, /querySelector\('#preview-search-form'\)/);
  assert.match(preview, /form\?\.addEventListener\('submit'/);
  assert.match(preview, /data-menu-toggle/);
  assert.match(preview, /menu\?\.addEventListener\('click'/);
  assert.match(preview, /id="preview-clear-search"/);
  assert.match(preview, /querySelector\('#preview-clear-search'\)\?\.addEventListener\('click'/);
});
