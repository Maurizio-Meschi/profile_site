/* ============================================================
   animations.js — Portfolio of Maurizio Meschi
   ============================================================ */

'use strict';

/* ──────────────────────────────────────────────
   1. TYPING EFFECT  (hero tag line)
   ────────────────────────────────────────────── */
function initTyping() {
    const phrases = [
        'computer engineering',
        'distributed systems',
        'cloud infrastructure',
        'AI & machine learning',
        'game development',
    ];

    const el = document.querySelector('.hero-tag');
    if (!el) return;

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

    const cursor = document.createElement('span');
    cursor.textContent = '_';
    cursor.style.cssText = 'color:var(--cyan);animation:blink 1s step-end infinite;';
    el.appendChild(cursor);

    if (!document.getElementById('typing-style')) {
        const style = document.createElement('style');
        style.id = 'typing-style';
        style.textContent = `@keyframes blink{0%,100%{opacity:1}50%{opacity:0}}`;
        document.head.appendChild(style);
    }
}

/* ──────────────────────────────────────────────
   2. PREMIUM SCROLL REVEAL (Advanced Two-Way Animations)
   ────────────────────────────────────────────── */
function initPremiumReveal() {
    if (!document.getElementById('reveal-style')) {
        const style = document.createElement('style');
        style.id = 'reveal-style';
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

            /* Exit animations */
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
    }

    document.querySelectorAll('.project-card').forEach((el, i) => {
        el.classList.add('reveal-3d');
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

    document.querySelectorAll('.section-header, .contact-headline').forEach(el => {
        el.classList.add('reveal-blur');
        el.style.transitionDelay = '0ms';
        el.dataset.revealDelay = '0ms';
    });

    document.querySelectorAll('.contact-card').forEach((el, i) => {
        el.classList.add('reveal-blur');
        const delay = (i * 55) + 'ms';
        el.style.transitionDelay = delay;
        el.dataset.revealDelay = delay;

        el.addEventListener('mouseenter', () => { el.style.transitionDelay = '0ms'; });
        el.addEventListener('mouseleave', () => { el.style.transitionDelay = el.dataset.revealDelay; });
    });

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            const el = entry.target;
            if (entry.isIntersecting) {
                el.classList.remove('is-exiting');
                el.style.transitionDelay = el.dataset.revealDelay || '0ms';
                requestAnimationFrame(() => el.classList.add('is-visible'));
            } else {
                el.style.transitionDelay = '0ms';
                el.classList.remove('is-visible');
                el.classList.add('is-exiting');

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
        rootMargin: '-4% 0px -6% 0px',
        threshold: [0, 0.08]
    });

    document.querySelectorAll('.reveal-blur, .reveal-3d, .reveal-scale').forEach(el => observer.observe(el));
}

/* ──────────────────────────────────────────────
   3. ANIMATED STAT COUNTERS
   ────────────────────────────────────────────── */
function initCounters() {
    const statNums = document.querySelectorAll('.stat-num');

    statNums.forEach(el => {
        const raw = el.textContent.trim();
        const num = parseInt(raw, 10);
        if (isNaN(num)) return;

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
}

/* ──────────────────────────────────────────────
   4. 3D TILT EFFECT (FIXED)
   ────────────────────────────────────────────── */
const coarsePointer = window.matchMedia('(pointer: coarse)');

function initTilt() {

    const MAX_TILT = 5;

    document.querySelectorAll('.project-card').forEach(card => {
        const originalDelay = card.style.transitionDelay || '0ms';

        card.addEventListener('mouseenter', () => {
            if (!card.classList.contains('is-visible')) return;
            card.style.transitionDelay = '0ms';
            card.style.transition = 'transform 0.12s ease-out';
        });

        card.addEventListener('mousemove', e => {
            if (coarsePointer.matches || !card.classList.contains('is-visible')) return;
            const rect = card.getBoundingClientRect();
            const x = (e.clientX - rect.left) / rect.width - 0.5;
            const rotY = x * MAX_TILT * 2;
            card.style.transform = `perspective(1000px) rotateY(${rotY}deg) rotateX(0deg)`;
        });

        card.addEventListener('mouseleave', () => {
            card.style.transform = 'perspective(1000px) rotateY(0deg) rotateX(0deg)';
            card.style.transition = '';
            card.style.transitionDelay = originalDelay;
        });
    });
}

/* ──────────────────────────────────────────────
   5. HERO entrance animation (stagger)
   ────────────────────────────────────────────── */
function initHeroEntrance() {
    if (!document.getElementById('hero-style')) {
        const style = document.createElement('style');
        style.id = 'hero-style';
        style.textContent = `
            .hero-tag, h1, .hero-subtitle, .hero-desc,
            .hero-btns, .hero-stats, .hero-avatar-wrap {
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
    }
}

/* ──────────────────────────────────────────────
   6. SCANLINE on tech-card hover
   ────────────────────────────────────────────── */
function initScanline() {
    if (!document.getElementById('scanline-style')) {
        const style = document.createElement('style');
        style.id = 'scanline-style';
        style.textContent = `
            .tech-card { overflow: hidden; position: relative; }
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
        `;
        document.head.appendChild(style);
    }
}

/* ──────────────────────────────────────────────
   7. SCROLL-LINKED FX (progress bar, hero depth, header parallax)
   ────────────────────────────────────────────── */
function initScrollFX() {
    const bar = document.createElement('div');
    bar.className = 'scroll-progress';
    document.body.appendChild(bar);

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hero = document.getElementById('hero');
    const heroInner = document.querySelector('.hero-inner');
    const headers = [...document.querySelectorAll('.section-header h2')];

    let ticking = false;

    function update() {
        ticking = false;
        const sy = window.scrollY;
        const vh = window.innerHeight;
        const max = document.documentElement.scrollHeight - vh;
        bar.style.transform = `scaleX(${max > 0 ? sy / max : 0})`;

        if (reduced) return;

        if (hero && heroInner) {
            const start = Math.max(hero.offsetTop + hero.offsetHeight - vh, 0);
            const p = Math.min(Math.max((sy - start) / (vh * 0.75), 0), 1);
            heroInner.style.transform =
                `perspective(1200px) translate3d(0, ${p * 140}px, ${-p * 160}px) rotateX(${p * 16}deg)`;
            heroInner.style.opacity = Math.max(1 - p * 1.15, 0);
        }

        headers.forEach(h => {
            const r = h.getBoundingClientRect();
            const offset = (r.top + r.height / 2 - vh / 2) / vh;
            if (Math.abs(offset) > 1.2) return;
            h.style.transform = `translate3d(${Math.max(offset, 0) * 80}px, 0, 0)`;
        });
    }

    window.addEventListener('scroll', () => {
        if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
}

/* ──────────────────────────────────────────────
   8. HERO NAME — letters that lift under the cursor and scatter in 3D on scroll
   ────────────────────────────────────────────── */
function initHeroLetters() {
    const h1 = document.querySelector('#hero h1');
    if (!h1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const letters = [];
    const split = node => {
        [...node.childNodes].forEach(child => {
            if (child.nodeType === Node.TEXT_NODE) {
                const frag = document.createDocumentFragment();
                [...child.textContent].forEach(c => {
                    if (!c.trim()) { frag.appendChild(document.createTextNode(c)); return; }
                    const span = document.createElement('span');
                    span.className = 'ch';
                    span.textContent = c;
                    frag.appendChild(span);
                    letters.push({
                        el: span,
                        dx: (Math.random() - 0.5) * 420,
                        dy: -60 - Math.random() * 180,
                        dz: 120 + Math.random() * 300,
                        rx: (Math.random() - 0.5) * 180,
                        ry: (Math.random() - 0.5) * 220,
                        lift: 0,
                    });
                });
                child.replaceWith(frag);
            } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
                split(child);
            }
        });
    };
    split(h1);
    h1.setAttribute('aria-label', h1.textContent.trim());

    const hero = document.getElementById('hero');
    let nameTop = 0;
    const measure = () => { nameTop = h1.offsetTop + hero.offsetTop; };
    measure();
    window.addEventListener('resize', measure);
    const mouse = { x: -1e4, y: -1e4 };
    window.addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });

    function frame() {
        const vh = window.innerHeight;
        // Starts only once the page is scrolled and the name nears the top: never scattered at rest
        const start = Math.max(nameTop - vh * 0.25, 0);
        const p = Math.min(Math.max((window.scrollY - start) / (vh * 0.6), 0), 1);
        const spread = Math.min(window.innerWidth / 1000, 1);
        const e = p * p * (3 - 2 * p);
        if (window.scrollY < hero.offsetHeight * 1.2) {
            letters.forEach(l => {
                const r = l.el.getBoundingClientRect();
                const d = Math.hypot(r.left + r.width / 2 - mouse.x, r.top + r.height / 2 - mouse.y);
                const target = Math.max(0, 1 - d / 140);
                l.lift += (target - l.lift) * 0.18;
                l.el.style.transform =
                    `perspective(700px) translate3d(${l.dx * e * spread}px, ${l.dy * e - l.lift * 14}px, ${l.dz * e * spread + l.lift * 40}px) ` +
                    `rotateX(${l.rx * e}deg) rotateY(${l.ry * e + l.lift * 12}deg)`;
                l.el.style.opacity = 1 - e * 0.9;
            });
        }
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

/* ──────────────────────────────────────────────
   9. CARD SHEEN + MAGNETIC BUTTONS
   ────────────────────────────────────────────── */
function initPointerFX() {

    document.querySelectorAll('.project-card').forEach(card => {
        card.addEventListener('pointermove', e => {
            const r = card.getBoundingClientRect();
            card.style.setProperty('--mx', `${e.clientX - r.left}px`);
            card.style.setProperty('--my', `${e.clientY - r.top}px`);
        });
    });

    document.querySelectorAll('.btn, .contact-card').forEach(el => {
        el.addEventListener('pointermove', e => {
            if (coarsePointer.matches || e.pointerType !== 'mouse') return;
            const r = el.getBoundingClientRect();
            const x = (e.clientX - r.left - r.width / 2) * 0.3;
            const y = (e.clientY - r.top - r.height / 2) * 0.4;
            el.style.translate = `${x}px ${y}px`;
        });
        el.addEventListener('pointerleave', () => { el.style.translate = ''; });
    });
}

/* ============================================================
   INITIALIZATION LISTENER
   Wait for load.js to inject everything, then run all setup
   ============================================================ */
document.addEventListener('componentsLoaded', () => {
    initTyping();
    initPremiumReveal();
    initCounters();
    initTilt();
    initHeroEntrance();
    initScanline();
    initScrollFX();
    initHeroLetters();
    initPointerFX();
});