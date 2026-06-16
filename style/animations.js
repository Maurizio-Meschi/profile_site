/* ============================================================
   animations.js — Portfolio of Maurizio Meschi
   ============================================================ */

'use strict';

/* ──────────────────────────────────────────────
   1. MOBILE MENU TOGGLE
   ────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    const menuBtn = document.querySelector('.mobile-menu-btn');
    const navLinks = document.querySelector('.nav-links');
    const links = document.querySelectorAll('.nav-links a');

    if (menuBtn && navLinks) {
      // Toggle menu open/close on button click
      menuBtn.addEventListener('click', () => {
        navLinks.classList.toggle('nav-open');
      });

      // Close menu automatically when a link is clicked
      links.forEach(link => {
        link.addEventListener('click', () => {
          navLinks.classList.remove('nav-open');
        });
      });
    }
  });

/* ──────────────────────────────────────────────
   2. TYPING EFFECT  (hero tag line)
   ────────────────────────────────────────────── */
(function initTyping() {
  const phrases = [
    'computer engineering',
    'distributed systems',
    'cloud infrastructure',
    'AI & machine learning',
    'game development',
  ];

  const el = document.querySelector('.hero-tag');
  if (!el) return;

  // wrap text node, keep the ::before pseudo-element intact
  const span = document.createElement('span');
  span.id = 'typed-text';
  el.innerHTML = '';
  el.appendChild(span);

  let pi = 0, ci = 0, deleting = false, waiting = false;

  function type() {
    const phrase = phrases[pi];

    if (waiting) return;

    if (!deleting) {
      span.textContent = phrase.slice(0, ++ci);
      if (ci === phrase.length) {
        waiting = true;
        setTimeout(() => { waiting = false; deleting = true; type(); }, 2200);
        return;
      }
    } else {
      span.textContent = phrase.slice(0, --ci);
      if (ci === 0) {
        deleting = false;
        pi = (pi + 1) % phrases.length;
      }
    }

    setTimeout(type, deleting ? 45 : 90);
  }

  type();

  // blinking cursor
  const cursor = document.createElement('span');
  cursor.textContent = '_';
  cursor.style.cssText = 'color:var(--cyan);animation:blink 1s step-end infinite;';
  el.appendChild(cursor);

  const style = document.createElement('style');
  style.textContent = `@keyframes blink{0%,100%{opacity:1}50%{opacity:0}}`;
  document.head.appendChild(style);
})();


/* ──────────────────────────────────────────────
   3. PREMIUM SCROLL REVEAL (Advanced Two-Way Animations)
   ────────────────────────────────────────────── */
(function initPremiumReveal() {
  const style = document.createElement('style');
  style.textContent = `
    /* Base setup for advanced reveals */
    .reveal-blur, .reveal-3d, .reveal-scale {
      opacity: 0;
      will-change: transform, opacity;
      backface-visibility: hidden;
      -webkit-font-smoothing: subpixel-antialiased;
    }

    /* 1. Blur Reveal (Smooth focus and scale) */
    .reveal-blur {
      filter: blur(8px);
      transform: translateY(24px) scale(0.98);
      transition:
        opacity   0.65s cubic-bezier(0.22, 1, 0.36, 1),
        transform 0.65s cubic-bezier(0.22, 1, 0.36, 1),
        filter    0.65s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .reveal-blur.is-visible {
      opacity: 1;
      filter: blur(0px);
      transform: translateY(0) scale(1);
    }

    /* 2. 3D Fold Up (Perspective rotation) */
    .reveal-3d {
      transform-origin: bottom center;
      transform: perspective(1000px) rotateX(-12deg) translateY(30px);
      transition:
        opacity   0.7s cubic-bezier(0.22, 1, 0.36, 1),
        transform 0.7s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .reveal-3d.is-visible {
      opacity: 1;
      transform: perspective(1000px) rotateX(0deg) translateY(0);
    }

    /* 3. Elastic Scale (Bouncy pop-in) */
    .reveal-scale {
      transform: scale(0.90) translateY(16px);
      transition:
        opacity   0.55s cubic-bezier(0.22, 1, 0.36, 1),
        transform 0.55s cubic-bezier(0.34, 1.4, 0.64, 1);
    }
    .reveal-scale.is-visible {
      opacity: 1;
      transform: scale(1) translateY(0);
    }

    /* Exit animations: più rapide e sottili per non disturbare lo scroll verso l'alto */
    .reveal-blur.is-exiting {
      opacity: 0;
      filter: blur(4px);
      transform: translateY(12px) scale(0.99);
      transition:
        opacity   0.35s cubic-bezier(0.4, 0, 1, 1),
        transform 0.35s cubic-bezier(0.4, 0, 1, 1),
        filter    0.35s cubic-bezier(0.4, 0, 1, 1);
    }
    .reveal-3d.is-exiting {
      opacity: 0;
      transform: perspective(1000px) rotateX(-6deg) translateY(14px);
      transition:
        opacity   0.3s cubic-bezier(0.4, 0, 1, 1),
        transform 0.3s cubic-bezier(0.4, 0, 1, 1);
    }
    .reveal-scale.is-exiting {
      opacity: 0;
      transform: scale(0.95) translateY(8px);
      transition:
        opacity   0.3s cubic-bezier(0.4, 0, 1, 1),
        transform 0.3s cubic-bezier(0.4, 0, 1, 1);
    }
  `;
  document.head.appendChild(style);

  // Assign specific animations to different UI elements
  document.querySelectorAll('.project-card').forEach((el, i) => {
    el.classList.add('reveal-3d');
    // Stagger contenuto: max 4 colonne, delay ridotto per più fluidità
    el.style.transitionDelay = ((i % 3) * 70) + 'ms';
    el.dataset.revealDelay = el.style.transitionDelay;
  });
  
  document.querySelectorAll('.tech-card').forEach((el, i) => {
    el.classList.add('reveal-scale');
    el.style.transitionDelay = ((i % 5) * 45) + 'ms';
    el.dataset.revealDelay = el.style.transitionDelay;
  });

  document.querySelectorAll('.edu-item').forEach((el, i) => {
    el.classList.add('reveal-blur');
    el.style.transitionDelay = (i * 100) + 'ms';
    el.dataset.revealDelay = el.style.transitionDelay;
  });

  // Section headers: nessun delay
  document.querySelectorAll('.section-header').forEach(el => {
    el.classList.add('reveal-blur');
    el.style.transitionDelay = '0ms';
    el.dataset.revealDelay = '0ms';
  });

  // Contact headline: nessun delay
  document.querySelectorAll('.contact-headline').forEach(el => {
    el.classList.add('reveal-blur');
    el.style.transitionDelay = '0ms';
    el.dataset.revealDelay = '0ms';
  });

  // Contact cards: stagger locale con delay salvato
  document.querySelectorAll('.contact-card').forEach((el, i) => {
    el.classList.add('reveal-blur');
    const delay = (i * 55) + 'ms';
    el.style.transitionDelay = delay;
    el.dataset.revealDelay = delay;

    el.addEventListener('mouseenter', () => {
      el.style.transitionDelay = '0ms';
    });
    el.addEventListener('mouseleave', () => {
      el.style.transitionDelay = el.dataset.revealDelay;
    });
  });

  // Traccia l'ultimo scrollY per capire la direzione
  let lastScrollY = window.scrollY;
  let scrollDirection = 'down';
  window.addEventListener('scroll', () => {
    scrollDirection = window.scrollY > lastScrollY ? 'down' : 'up';
    lastScrollY = window.scrollY;
  }, { passive: true });

  // IntersectionObserver con due margini diversi per entrata/uscita fluida
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      const el = entry.target;

      if (entry.isIntersecting) {
        // Rimuovi la classe di uscita se presente e ripristina il delay
        el.classList.remove('is-exiting');
        el.style.transitionDelay = el.dataset.revealDelay || '0ms';
        // Piccolo rAF per assicurare che il browser applichi lo stato di partenza prima
        requestAnimationFrame(() => {
          el.classList.add('is-visible');
        });
      } else {
        // Uscita: azzerare il delay per un'uscita sincrona e rapida
        el.style.transitionDelay = '0ms';
        el.classList.remove('is-visible');
        el.classList.add('is-exiting');

        // Rimuovi is-exiting dopo la transizione così non interferisce col prossimo ingresso
        const cleanup = () => {
          el.classList.remove('is-exiting');
          el.style.transitionDelay = el.dataset.revealDelay || '0ms';
          el.removeEventListener('transitionend', cleanup);
        };
        el.addEventListener('transitionend', cleanup, { once: true });
      }
    });
  }, {
    root: null,
    // Margine asimmetrico: entra un po' prima dal basso, esce subito dall'alto
    rootMargin: '-4% 0px -6% 0px',
    threshold: [0, 0.08]
  });

  // Avvia observer su tutti gli elementi animati
  document.querySelectorAll('.reveal-blur, .reveal-3d, .reveal-scale').forEach(el => {
    observer.observe(el);
  });
})();


/* ──────────────────────────────────────────────
   4. ANIMATED STAT COUNTERS
   ────────────────────────────────────────────── */
(function initCounters() {
  const statNums = document.querySelectorAll('.stat-num');

  statNums.forEach(el => {
    const raw = el.textContent.trim();
    const num = parseInt(raw, 10);
    if (isNaN(num)) return;   // skip "MSc"

    el.dataset.target = num;
    el.textContent = '0';

    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        io.unobserve(el);

        const target = parseInt(el.dataset.target, 10);
        const duration = 1200;
        const start = performance.now();

        function tick(now) {
          const t = Math.min((now - start) / duration, 1);
          const eased = 1 - Math.pow(1 - t, 3);
          el.textContent = Math.round(eased * target);
          if (t < 1) requestAnimationFrame(tick);
          else el.textContent = target;
        }
        requestAnimationFrame(tick);
      });
    }, { threshold: 0.5 });

    io.observe(el);
  });
})();


/* ──────────────────────────────────────────────
   5. 3D TILT EFFECT (FIXED)
   ────────────────────────────────────────────── */
(function initTilt() {
  if (window.matchMedia('(pointer: coarse)').matches) return;

  const MAX_TILT = 5;

  document.querySelectorAll('.project-card').forEach(card => {
    // Salva il transitionDelay originale assegnato dall'animazione di entrata
    const originalDelay = card.style.transitionDelay || '0ms';

    card.addEventListener('mouseenter', () => {
      // SOLO se la card è visibile (animazione di entrata completata)
      if (!card.classList.contains('is-visible')) return;

      // Azzera il delay e imposta una transition rapida dedicata al tilt
      // così il movimento parte istantaneamente senza il ritardo dell'entrata
      card.style.transitionDelay = '0ms';
      card.style.transition = 'transform 0.12s ease-out';
    });

    card.addEventListener('mousemove', e => {
      if (!card.classList.contains('is-visible')) return;

      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const rotY = x * MAX_TILT * 2;

      card.style.transform = `perspective(1000px) rotateY(${rotY}deg) rotateX(0deg)`;
    });

    card.addEventListener('mouseleave', () => {
      // Riporta a zero e ripristina delay + transition originali
      card.style.transform = 'perspective(1000px) rotateY(0deg) rotateX(0deg)';
      card.style.transition = '';
      card.style.transitionDelay = originalDelay;
    });
  });
})();


/* ──────────────────────────────────────────────
   6. NAV ACTIVE-LINK highlight on scroll
   ────────────────────────────────────────────── */
(function initNavHighlight() {
  const links = document.querySelectorAll('.nav-links a');
  const sections = ['projects', 'stack', 'education', 'contact'].map(id => document.getElementById(id));

  const style = document.createElement('style');
  style.textContent = `.nav-links a.active{color:var(--cyan)!important;}`;
  document.head.appendChild(style);

  function update() {
    const scrollY = window.scrollY + 120;
    let active = null;
    sections.forEach(sec => {
      if (sec && sec.offsetTop <= scrollY) active = sec.id;
    });
    links.forEach(a => {
      a.classList.toggle('active', a.getAttribute('href') === '#' + active);
    });
  }

  window.addEventListener('scroll', update, { passive: true });
  update();
})();


/* ──────────────────────────────────────────────
   7. HERO entrance animation (stagger)
   ────────────────────────────────────────────── */
(function initHeroEntrance() {
  const style = document.createElement('style');
  style.textContent = `
    .hero-tag,
    h1,
    .hero-subtitle,
    .hero-desc,
    .hero-btns,
    .hero-stats,
    .hero-avatar-wrap {
      opacity: 0;
      transform: translateY(20px);
      animation: heroIn 0.7s cubic-bezier(.22,1,.36,1) forwards;
    }
    .hero-tag         { animation-delay: 0.05s; }
    h1                { animation-delay: 0.18s; }
    .hero-subtitle    { animation-delay: 0.30s; }
    .hero-desc        { animation-delay: 0.42s; }
    .hero-btns        { animation-delay: 0.54s; }
    .hero-stats       { animation-delay: 0.66s; }
    .hero-avatar-wrap { animation-delay: 0.30s; }
    @keyframes heroIn {
      to { opacity: 1; transform: translateY(0); }
    }
  `;
  document.head.appendChild(style);
})();


/* ──────────────────────────────────────────────
   8. SCANLINE on tech-card hover
   ────────────────────────────────────────────── */
(function initScanline() {
  const style = document.createElement('style');
  style.textContent = `
    .tech-card { overflow: hidden; }
    .tech-card::after {
      content: '';
      position: absolute;
      left: 0; right: 0;
      height: 2px;
      background: #d6bc8a;
      top: -2px;
      opacity: 0;
      transition: opacity 0.2s;
      pointer-events: none;
    }
    .tech-card:hover::after {
      opacity: 1;
      animation: scanline 0.6s linear;
    }
    @keyframes scanline {
      0%   { top: -2px; }
      100% { top: 110%; }
    }
    .tech-card { position: relative; }
  `;
  document.head.appendChild(style);
})();

/* ──────────────────────────────────────────────
   9. GITHUB LANGUAGES UPDATER (PERSISTENT CACHE & FALLBACK)
   ────────────────────────────────────────────── */
(function initGitHubLanguages() {
  const cards = document.querySelectorAll('.project-card');
  if (!cards.length) return;

  const API_BASE = 'https://api.github.com/repos/';
  const CACHE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days in milliseconds

  cards.forEach(async (card) => {
    const linkEl = card.querySelector('.project-link');
    if (!linkEl) return;

    const href = linkEl.getAttribute('href');
    if (!href || !href.includes('github.com')) return;

    const urlParts = href.replace('https://github.com/', '').split('/');
    if (urlParts.length < 2) return;
    const repoPath = `${urlParts[0]}/${urlParts[1]}`;

    const cacheKey = `gh_lang_${repoPath}`;
    const timestampKey = `gh_lang_time_${repoPath}`;
    
    // Retrieve data and timestamp from persistent local storage
    const cachedData = localStorage.getItem(cacheKey);
    const cachedTime = localStorage.getItem(timestampKey);
    
    const now = Date.now();
    const isCacheValid = cachedData && cachedTime && (now - parseInt(cachedTime, 10) < CACHE_EXPIRY_MS);

    // 1. FAST PATH: If we have valid cached data, inject it immediately and stop
    if (isCacheValid) {
      updateCardLanguages(card, JSON.parse(cachedData));
      return;
    }

    // 2. NETWORK PATH: Attempt to fetch fresh data from GitHub API
    try {
      const response = await fetch(`${API_BASE}${repoPath}/languages`);
      
      if (!response.ok) {
        // RATE LIMIT OR ERROR FALLBACK
        console.warn(`GitHub API limit reached for ${repoPath}. Using fallback.`);
        if (cachedData) {
          // Fall back to expired cache if it exists
          updateCardLanguages(card, JSON.parse(cachedData));
        }
        // If no cache exists, function terminates silently preserving your static HTML
        return; 
      }

      const languagesData = await response.json();
      
      const sortedLanguages = Object.entries(languagesData)
        .sort((a, b) => b[1] - a[1])
        .map(entry => entry[0]);

      if (sortedLanguages.length > 0) {
        // Save fresh data and exact timestamp to localStorage
        localStorage.setItem(cacheKey, JSON.stringify(sortedLanguages));
        localStorage.setItem(timestampKey, now.toString());
        updateCardLanguages(card, sortedLanguages);
      } else if (cachedData) {
        // Edge case fallback
        updateCardLanguages(card, JSON.parse(cachedData));
      }

    } catch (error) {
      // NETWORK FAILURE FALLBACK (e.g., user is offline)
      if (cachedData) {
        updateCardLanguages(card, JSON.parse(cachedData));
      }
    }
  });

  function updateCardLanguages(card, languages) {
    const langContainer = card.querySelector('.project-lang');
    if (!langContainer) return;

    const langDot = langContainer.querySelector('.lang-dot');
    
    // Clear static HTML content
    langContainer.innerHTML = '';
    
    // Restore the colored dot
    if (langDot) {
      langContainer.appendChild(langDot);
    }

    const formattedLanguages = languages.join(' · ');
    
    // Wrap in a span with the CSS class to handle text-overflow properly
    const textSpan = document.createElement('span');
    textSpan.className = 'lang-text';
    textSpan.textContent = formattedLanguages;
    
    langContainer.appendChild(textSpan);
  }
})();

/* ──────────────────────────────────────────────
   10. PROJECTS 'VIEW ALL' TOGGLE (ANIMATION BUG FIX)
   ────────────────────────────────────────────── */
(function initProjectsToggle() {
  const VISIBLE_LIMIT = 6;
  const grid = document.getElementById('projects-grid');
  const toggleBtn = document.getElementById('projects-toggle-btn');
  const projectsSection = document.getElementById('projects');
  
  if (!grid || !toggleBtn) return;
  
  const cards = grid.querySelectorAll('.project-card');
  
  if (cards.length <= VISIBLE_LIMIT) {
    toggleBtn.style.display = 'none';
    return;
  }
  
  toggleBtn.style.display = 'inline-flex';
  let isExpanded = false;
  
  // Initial hide
  cards.forEach((card, index) => {
    if (index >= VISIBLE_LIMIT) {
      card.style.display = 'none';
      card.classList.remove('is-visible');
    }
  });
  
  toggleBtn.addEventListener('click', () => {
    isExpanded = !isExpanded;
    
    cards.forEach((card, index) => {
      if (index >= VISIBLE_LIMIT) {
        if (isExpanded) {
          card.style.display = 'flex';
          card.style.transitionDelay = ((index - VISIBLE_LIMIT) * 100) + 'ms';
          void card.offsetWidth;
                    card.classList.add('is-visible');
        } else {
          card.style.display = 'none';
          card.classList.remove('is-visible');
        }
      }
    });
    
    toggleBtn.innerHTML = isExpanded ? 'VIEW LESS &uarr;' : 'VIEW ALL &darr;';
    
    // Smoothly scroll back to the top of the projects section when collapsing
    if (!isExpanded && projectsSection) {
      const rect = projectsSection.getBoundingClientRect();
      if (rect.top < 0) {
        projectsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  });
})();