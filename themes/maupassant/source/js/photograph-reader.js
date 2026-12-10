function initPhotographReader() {
  const albums = JSON.parse(document.querySelector('#photograph-data').textContent);
  const shelf = document.querySelector('#album-shelf');
  const reader = document.querySelector('#photograph-reader');
  const title = reader.querySelector('#reader-title');
  const date = reader.querySelector('.reader-date');
  const gallery = reader.querySelector('.reader-gallery');
  const footer = reader.querySelector('.reader-footer');
  const back = reader.querySelector('.reader-close');
  const stage = reader.querySelector('.reader-stage');
  const frame = reader.querySelector('.reader-frame');
  const loading = reader.querySelector('.reader-loading');
  const error = reader.querySelector('.reader-error');
  const position = reader.querySelector('.reader-position');
  const previous = reader.querySelector('.reader-prev');
  const next = reader.querySelector('.reader-next');
  let opener;
  let selectedThumb;
  let galleryScroll;
  let album;
  let index;
  let requestedImage;
  let loadingTimer;
  let swipe;
  let blankPress;

  function setBackAction(label, symbol) {
    back.setAttribute('aria-label', label);
    back.title = label;
    back.firstElementChild.textContent = symbol;
  }

  function photoLabel(i) {
    return album.photos[i].alt || album.title + ' · 第 ' + (i + 1) + ' 张';
  }

  function isBlankArea(event) {
    const target = document.elementFromPoint(event.clientX, event.clientY);
    if (!reader.contains(target)) return false;
    if (target.closest('button, h2, .reader-date, .reader-position, .reader-stage p')) return false;
    if (target === gallery) {
      const bounds = gallery.getBoundingClientRect();
      return event.clientX - bounds.left < gallery.clientWidth;
    }
    if (!frame.contains(target) || target.tagName !== 'IMG') return true;

    // object-fit: contain centers the photograph within the full-size img element.
    const bounds = target.getBoundingClientRect();
    const scale = Math.min(bounds.width / target.naturalWidth, bounds.height / target.naturalHeight);
    const offsetX = event.clientX - (bounds.left + bounds.width / 2);
    const offsetY = event.clientY - (bounds.top + bounds.height / 2);
    return Math.abs(offsetX) > target.naturalWidth * scale / 2 ||
      Math.abs(offsetY) > target.naturalHeight * scale / 2;
  }

  function fillGallery() {
    const thumbs = document.createDocumentFragment();
    album.photos.forEach((photo, i) => {
      const thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'reader-thumb';
      thumb.dataset.photoIndex = i;
      const image = new Image();
      image.alt = photoLabel(i);
      image.loading = 'lazy';
      image.decoding = 'async';
      image.src = photo.thumb || photo.src;
      thumb.append(image);
      thumbs.append(thumb);
    });
    gallery.replaceChildren(thumbs);
  }

  function showGallery() {
    index = null;
    requestedImage = null;
    clearTimeout(loadingTimer);
    frame.replaceChildren();
    stage.hidden = true;
    footer.hidden = true;
    gallery.hidden = false;
    gallery.scrollTop = galleryScroll;
    setBackAction('关闭画册', '×');
    if (selectedThumb) {
      selectedThumb.focus({ preventScroll: true });
      // A resized viewport can move this photo to a different row.
      const thumb = selectedThumb.getBoundingClientRect();
      const viewport = gallery.getBoundingClientRect();
      if (thumb.bottom <= viewport.top || thumb.top >= viewport.bottom) {
        selectedThumb.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function showPhoto(target) {
    if (target < 0 || target >= album.photos.length || target === index) return;
    index = target;
    const photo = album.photos[index];
    position.textContent = (index + 1) + ' / ' + album.photos.length;
    const activeControl = document.activeElement;
    previous.disabled = index === 0;
    next.disabled = index === album.photos.length - 1;
    if (activeControl.disabled) back.focus({ preventScroll: true });

    clearTimeout(loadingTimer);
    error.hidden = true;
    loading.hidden = true;
    loadingTimer = setTimeout(() => { loading.hidden = false; }, 300);
    frame.replaceChildren();

    const image = new Image();
    requestedImage = image;
    image.alt = photoLabel(index);
    image.draggable = false;
    image.onload = () => {
      if (requestedImage !== image) return;
      clearTimeout(loadingTimer);
      loading.hidden = true;
      frame.replaceChildren(image);
    };
    image.onerror = () => {
      if (requestedImage !== image) return;
      clearTimeout(loadingTimer);
      loading.hidden = true;
      error.hidden = false;
    };
    image.src = photo.src;
  }

  shelf.addEventListener('click', event => {
    const cell = event.target.closest('button[data-album-index]');
    if (!cell) return;
    album = albums[Number(cell.dataset.albumIndex)];
    opener = cell;
    title.textContent = album.title;
    date.textContent = album.date;
    selectedThumb = null;
    galleryScroll = 0;
    fillGallery();
    showGallery();
    document.documentElement.classList.add('photo-reader-open');
    reader.showModal();
    gallery.scrollTop = 0;
  });

  gallery.addEventListener('click', event => {
    const thumb = event.target.closest('.reader-thumb');
    if (!thumb) return;
    selectedThumb = thumb;
    galleryScroll = gallery.scrollTop;
    gallery.hidden = true;
    stage.hidden = false;
    footer.hidden = false;
    setBackAction('返回画册缩略图', '←');
    back.focus({ preventScroll: true });
    showPhoto(Number(thumb.dataset.photoIndex));
  });

  function goBack() {
    if (gallery.hidden) showGallery();
    else reader.close();
  }

  back.addEventListener('click', goBack);
  reader.addEventListener('cancel', event => {
    event.preventDefault();
    goBack();
  });
  reader.addEventListener('close', () => {
    requestedImage = null;
    swipe = null;
    blankPress = null;
    clearTimeout(loadingTimer);
    frame.replaceChildren();
    gallery.replaceChildren();
    document.documentElement.classList.remove('photo-reader-open');
    opener.focus({ preventScroll: true });
  });
  previous.addEventListener('click', () => showPhoto(index - 1));
  next.addEventListener('click', () => showPhoto(index + 1));

  // Mobile browsers may redirect the generated click to a nearby thumbnail.
  // Hit-test the original pointer coordinates before allowing the click to reach that button.
  reader.addEventListener('pointerdown', event => {
    blankPress = event.isPrimary && event.button === 0 && isBlankArea(event)
      ? { x: event.clientX, y: event.clientY } : null;
  });
  reader.addEventListener('pointermove', event => {
    if (blankPress && Math.hypot(event.clientX - blankPress.x, event.clientY - blankPress.y) > 8) {
      blankPress = null;
    }
  });
  reader.addEventListener('pointerup', event => {
    if (!blankPress) return;
    blankPress.released = Math.hypot(event.clientX - blankPress.x, event.clientY - blankPress.y) <= 8 &&
      isBlankArea(event);
  });
  reader.addEventListener('pointercancel', () => { blankPress = null; });
  reader.addEventListener('scroll', () => { blankPress = null; }, true);
  reader.addEventListener('click', event => {
    if (blankPress?.released && event.detail > 0) {
      event.stopPropagation();
      event.preventDefault();
      goBack();
    }
    blankPress = null;
  }, true);
  document.addEventListener('keydown', event => {
    if (!reader.open || stage.hidden || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    showPhoto(index + (event.key === 'ArrowLeft' ? -1 : 1));
  });

  stage.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse') return;
    swipe = event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
  });
  stage.addEventListener('pointercancel', () => { swipe = null; });
  stage.addEventListener('pointerup', event => {
    if (!swipe) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      showPhoto(index + (dx < 0 ? 1 : -1));
    }
  });
}

initPhotographReader();
