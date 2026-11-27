/**
 * Split flaps for the Shipped board (ported from Night Harbour's departures board, restyled by
 * the component that owns the markup: src/components/studio/Shipped.astro).
 *
 * Each `.flaps[data-len]` element's text becomes a row of cells; every cell flips through the
 * drum to its letter, staggered by row and column, once the board is on screen. The cells are
 * built only when the board nears the viewport (it sits below the fold), so building ~370 spans
 * never lands in the load window; until then the rows read as plain text. The cells are
 * aria-hidden: each row carries its own screen reader sentence. A `[data-clock]` element shows
 * live Dhaka time and flips on the minute; a `[data-clock-sr]` element, when present, gets the
 * spoken time.
 *
 * Motion: reduced motion sets the letters at once and never flips. While the page's motion is
 * paused (body[data-motion="paused"], set by the Studio nav) the flips stop and any cell still
 * on its way snaps to its letter, so the board always reads right. Flips only run while the
 * board is on screen and the tab is visible.
 */
const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.:-';
/** Milliseconds between flap steps. */
const STEP = 60;

interface Cell { el: HTMLSpanElement; target: number; cur: number; wait: number; flip: boolean }

export function initFlaps(selector = '[data-board]') {
  const board = document.querySelector<HTMLElement>(selector);
  if (!board || board.dataset.flaps) return;
  board.dataset.flaps = 'ready';
  if (!('IntersectionObserver' in window)) {
    start(board);
    return;
  }
  const io = new IntersectionObserver(
    ([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      start(board);
    },
    { rootMargin: '400px 0px' },
  );
  io.observe(board);
}

const motionPaused = () => document.body.dataset.motion === 'paused';

function start(board: HTMLElement) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cells: Cell[] = [];

  const build = (el: HTMLElement, text: string): Cell[] => {
    const len = Number(el.dataset.len) || text.length;
    const t = text.toUpperCase().padEnd(len).slice(0, len);
    el.textContent = '';
    el.setAttribute('aria-hidden', 'true');
    const list: Cell[] = [];
    for (let i = 0; i < len; i++) {
      const span = document.createElement('span');
      span.className = 'cell';
      const target = Math.max(0, DRUM.indexOf(t[i]));
      // Start a few letters back on the drum so every cell has a short run to its letter
      const cur = reduce ? target : (target - 3 - Math.floor(Math.random() * 9) + DRUM.length * 2) % DRUM.length;
      span.textContent = DRUM[cur];
      el.appendChild(span);
      list.push({ el: span, target, cur, wait: 0, flip: false });
    }
    return list;
  };

  board.querySelectorAll<HTMLElement>('.row').forEach((row, r) => {
    row.querySelectorAll<HTMLElement>('.flaps').forEach((f, k) => {
      build(f, (f.textContent || '').trim()).forEach((c, i) => {
        c.wait = r * 4 + k * 3 + i;
        cells.push(c);
      });
    });
  });

  // ---- The clock: live Dhaka time, flipped on the minute ----
  const clockEl = board.querySelector<HTMLElement>('[data-clock]');
  const clockSr = board.querySelector<HTMLElement>('[data-clock-sr]');
  let clock: Cell[] = [];
  const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Dhaka' });
  const setClock = () => {
    if (!clockEl) return;
    const t = fmt.format(new Date());
    const spoken = `Local time in Dhaka, ${t}`;
    if (clockSr) clockSr.textContent = spoken;
    else clockEl.parentElement?.setAttribute('aria-label', spoken);
    if (!clock.length) {
      clock = build(clockEl, t);
      cells.push(...clock);
      return;
    }
    [...t].forEach((ch, i) => {
      const c = clock[i];
      if (!c) return;
      c.target = Math.max(0, DRUM.indexOf(ch));
      if (reduce) {
        c.cur = c.target;
        c.el.textContent = ch;
      }
    });
  };
  setClock();
  const clockTimer = setInterval(setClock, 15_000);
  if (reduce) {
    if (import.meta.hot) import.meta.hot.dispose(() => clearInterval(clockTimer));
    return;
  }

  // ---- The flips: only while the board is on screen, the tab visible and motion playing ----
  let onScreen = false;
  const sight = new IntersectionObserver(
    ([e]) => {
      onScreen = e.isIntersecting;
    },
    { threshold: 0.2 },
  );
  sight.observe(board);

  const settle = (c: Cell) => {
    c.cur = c.target;
    c.el.textContent = DRUM[c.cur];
    c.el.classList.remove('fa', 'fb');
  };

  const tick = () => {
    if (motionPaused()) {
      // Paused: no flips, but the board must still read right
      for (const c of cells) if (c.cur !== c.target) settle(c);
      return;
    }
    if (!onScreen || document.hidden) return;
    for (const c of cells) {
      if (c.wait > 0) {
        c.wait--;
        continue;
      }
      if (c.cur === c.target) continue;
      c.cur = (c.cur + 1) % DRUM.length;
      c.el.textContent = DRUM[c.cur];
      c.flip = !c.flip;
      c.el.classList.toggle('fa', c.flip);
      c.el.classList.toggle('fb', !c.flip);
    }
  };
  const flipTimer = setInterval(tick, STEP);

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      clearInterval(clockTimer);
      clearInterval(flipTimer);
      sight.disconnect();
    });
  }
}
