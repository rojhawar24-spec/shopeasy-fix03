/* ShopEasy V17: preview the selected product cover and compress large photos before upload. */
(() => {
  'use strict';
  const input = document.querySelector('[data-product-cover-input]');
  const preview = document.querySelector('[data-product-cover-preview]');
  if (!(input instanceof HTMLInputElement) || !(preview instanceof HTMLElement)) return;

  const form = input.closest('form');
  const image = preview.querySelector('[data-product-cover-preview-image]');
  const title = preview.querySelector('[data-product-cover-preview-title]');
  const status = preview.querySelector('[data-product-cover-preview-status]');
  if (!(image instanceof HTMLImageElement) || !(title instanceof HTMLElement) || !(status instanceof HTMLElement)) return;

  const MAX_BYTES = 550 * 1024;
  const validTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
  let currentObjectUrl = '';
  let selectionToken = 0;

  const stylePhotos = Array.from(form?.querySelectorAll?.('[data-style-photo]') || []);
  const initialPhoto = stylePhotos[0]?.getAttribute('src');
  function showStyleOptions(src) {
    for (const photo of stylePhotos) photo.src = src || initialPhoto;
  }
  const releasePreviewUrl = () => {
    if (currentObjectUrl) showStyleOptions(initialPhoto);
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = '';
  };
  const showFile = (file) => {
    releasePreviewUrl();
    currentObjectUrl = URL.createObjectURL(file);
    const selectedUrl = currentObjectUrl;
    preview.dataset.previewProcessing = 'true';
    delete preview.dataset.previewInvalid;
    delete preview.dataset.previewQuality;
    image.src = '/assets/product-placeholder.svg';
    status.textContent = 'Checking the selected photo…';
    // Decode only the actual selected file, never the visible fallback image.
    const probe = new Image();
    probe.onload = () => {
      if (currentObjectUrl !== selectedUrl) return;
      delete preview.dataset.previewProcessing;
      const width = probe.naturalWidth, height = probe.naturalHeight;
      if (!width || !height) {
        markInvalid('This photo cannot be opened. Choose a valid JPG, PNG or WebP and try again.');
        return;
      }
      image.src = selectedUrl;
      showStyleOptions(selectedUrl);
      const lowResolution = width < 500 || height < 500;
      const nonSquare = Math.abs(width / height - 1) > 0.1;
      preview.dataset.previewQuality = lowResolution || nonSquare ? 'review' : 'good';
      const issues = [
        lowResolution ? 'Too small: use at least 500 × 500 px for Google Merchant.' : '',
        nonSquare ? 'ShopEasy crops to square. Keep the whole item centred.' : ''
      ].filter(Boolean);
      const baseStatus = `${width} × ${height} px · ${(file.size / 1024).toFixed(0)} KB.`;
      status.textContent = issues.length ? `${baseStatus} PHOTO CHECK: ${issues.join(' ')}` : `${baseStatus} Ready to save.`;
    };
    probe.onerror = () => {
      if (currentObjectUrl !== selectedUrl) return;
      delete preview.dataset.previewProcessing;
      markInvalid('This photo cannot be opened. Choose a valid JPG, PNG or WebP and try again.');
      image.src = '/assets/product-placeholder.svg';
    };
    probe.src = selectedUrl;
    preview.hidden = false;
  };
  const markInvalid = (message) => {
    preview.dataset.previewInvalid = 'true';
    status.textContent = message;
  };
  const resetPreview = () => {
    selectionToken++;
    releasePreviewUrl();
    preview.hidden = true;
    delete preview.dataset.previewProcessing;
    delete preview.dataset.previewInvalid;
    delete preview.dataset.previewQuality;
    image.onload = null;
    image.onerror = null;
    image.removeAttribute('srcset');
    image.src = '/assets/product-placeholder.svg';
    title.textContent = 'Selected product photo';
    status.textContent = 'Select a JPG, PNG or WebP photo. Large photos are optimized automatically.';
    delete preview.dataset.previewInvalid;
  };

  const toBlob = (canvas, type, quality) => new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('IMAGE_ENCODE_FAILED')), type, quality);
  });

  async function optimizeLargeImage(file) {
    if (file.size <= MAX_BYTES) return file;
    if (typeof createImageBitmap !== 'function') throw new Error('IMAGE_OPTIMIZER_UNAVAILABLE');
    const bitmap = await createImageBitmap(file);
    try {
      let scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
      const qualities = [0.86, 0.78, 0.68, 0.58];
      for (let dimensionsAttempt = 0; dimensionsAttempt < 3; dimensionsAttempt++) {
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d', { alpha: true });
        if (!context) throw new Error('IMAGE_CANVAS_UNAVAILABLE');
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(bitmap, 0, 0, width, height);
        for (const quality of qualities) {
          const blob = await toBlob(canvas, 'image/webp', quality);
          if (blob.size <= MAX_BYTES) {
            const baseName = file.name.replace(/\.[^.]+$/, '') || 'product-photo';
            return new File([blob], `${baseName}.webp`, { type: 'image/webp', lastModified: Date.now() });
          }
        }
        scale *= 0.72;
      }
      throw new Error('IMAGE_STILL_TOO_LARGE');
    } finally {
      bitmap.close?.();
    }
  }

  input.addEventListener('change', async () => {
    const token = ++selectionToken;
    releasePreviewUrl();
    delete preview.dataset.previewInvalid;
    delete preview.dataset.previewProcessing;
    delete preview.dataset.previewQuality;
    const originalFile = input.files && input.files[0];
    if (!originalFile) {
      resetPreview();
      return;
    }
    preview.hidden = false;
    if (!originalFile.size) {
      image.src = '/assets/product-placeholder.svg';
      title.textContent = 'This photo is empty';
      markInvalid('Choose a non-empty JPG, PNG or WebP photo.');
      return;
    }
    if (!validTypes.has(originalFile.type)) {
      image.src = '/assets/product-placeholder.svg';
      title.textContent = 'Unsupported photo format';
      markInvalid('Use a JPG, PNG or WebP photo. HEIC and other formats must be converted before upload.');
      return;
    }

    title.textContent = originalFile.name;
    if (originalFile.size <= MAX_BYTES) {
      showFile(originalFile);
      return;
    }

    image.src = '/assets/product-placeholder.svg';
    preview.dataset.previewProcessing = 'true';
    status.textContent = `${(originalFile.size / (1024 * 1024)).toFixed(1)} MiB · Optimizing a copy for upload…`;
    try {
      const optimizedFile = await optimizeLargeImage(originalFile);
      if (token !== selectionToken) return;
      const transfer = new DataTransfer();
      transfer.items.add(optimizedFile);
      input.files = transfer.files;
      delete preview.dataset.previewProcessing;
      delete preview.dataset.previewInvalid;
      showFile(optimizedFile);
      title.textContent = optimizedFile.name;
    } catch {
      if (token !== selectionToken) return;
      delete preview.dataset.previewProcessing;
      image.src = '/assets/product-placeholder.svg';
      title.textContent = 'Photo could not be optimized';
      markInvalid('ShopEasy accepts photos up to 550 KB after optimization. Choose a smaller JPG, PNG or WebP image and try again.');
    }
  });

  // A separate, nameless picker adds to a persistent queue. The original named
  // multipart input remains the single source of files for the server.
  const galleryInput = form?.querySelector('[data-gallery-upload]');
  const queue = form?.querySelector('[data-photo-queue]');
  const picker = queue?.querySelector('[data-gallery-picker]');
  const enhanced = queue?.querySelector('[data-gallery-enhanced]');
  const fallback = queue?.querySelector('[data-gallery-fallback]');
  const addButton = queue?.querySelector('[data-gallery-add]');
  const clearButton = queue?.querySelector('[data-gallery-clear]');
  const count = queue?.querySelector('[data-photo-count]');
  const stagedGallery = form?.querySelector('[data-gallery-stage]');
  const stagedGrid = stagedGallery?.querySelector('[data-gallery-stage-grid]');
  const stagedTitle = stagedGallery?.querySelector('[data-gallery-stage-title]');
  let stagedUrls = [], stagedFiles = [], busy = false;
  const clearStaged = () => {
    for (const url of stagedUrls) URL.revokeObjectURL(url);
    stagedUrls = [];
    if (stagedGrid) stagedGrid.replaceChildren();
  };
  if (galleryInput && queue && picker && enhanced && fallback && addButton && clearButton && count && stagedGallery && stagedGrid && stagedTitle && typeof DataTransfer === 'function') {
    const labels=JSON.parse(queue.dataset.photoCopy||'[]');
    const t=(index,fallbackText)=>labels[index]||fallbackText;
    const savedCount=Math.max(0,Number(form.dataset.currentGalleryCount)||0);
    const savedUrls=new Set(Array.from(form.querySelectorAll('input[name="galleryExistingUrl"]'),el=>el.value));
    const externalInput=form.querySelector('textarea[name="galleryImageUrls"]');
    const imageUrlInput=form.querySelector('input[name="imageUrl"]');
    const externalCount=()=>{
      const coverUrl=String(imageUrlInput?.value||'').trim();
      return new Set(String(externalInput?.value||'').split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&x!==coverUrl&&!savedUrls.has(x))).size;
    };
    const hasCover=()=>Boolean(savedCount||input.files?.length||String(imageUrlInput?.value||'').trim());
    const total=()=>Math.max(savedCount,hasCover()?1:0)+stagedFiles.length+externalCount();
    const available=()=>Math.max(0,Math.min(6-total(),5-stagedFiles.length+(hasCover()?0:1)));
    function syncFiles(){
      const transfer=new DataTransfer();
      stagedFiles.forEach(file=>transfer.items.add(file));
      galleryInput.files=transfer.files;
      galleryInput.setCustomValidity('');
    }
    function renderQueue(message=''){
      clearStaged();
      count.textContent=total()+' / 6';
      stagedGallery.hidden=false;
      stagedTitle.textContent=message||(available()===0?t(12,'All six photo positions are filled.'):t(6,'Photos ready to save'));
      addButton.disabled=busy||available()===0;
      picker.disabled=busy||available()===0;
      clearButton.hidden=stagedFiles.length===0;
      clearButton.disabled=busy;
      for(let index=0;index<stagedFiles.length;index++){
        const file=stagedFiles[index],item=document.createElement('div'),photo=document.createElement('img'),label=document.createElement('small'),remove=document.createElement('button');
        item.className='product-staged-gallery-item photo-queue-item';
        const url=URL.createObjectURL(file);stagedUrls.push(url);
        photo.src=url;photo.alt=file.name;photo.loading='lazy';
        label.textContent=t(3,'Photo')+' '+(Math.max(savedCount,hasCover()?1:0)+index+1)+' · '+file.name;
        remove.type='button';remove.className='photo-queue-remove';remove.textContent='×';remove.disabled=busy;
        remove.setAttribute('aria-label',t(4,'Remove photo')+' '+file.name);
        remove.addEventListener('click',()=>{if(busy)return;stagedFiles.splice(index,1);syncFiles();renderQueue();});
        item.append(photo,label,remove);stagedGrid.append(item);
      }
      for(let index=0;index<available();index++){
        const button=document.createElement('button');
        button.type='button';button.className='photo-queue-empty';button.disabled=busy;
        button.textContent='+ '+(!hasCover()&&index===0?t(11,'Main photo'):t(3,'Photo')+' '+(total()+index+1));
        button.addEventListener('click',()=>picker.click());stagedGrid.append(button);
      }
    }
    async function checkReadable(file){
      const url=URL.createObjectURL(file);
      try{
        await new Promise((resolve,reject)=>{
          const probe=new Image();
          probe.onload=()=>probe.naturalWidth&&probe.naturalHeight?resolve():reject(new Error('IMAGE_DECODE_FAILED'));
          probe.onerror=()=>reject(new Error('IMAGE_DECODE_FAILED'));probe.src=url;
        });
      }finally{URL.revokeObjectURL(url);}
    }
    async function addFiles(files){
      if(busy||!files.length)return;
      if(files.length>available()){renderQueue(t(8,'Maximum six photos. Remove a photo first.'));return;}
      if(files.some(file=>!validTypes.has(file.type)||!file.size)){renderQueue(t(7,'Choose JPG, PNG or WebP. The new selection was not added.'));return;}
      busy=true;stagedGallery.dataset.processing='true';input.disabled=true;
      renderQueue(t(5,'Preparing photos…'));
      let message='';
      try{
        const prepared=[];
        for(const file of files){
          const optimized=await optimizeLargeImage(file);
          await checkReadable(optimized);
          prepared.push(optimized);
        }
        // The entire new batch is validated before it is added. No previously
        // selected gallery photo is overwritten by a subsequent picker action.
        if(prepared.length>available())throw Error('IMAGE_GALLERY_LIMIT');
        if(!hasCover()&&prepared.length){
          const transfer=new DataTransfer();transfer.items.add(prepared.shift());input.files=transfer.files;
          input.dispatchEvent(new Event('change',{bubbles:true}));
        }
        stagedFiles.push(...prepared);syncFiles();
      }catch(error){message=error.message==='IMAGE_GALLERY_LIMIT'?t(8,'Maximum six photos. Remove a photo first.'):t(9,'No photo was added. Try a smaller, readable image.');}
      finally{busy=false;input.disabled=false;delete stagedGallery.dataset.processing;renderQueue(message);}
    }
    // Leave the native multiple-file field available if this browser cannot
    // construct FileLists. Never hide a usable fallback before enhancement.
    fallback.hidden=true;enhanced.hidden=false;queue.dataset.queueReady='true';
    galleryInput.setCustomValidity('');
    addButton.addEventListener('click',()=>picker.click());
    picker.addEventListener('change',async()=>{const files=Array.from(picker.files||[]);picker.value='';await addFiles(files);});
    queue.addEventListener('dragover',event=>{event.preventDefault();});
    queue.addEventListener('drop',async event=>{event.preventDefault();await addFiles(Array.from(event.dataTransfer?.files||[]));});
    clearButton.addEventListener('click',()=>{if(busy)return;stagedFiles=[];syncFiles();renderQueue();});
    input.addEventListener('change',()=>renderQueue());
    externalInput?.addEventListener('input',()=>renderQueue());
    imageUrlInput?.addEventListener('input',()=>renderQueue());
    form.addEventListener('submit',event=>{
      if(busy||total()>6||stagedFiles.length>5){
        event.preventDefault();renderQueue(busy?t(5,'Preparing photos…'):t(8,'Maximum six photos. Remove a photo first.'));addButton.focus();
      }
    });
    renderQueue();
  } else if (galleryInput && stagedGallery && stagedGrid && stagedTitle) {
    // Older browsers retain a normal native multiple-file picker.
    galleryInput.addEventListener('change',()=>{
      const files=Array.from(galleryInput.files||[]);
      stagedGallery.hidden=!files.length;stagedTitle.textContent=files.length+' photos selected';
    });
  }
  form?.addEventListener('submit', event => {
    if(stagedGallery?.dataset.processing==='true'||stagedGallery?.dataset.invalid==='true'){
      event.preventDefault();(addButton||galleryInput)?.focus();return;
    }
    if (preview.dataset.previewInvalid === 'true' || preview.dataset.previewProcessing === 'true') {
      event.preventDefault();
      status.textContent = preview.dataset.previewProcessing === 'true'
        ? 'Please wait for photo optimization to finish before saving.'
        : 'The selected photo could not be read. Select a valid JPG, PNG or WebP before saving.';
      input.focus();
    }
  });

  window.addEventListener('pagehide', () => { releasePreviewUrl(); clearStaged(); }, { once: true });
})();
