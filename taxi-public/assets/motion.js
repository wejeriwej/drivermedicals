const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
if (!motionPreference.matches && 'IntersectionObserver' in window) {
  const targets = document.querySelectorAll([
    '.mast .brand',
    '.hero-grid > div',
    '.subhero .narrow',
    '.clinic-grid > *',
    'main .section h2',
    'main .cards article',
    'main .section .card',
    'main .section details',
    '.booking-layout > form',
  ].join(','));

  const observer = new IntersectionObserver(entries => {
    let delay = 0;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const element = entry.target;
      observer.unobserve(element);
      element.style.setProperty('--arrival-delay', delay + 'ms');
      element.classList.add('motion-enter');
      delay = Math.min(delay + 75, 225);
    }
  }, { threshold: 0.1 });

  targets.forEach(element => observer.observe(element));
}
