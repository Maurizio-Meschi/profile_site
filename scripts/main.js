/* ============================================================
   main.js — Core Logic & UI Interactions
   ============================================================ */

'use strict';

/* ──────────────────────────────────────────────
   1. MOBILE MENU TOGGLE
   ────────────────────────────────────────────── */
function initMobileMenu() {
    const menuBtn = document.querySelector('.mobile-menu-btn');
    const navLinks = document.querySelector('.nav-links');
    const links = document.querySelectorAll('.nav-links a');

    if (menuBtn && navLinks) {
        menuBtn.addEventListener('click', () => {
            navLinks.classList.toggle('nav-open');
        });

        links.forEach(link => {
            link.addEventListener('click', () => {
                navLinks.classList.remove('nav-open');
            });
        });
    }
}

/* ──────────────────────────────────────────────
   2. NAV ACTIVE-LINK HIGHLIGHT ON SCROLL
   ────────────────────────────────────────────── */
function initNavHighlight() {
    const links = document.querySelectorAll('.nav-links a');
    const sections = ['projects', 'stack', 'education', 'contact'].map(id => document.getElementById(id));

    if (!document.getElementById('nav-style')) {
        const style = document.createElement('style');
        style.id = 'nav-style';
        style.textContent = `.nav-links a.active{color:var(--cyan)!important;}`;
        document.head.appendChild(style);
    }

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
}

/* ──────────────────────────────────────────────
   3. GITHUB LANGUAGES UPDATER
   ────────────────────────────────────────────── */
function initGitHubLanguages() {
    const cards = document.querySelectorAll('.project-card');
    if (!cards.length) return;

    const API_BASE = 'https://api.github.com/repos/';
    const CACHE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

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
        
        const cachedData = localStorage.getItem(cacheKey);
        const cachedTime = localStorage.getItem(timestampKey);
        
        const now = Date.now();
        const isCacheValid = cachedData && cachedTime && (now - parseInt(cachedTime, 10) < CACHE_EXPIRY_MS);

        if (isCacheValid) {
            updateCardLanguages(card, JSON.parse(cachedData));
            return;
        }

        try {
            const response = await fetch(`${API_BASE}${repoPath}/languages`);
            
            if (!response.ok) {
                console.warn(`GitHub API limit reached for ${repoPath}. Using fallback.`);
                if (cachedData) updateCardLanguages(card, JSON.parse(cachedData));
                return; 
            }

            const languagesData = await response.json();
            const sortedLanguages = Object.entries(languagesData)
                .sort((a, b) => b[1] - a[1])
                .map(entry => entry[0]);

            if (sortedLanguages.length > 0) {
                localStorage.setItem(cacheKey, JSON.stringify(sortedLanguages));
                localStorage.setItem(timestampKey, now.toString());
                updateCardLanguages(card, sortedLanguages);
            } else if (cachedData) {
                updateCardLanguages(card, JSON.parse(cachedData));
            }

        } catch (error) {
            if (cachedData) updateCardLanguages(card, JSON.parse(cachedData));
        }
    });

    function updateCardLanguages(card, languages) {
        const langContainer = card.querySelector('.project-lang');
        if (!langContainer) return;

        const langDot = langContainer.querySelector('.lang-dot');
        langContainer.innerHTML = '';
        
        if (langDot) langContainer.appendChild(langDot);

        const textSpan = document.createElement('span');
        textSpan.className = 'lang-text';
        textSpan.textContent = languages.join(' · ');
        langContainer.appendChild(textSpan);
    }
}

/* ──────────────────────────────────────────────
   4. PROJECTS 'VIEW ALL' TOGGLE
   ────────────────────────────────────────────── */
function initProjectsToggle() {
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
        
        if (!isExpanded && projectsSection) {
            const rect = projectsSection.getBoundingClientRect();
            if (rect.top < 0) {
                projectsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    });
}

/* ============================================================
   INITIALIZATION LISTENER
   ============================================================ */
document.addEventListener('componentsLoaded', () => {
    initMobileMenu();
    initNavHighlight();
    initGitHubLanguages();
    initProjectsToggle();
});