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
