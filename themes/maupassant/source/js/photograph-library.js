const shelf = document.querySelector('#album-shelf');

for (const category of shelf.querySelectorAll('.album-category')) {
  const strip = category.querySelector('.album-strip');
  if (strip.children.length < 2) continue;

  const controls = category.querySelector('.category-controls');
  const previous = controls.querySelector('[data-prev]');
  const next = controls.querySelector('[data-next]');

  function setDisabled(button, disabled) {
    // Keep focus on an arrow when scrolling reaches its boundary.
    button.setAttribute('aria-disabled', String(disabled));
    button.tabIndex = disabled ? -1 : 0;
  }

  function updateControls() {
    const remaining = strip.scrollWidth - strip.clientWidth;
    controls.hidden = remaining <= 1;
    setDisabled(previous, strip.scrollLeft <= 1);
    setDisabled(next, strip.scrollLeft >= remaining - 1);
  }

  function scrollOneAlbum(button, direction) {
    if (button.getAttribute('aria-disabled') === 'true') return;
    const step = strip.children[1].offsetLeft - strip.children[0].offsetLeft;
    strip.scrollBy({ left: direction * step });
  }

  previous.addEventListener('click', () => scrollOneAlbum(previous, -1));
  next.addEventListener('click', () => scrollOneAlbum(next, 1));
  strip.addEventListener('scroll', updateControls, { passive: true });
  new ResizeObserver(updateControls).observe(strip);
  updateControls();
}
