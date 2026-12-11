// 总览页：点合集就地把下面的列表换成这个合集的文章，再点一次回到全部文章。
// 选中的合集记在地址的 # 后面，刷新或分享链接时还在。
const shelf = document.querySelector('.collection-shelf');
const cells = [...shelf.querySelectorAll('[data-collection]')];
const lists = [...document.querySelectorAll('[data-collection-list]')];
const paginator = document.querySelector('.page-navigator');

function select(name) {
  if (!cells.some(cell => cell.dataset.collection === name)) name = '';
  for (const cell of cells) {
    if (cell.dataset.collection === name) cell.setAttribute('aria-current', 'true');
    else cell.removeAttribute('aria-current');
  }
  for (const list of lists) list.hidden = list.dataset.collectionList !== name;
  // 分页只对全部文章有意义
  if (paginator) paginator.hidden = name !== '';
  shelf.classList.toggle('has-selection', name !== '');
  return name;
}

function fromHash() {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return '';
  }
}

for (const cell of cells) {
  cell.addEventListener('click', event => {
    // 新标签页打开等操作交给浏览器，打开的是合集自己的列表页
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const name = select(cell.hasAttribute('aria-current') ? '' : cell.dataset.collection);
    history.replaceState(null, '', name ? '#' + encodeURIComponent(name) : location.pathname + location.search);
  });
}

window.addEventListener('hashchange', () => select(fromHash()));
select(fromHash());
