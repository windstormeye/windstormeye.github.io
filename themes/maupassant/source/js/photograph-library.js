import { initPhotographReader } from './photograph-reader.js';

const albums = JSON.parse(document.querySelector('#photograph-data').textContent);
const shelf = document.querySelector('#album-shelf');
initPhotographReader(albums, shelf);

const pagination = document.querySelector('.shelf-pagination');
if (pagination) {
  const cards = Array.from(shelf.querySelectorAll('.album-cell'));
  const pageSize = cards.length;
  const pageCount = Math.ceil(albums.length / pageSize);
  const previous = pagination.querySelector('[data-shelf-prev]');
  const next = pagination.querySelector('[data-shelf-next]');
  let currentPage = 0;

  function showPage(index) {
    const start = index * pageSize;
    cards.forEach((card, i) => {
      const album = albums[start + i];
      card.hidden = !album;
      if (!album) {
        delete card.dataset.albumIndex;
        return;
      }
      card.dataset.albumIndex = start + i;
      card.querySelector('.album-cover').src = album.cover;
      card.querySelector('.album-title').textContent = album.title;
      card.querySelector('.album-date').textContent = album.date;
    });
    currentPage = index;
    previous.disabled = index === 0;
    next.disabled = index === pageCount - 1;
    pagination.querySelector('.shelf-page').textContent = (index + 1) + ' / ' + pageCount;
    cards[0].focus({ preventScroll: true });
    shelf.scrollIntoView({ block: 'start' });
  }

  previous.addEventListener('click', () => showPage(currentPage - 1));
  next.addEventListener('click', () => showPage(currentPage + 1));
}
