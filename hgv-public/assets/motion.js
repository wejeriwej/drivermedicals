if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    let delay = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.style.setProperty('--motion-delay', delay + 'ms');
      delay = Math.min(delay + 85, 255);
      entry.target.classList.add('motion-enter');
      observer.unobserve(entry.target);
    }
  }, { threshold: .12 });
  document.querySelectorAll('h1, main h2, main figure, main .cards article, main form, main .prose section').forEach(element => observer.observe(element));
}

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const progress = document.createElement('div');
  progress.className = 'motion-progress';
  progress.setAttribute('aria-hidden', 'true');
  document.body.append(progress);
  const photos = [...document.querySelectorAll('.hero-visual figure, .clinic-hero figure')];
  let frame = 0;

  function updateMotion() {
    frame = 0;
    const distance = document.documentElement.scrollHeight - innerHeight;
    const ratio = distance > 0 ? Math.min(1, scrollY / distance) : 0;
    progress.style.setProperty('--progress', String(ratio));

    for (const photo of photos) {
      const box = photo.getBoundingClientRect();
      if (box.bottom < 0 || box.top > innerHeight) continue;
      const position = (box.top + box.height / 2) / innerHeight;
      const limit = Math.min(10, box.height * .03);
      const offset = Math.max(-limit, Math.min(limit, (position - .5) * limit * 2));
      photo.style.setProperty('--photo-shift', offset.toFixed(2) + 'px');
    }
  }

  function scheduleMotion() {
    if (!frame) frame = requestAnimationFrame(updateMotion);
  }

  addEventListener('scroll', scheduleMotion, { passive: true });
  addEventListener('resize', scheduleMotion);
  scheduleMotion();
}
