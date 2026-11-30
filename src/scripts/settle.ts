// Blocks marked .settle rise into place once, the first time they near the viewport. The start
// state is gated on html.js (set inline in the head), so without script everything is simply there.
const els = document.querySelectorAll('.settle');
if ('IntersectionObserver' in window && els.length) {
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        io.unobserve(e.target);
      }),
    { rootMargin: '0px 0px -8% 0px' },
  );
  els.forEach((el) => io.observe(el));
} else els.forEach((el) => el.classList.add('in'));
