import { initPhotographReader } from './photograph-reader.js';

const albums = JSON.parse(document.querySelector('#photograph-data').textContent);
const shelf = document.querySelector('#album-shelf');
initPhotographReader(albums, shelf);

for (const category of shelf.querySelectorAll('.album-category')) {
  const strip = category.querySelector('.album-strip');
  if (strip.children.length < 2) continue;

  const controls = category.querySelector('.category-controls');
  const previous = controls.querySelector('[data-prev]');
  const next = controls.querySelector('[data-next]');

  function updateControls() {
    const remaining = strip.scrollWidth - strip.clientWidth;
    controls.hidden = remaining <= 1;
    previous.disabled = strip.scrollLeft <= 1;
    next.disabled = strip.scrollLeft >= remaining - 1;
  }

  function scrollOneAlbum(direction) {
    const step = strip.children[1].offsetLeft - strip.children[0].offsetLeft;
    strip.scrollBy({ left: direction * step });
  }

  previous.addEventListener('click', () => scrollOneAlbum(-1));
  next.addEventListener('click', () => scrollOneAlbum(1));
  strip.addEventListener('scroll', updateControls, { passive: true });
  new ResizeObserver(updateControls).observe(strip);
  updateControls();
}
