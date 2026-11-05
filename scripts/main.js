/* ============================================================
   main.js — Live data for the book pages
   ------------------------------------------------------------
   Navigation lives in scripts/book.js; here only the GitHub
   language lists on the project cards are refreshed.
   ============================================================ */

'use strict';

/* ──────────────────────────────────────────────
   1. GITHUB LANGUAGES UPDATER
   ────────────────────────────────────────────── */
function initGitHubLanguages() {
    const cards = document.querySelectorAll('.project-card');
    if (!cards.length) return;

    const API_BASE = 'https://api.github.com/repos/';
    const CACHE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
    // Declared before the loop: cached languages are applied synchronously
    let pending = null;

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
        notifyBook();
    }

    // The book keeps pre-built copies of the pages for the turn animation:
    // tell it once (batched) that the content changed
    function notifyBook() {
        clearTimeout(pending);
        pending = setTimeout(() => document.dispatchEvent(new Event('pagesUpdated')), 300);
    }
}

/* ============================================================
   INITIALIZATION LISTENER
   ============================================================ */
document.addEventListener('pagesReady', () => {
    initGitHubLanguages();
});
