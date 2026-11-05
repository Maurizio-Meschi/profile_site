/* ============================================================
   pages.js — Lays the portfolio content out as book pages
   ------------------------------------------------------------
   load.js injects the html/*.html fragments into the hidden
   #pool; here their pieces (project cards, stack categories,
   education items, ...) are moved into fixed-size pages and
   bound into sheets. A sheet is one leaf of paper: its front is
   a right-hand page, its back the next left-hand page.

   Reading order (page index → content):
     0 cover            1 contents        2 about
     3 projects opener  4-6 projects (3 cards each)
     7 stack opener     8-9 stack (2 categories each)
     10 education       11 contact        12 colophon
     13 back cover
   When done it publishes window.bookPages and fires 'pagesReady'.
   ============================================================ */

'use strict';

(() => {

// Arrow keys as icons: no web font here has the arrow characters, and the
// system fallback draws them tiny at this size
const ARROW = d => `<svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ARROW_L = ARROW('M8.5 5H1.8M4.6 2.2 1.8 5l2.8 2.8');
const ARROW_R = ARROW('M1.5 5h6.7M5.4 2.2 8.2 5 5.4 7.8');

const PROJECTS_PER_PAGE = 3;
const STACK_PER_PAGE = 2;

/* Chapters, with the page each one opens on */
const CHAPTERS = [
    { id: 'contents',  title: 'Contents',   page: 1 },
    { id: 'about',     title: 'About me',   page: 2 },
    { id: 'projects',  title: 'Projects',   page: 3, num: '01' },
    { id: 'stack',     title: 'Tech Stack', page: 7, num: '02' },
    { id: 'education', title: 'Education',  page: 10, num: '03' },
    { id: 'contact',   title: 'Contact',    page: 11, num: '04' },
];

/* ──────────────────────────────────────────────
   1. SMALL DOM HELPERS
   ────────────────────────────────────────────── */
function el(tag, className, html) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (html != null) node.innerHTML = html;
    return node;
}

function chunk(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
    return out;
}

/* A page: optional running head, the body, optional folio (page number) */
function page(kind, chapter, body, { head = null, folio = null } = {}) {
    const p = el('div', `page page-${kind}`);
    p.dataset.chapter = chapter;
    if (head) p.appendChild(el('div', 'page-head', `<span>${head}</span><span>Maurizio Meschi</span>`));
    const inner = el('div', 'page-body');
    (Array.isArray(body) ? body : [body]).forEach(n => n && inner.appendChild(n));
    p.appendChild(inner);
    if (folio != null) p.appendChild(el('div', 'page-folio', String(folio).padStart(2, '0')));
    return p;
}

/* ──────────────────────────────────────────────
   2. DECORATIVE ART (inline SVG, generated)
   ────────────────────────────────────────────── */
function coverArt() {
    let rings = '';
    for (let i = 0; i < 14; i++) {
        rings += `<circle cx="250" cy="250" r="${40 + i * 16}" fill="none" stroke="currentColor" stroke-opacity="${(0.5 - i * 0.03).toFixed(2)}" stroke-width="${i % 4 === 0 ? 1.4 : 0.6}"/>`;
    }
    return `<svg viewBox="0 0 500 500" aria-hidden="true">${rings}</svg>`;
}

function networkArt() {
    const pts = [[60,80],[180,40],[300,110],[420,60],[120,200],[260,230],[380,200],[80,330],[220,350],[350,320],[450,300]];
    const edges = [[0,1],[1,2],[2,3],[0,4],[1,4],[4,5],[2,5],[5,6],[3,6],[4,7],[5,8],[7,8],[8,9],[6,9],[9,10],[6,10]];
    const lines = edges.map(([a, b]) =>
        `<line x1="${pts[a][0]}" y1="${pts[a][1]}" x2="${pts[b][0]}" y2="${pts[b][1]}" stroke="currentColor" stroke-opacity=".35" stroke-width="1"/>`).join('');
    const dots = pts.map(([x, y], i) =>
        `<circle cx="${x}" cy="${y}" r="${i % 3 === 0 ? 7 : 4}" fill="${i % 3 === 0 ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.4"/>`).join('');
    return `<svg viewBox="0 0 500 400" aria-hidden="true">${lines}${dots}</svg>`;
}

function gridArt() {
    let cells = '';
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 12; x++) {
            const on = (x * 7 + y * 3) % 5 === 0;
            cells += `<rect x="${x * 40 + 4}" y="${y * 40 + 4}" width="32" height="32" rx="7" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-opacity="${on ? 1 : 0.25}"/>`;
        }
    }
    return `<svg viewBox="0 0 484 324" aria-hidden="true">${cells}</svg>`;
}

function barcodeArt() {
    let bars = '', x = 0;
    for (let i = 0; i < 46; i++) {
        const w = [1, 2, 1, 3, 1, 2][(i * 5) % 6];
        if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${w}" height="40" fill="currentColor"/>`;
        x += w + 1;
    }
    return `<svg viewBox="0 0 ${x} 40" aria-hidden="true">${bars}</svg>`;
}

/* ──────────────────────────────────────────────
   3. PAGE BUILDERS
   ────────────────────────────────────────────── */
function buildCover() {
    return page('cover', 'cover', [
        el('div', 'cover-art', coverArt()),
        el('div', 'cover-top', '<span>Portfolio</span><span>Vol. 2026</span>'),
        el('div', 'cover-mark', '<div class="cover-name">Maurizio <em>Meschi</em></div>'),
        el('div', 'cover-bottom', '<span>Computer Engineer</span><span>Genoa, Italy</span>'),
    ]);
}

function buildContents() {
    const list = el('ol', 'toc');
    CHAPTERS.filter(c => c.id !== 'contents').forEach(c => {
        const li = el('li');
        li.innerHTML = `<button type="button" data-goto="${c.id}">
            <span class="toc-num">${c.num || '00'}</span>
            <span class="toc-title">${c.title}</span>
            <span class="toc-dots" aria-hidden="true"></span>
            <span class="toc-page">${String(c.page).padStart(2, '0')}</span>
        </button>`;
        list.appendChild(li);
    });
    return page('paper page-contents', 'about', [
        el('div', 'kicker', 'Inside this book'),
        el('h2', 'display', 'Contents'),
        list,
        // keyboard tip on computers, touch tip on phones and tablets (same
        // classes as the intro hint, css/book.css)
        el('p', 'toc-note', `<span class="hint-pointer">Tip: use <kbd aria-label="left arrow">${ARROW_L}</kbd> <kbd aria-label="right arrow">${ARROW_R}</kbd> to turn the pages, <kbd>Esc</kbd> to close the book.</span>`
            + '<span class="hint-touch">Tip: swipe to turn the pages, tap a chapter to jump to it.</span>'),
    ]);
}

function buildAbout(pool) {
    const q = s => pool.querySelector(s);
    const photo = el('div', 'about-photo');
    const img = q('.hero-avatar');
    if (img) { img.loading = 'eager'; photo.appendChild(img); }

    const text = el('div', 'about-text');
    [q('.hero-tag'), q('h1'), q('.hero-subtitle'), q('.hero-desc'), q('.hero-btns'), q('.hero-stats')]
        .forEach(n => n && text.appendChild(n));
    // The book has its own heading hierarchy (h1 is the site intro)
    const h1 = text.querySelector('h1');
    if (h1) {
        const h2 = el('h2', 'about-name', h1.innerHTML);
        h1.replaceWith(h2);
    }
    return page('ink', 'about', [photo, text], { head: 'About me', folio: 2 });
}

function buildOpener(kind, chapter, num, title, accent, blurb, art) {
    return page(`opener page-${kind}`, chapter, [
        el('div', 'opener-art', art),
        el('div', 'opener-num', num),
        el('h2', 'opener-title', `${title}<br/><em>${accent}</em>`),
        el('p', 'opener-blurb', blurb),
    ]);
}

function buildProjectPages(pool) {
    const cards = [...pool.querySelectorAll('.project-card')];
    return chunk(cards, PROJECTS_PER_PAGE).map((group, i) => {
        const list = el('div', 'project-list');
        group.forEach(c => list.appendChild(c));
        return page('paper', 'projects', list, { head: `Projects · ${i + 1}/${Math.ceil(cards.length / PROJECTS_PER_PAGE)}`, folio: 4 + i });
    });
}

function buildStackPages(pool) {
    const cats = [...pool.querySelectorAll('.stack-category')];
    return chunk(cats, STACK_PER_PAGE).map((group, i) => {
        const wrap = el('div', 'stack-list');
        group.forEach(c => wrap.appendChild(c));
        return page('ink', 'stack', wrap, { head: 'Tech Stack', folio: 8 + i });
    });
}

function buildEducation(pool) {
    const timeline = pool.querySelector('.edu-timeline');
    return page('paper', 'education', [
        el('div', 'kicker', '03 — Education'),
        el('h2', 'display', 'Where I <em>learned</em>'),
        timeline,
    ], { head: 'Education', folio: 10 });
}

function buildContact(pool) {
    const inner = pool.querySelector('.contact-inner');
    const headline = inner && inner.querySelector('.contact-headline');
    if (headline) headline.innerHTML = 'Let’s build<br/><em>something together</em>';
    return page('electric', 'contact', [el('div', 'kicker', '04 — Contact'), inner], { head: 'Contact', folio: 11 });
}

function buildColophon() {
    const btn = el('button', 'colophon-btn', 'Back to the cover &#8634;');
    btn.type = 'button';
    btn.dataset.goto = 'cover';
    return page('white page-colophon', 'contact', [
        el('div', 'colophon-mark', '<div class="colophon-name">Maurizio <em>Meschi</em></div>'),
        el('p', 'colophon-text', 'Thanks for reading.'),
        btn,
    ], { folio: 12 });
}

function buildBackCover() {
    return page('cover page-back', 'cover', [
        el('div', 'back-text', '<p>Distributed systems, cloud infrastructure and data-driven applications — built with care.</p>'),
        el('div', 'back-bottom', `<span>&copy; ${new Date().getFullYear()} Maurizio Meschi</span><span class="barcode">${barcodeArt()}</span>`),
    ]);
}

/* ──────────────────────────────────────────────
   4. CHOREOGRAPHY
   ──────────────────────────────────────────────
   Marks what animates when a page comes to life (book.js adds play-a/b to
   the page; the effects live in css/pages.css). Elements cascade in reading
   order; headings are split into lines that rise out of a mask. Only
   transform/opacity are animated, so it all runs on the compositor. */
const STAGGER = 55;          // ms between two elements
const MAX_DELAY = 900;

const EFFECTS = [
    ['.page-head, .page-folio, .back-text', 'rv-fade'],
    ['.kicker, .hero-tag, .opener-num, .toc-note', 'rv-up'],
    ['.ln > span', 'rv-line'],
    ['.hero-subtitle, .hero-desc, .opener-blurb, .contact-sub, .colophon-text, .hero-stats', 'rv-up'],
    ['.hero-btns .btn, .colophon-btn', 'rv-pop'],
    ['.toc li, .project-card, .stack-cat-label, .edu-item, .contact-card', 'rv-up'],
    ['.tech-card', 'rv-flip'],
    ['.opener-art, .about-photo', 'rv-zoom'],
];

function splitLines(heading) {
    heading.innerHTML = heading.innerHTML
        .split(/<br\s*\/?>/i)
        .map(part => `<span class="ln"><span>${part.trim()}</span></span>`)
        .join('');
}

function choreograph(pageEl) {
    pageEl.querySelectorAll('.display, .opener-title, .about-name, .contact-headline, .colophon-name')
        .forEach(splitLines);
    const marked = [];
    EFFECTS.forEach(([sel, fx]) => pageEl.querySelectorAll(sel).forEach(n => {
        n.classList.add('rv', fx);
        marked.push(n);
    }));
    // Reading order: by position in the document
    marked.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    marked.forEach((n, i) => n.style.setProperty('--d', `${Math.min(i * STAGGER, MAX_DELAY)}ms`));
}

/* ──────────────────────────────────────────────
   5. BIND PAGES INTO SHEETS
   ────────────────────────────────────────────── */
function bind(pages) {
    const book = document.getElementById('book');
    const sheets = [];
    for (let i = 0; i < pages.length; i += 2) {
        const sheet = el('div', 'sheet');
        sheet.dataset.index = String(i / 2);
        const front = el('div', 'face face-front');
        const back = el('div', 'face face-back');
        front.appendChild(pages[i]);
        pages[i].dataset.page = String(i);
        pages[i].classList.add('recto');
        if (pages[i + 1]) {
            back.appendChild(pages[i + 1]);
            pages[i + 1].dataset.page = String(i + 1);
            pages[i + 1].classList.add('verso');
        }
        sheet.append(front, back);
        if (i === 0) sheet.classList.add('sheet-cover');
        if (i + 2 >= pages.length) sheet.classList.add('sheet-cover', 'sheet-last');
        book.appendChild(sheet);
        sheets.push(sheet);
    }
    return sheets;
}

function build() {
    const pool = document.getElementById('pool');
    if (!pool) return;

    // The old single-page "view all" toggle has no place in a paginated book
    pool.querySelectorAll('#projects-toggle-btn').forEach(b => b.remove());

    const pages = [
        buildCover(),
        buildContents(),
        buildAbout(pool),
        buildOpener('ink-blue', 'projects', '01', 'Projects', 'things I’ve built',
            'Distributed clusters, VR simulations, graph algorithms and data pipelines — a selection of repositories.', networkArt()),
        ...buildProjectPages(pool),
        buildOpener('paper', 'stack', '02', 'Tech Stack', 'the toolbox',
            'Languages, infrastructure, databases and the tools I reach for every day.', gridArt()),
        ...buildStackPages(pool),
        buildEducation(pool),
        buildContact(pool),
        buildColophon(),
        buildBackCover(),
    ];

    if (pages.length % 2) console.warn('pages.js: odd page count, the back cover will be blank');
    pages.slice(1).forEach(choreograph);     // the cover stays still: it is the first thing seen

    const sheets = bind(pages);
    pool.remove();

    window.bookPages = {
        count: pages.length,
        sheets: sheets.length,
        chapters: Object.fromEntries([['cover', 0], ...CHAPTERS.map(c => [c.id, c.page])]),
    };
    document.dispatchEvent(new Event('pagesReady'));
}

document.addEventListener('componentsLoaded', build, { once: true });

})();
