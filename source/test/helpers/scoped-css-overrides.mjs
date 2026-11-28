import assert from 'node:assert/strict';
// Legacy absolute ban predates the scoped shop drawers, native select enhancement
// and reduced-motion overrides. Permit only named properties on storefront descendants;
// never permit global important rules, or hiding the keyboard focus indicator
// without its replacement on the enclosing search control.
export function assertScopedImportantOverrides(css){
  const source=css.replace(/\/\*[\s\S]*?\*\//g,'');
  const properties=new Set(['border','border-radius','outline','background','box-shadow','object-fit','padding-inline-start','position','width','height','min-height','padding','animation','transition','scroll-behavior','content','display','opacity','border-color']);
  let total=0;
  for(const [,rawSelector,body] of source.matchAll(/([^{}]+)\{([^{}]*!\s*important\b[^{}]*)\}/gi)){
    for(const selector of rawSelector.trim().split(/,(?![^()]*\))/)){
      assert.match(selector.trim(),/^body(?:\.is-storefront-app|\[data-motion=off\]\.is-storefront-app)\s+[^{}]+$/,'important override must be scoped to a storefront descendant');
    }
    for(const [,property] of body.matchAll(/(?:^|;)\s*([-\w]+)\s*:\s*[^;{}]*?!\s*important\b/gi)){
      total++;
      assert.ok(properties.has(property),'unexpected important property: '+property);
      if(property==='outline') assert.match(rawSelector,/form\.search\[role="search"\] input\[data-search-input\]/);
    }
  }
  assert.equal(total,(source.match(/!\s*important\b/gi)||[]).length,'every important declaration must be audited');
  assert.match(source,/form\.search\[role="search"\]:focus-within\{[^}]*box-shadow:/);
  assert.match(source,/@media\(prefers-reduced-motion:reduce\)[\s\S]*?animation:none!important;transition:none!important/);
}
