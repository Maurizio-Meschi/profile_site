/* ============================================================
   book.js — The book: navigation, page turning, camera
   ------------------------------------------------------------
   Two renderings of the same book, lined up to the pixel:
   - WebGL (scripts/desk3d.js): paper and boards lit by the desk
     lamp, curling pages, real shadows. It is what you see.
   - HTML (the .sheet elements built by scripts/pages.js): the
     source of the page photos, kept invisibly on top of them so
     links, buttons, focus and screen readers work.

   This file owns the state and the motion: which sheets are
   turned, the queue of turns in flight (fast clicks fan pages over
   in a row; sheets never cross), the camera tilt / book position /
   mouse parallax, input and accessibility. Every frame it hands
   the pose to desk3d and asks for one render.

   Without WebGL the book still works: pages change instantly.

   Two layouts:
   - spread (desktop): two pages side by side
   - single (narrow/portrait screens): one page at a time; moving
     from a left page to the right one is a pan, from a right
     page to the next left one is a turn.
   ============================================================ */

'use strict';

(() => {

const PAGE_W = 500;               // design size of one page, see css/pages.css
const PAGE_H = 680;
const SEG = 24;                   // segments across a turning page (curl resolution)
const CURL_DEG = 80;              // how far the free edge of a paper page leads the spine
const COVER_CURL = 0.12;          // boards barely bend
const GAP_DEG = 3;                // sheets in flight keep this far from the one ahead
// Thickness of the book, in book units (one unit = one page pixel)
const BOARD_T = 1.8;
const PAPER_T = 0.9;
const EPS_Z = 0.12;               // spacing of the page surfaces in a stack (draw order)
// ?slow=N in the URL slows every animation down N times (handy to inspect the curl)
const SLOW = Math.max(1, Number(new URLSearchParams(location.search).get('slow')) || 1);
const TURN_MS = 950 * SLOW;       // one page
const COVER_MS = 1150 * SLOW;     // the cover is heavier
const FAST_MS = 620 * SLOW;       // each page when several are queued
const RAPID_MS = 520 * SLOW;      // ... and when many are queued (fast clicking, jumps)
const STAGGER_MS = 95 * SLOW;     // minimum delay between two pages starting
const PAN_MS = 650 * SLOW;        // single-page layout: left page -> right page

const reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
const singleMQ = window.matchMedia('(max-width: 820px), (max-aspect-ratio: 4/5)');
const fineMQ = window.matchMedia('(hover: hover) and (pointer: fine)');

let book, desk, stage, status;
let sheets = [];
let pageEls = [];
let chapters = {};
let N = 0;              // sheets
let PAGES = 0;          // pages
let flipped = 0;        // sheets currently turned to the left
let pos = 0;            // first visible page (spread) or the focused page (single)
let busy = false;       // pages in flight or queued
let hovered = null;     // the clickable element under the mouse (WebGL highlight)

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const isSingle = () => singleMQ.matches;
const flippedFor = p => Math.ceil(p / 2);
const spreadStart = s => (s === 0 ? 0 : Math.min(2 * s - 1, PAGES - 1));
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const gl = () => !!(window.desk3d && window.desk3d.bookReady);
const idle = window.requestIdleCallback
    ? fn => window.requestIdleCallback(fn, { timeout: 800 })
    : fn => setTimeout(fn, 150);

/* ──────────────────────────────────────────────
   1. BOOK GEOMETRY: stack heights and resting heights of the sheets
   ────────────────────────────────────────────── */
/* What lies on each side for `f` turned sheets: a board at the bottom,
   the paper leaves, and the cover board on top while the book is closed */
function stacks(f) {
    const inner = N - 2;
    const leavesL = clamp(f - 1, 0, inner);
    const leavesR = clamp(N - 1 - Math.max(f, 1), 0, inner);
    const left = f > 0 ? { leaves: leavesL, board: true, topBoard: f === N } : null;
    const right = f < N ? { leaves: leavesR, board: true, topBoard: f === 0 } : null;
    const h = s => (s ? BOARD_T + s.leaves * PAPER_T + (s.topBoard ? BOARD_T : 0) : 0);
    return { left, right, hL: h(left), hR: h(right) };
}

/* Height of the surface of sheet i when resting, with f sheets turned */
function restZ(i, f) {
    const st = stacks(f);
    return i < f ? st.hL + (i + 1) * EPS_Z : st.hR + (N - i) * EPS_Z;
}

/* ──────────────────────────────────────────────
   2. CAMERA & BOOK MOTION
   ────────────────────────────────────────────── */
const view = { shift: -PAGE_W / 2, rz: -5, tilt: 22 };
const tween = { from: null, to: null, start: 0, dur: 0 };
const par = { x: 0, y: 0, tx: 0, ty: 0 };

/* Where the book and camera should be for a given number of turned sheets.
   Nearly top-down, like a camera above the desk. */
function viewGoal(target) {
    const single = isSingle();
    let shift = 0;
    if (single) shift = pos % 2 ? PAGE_W / 2 : -PAGE_W / 2;
    else if (target === 0) shift = -PAGE_W / 2;
    else if (target === N) shift = PAGE_W / 2;
    const closed = target === 0 || target === N;
    const rz = closed && !single ? (target === 0 ? -5 : 4) : 0;
    const tilt = single ? (closed ? 10 : 6) : (closed ? 22 : 13);
    return { shift, rz, tilt };
}

let scaleS = 1;          // book scale and desk offset, set by fit()
let deskY = 0;

// Parallax strength: phones are held close and the book fills the screen,
// a stronger tilt reads like the mouse effect on a desktop
const PAR_GAIN = document.documentElement.classList.contains('touch') ? 3.2 : 1;

function applyView() {
    const tilt = view.tilt + par.y * 1.5 * PAR_GAIN;
    const rz = par.x * -0.8 * PAR_GAIN;
    book.style.transform = `translateX(${view.shift.toFixed(2)}px) rotateZ(${view.rz.toFixed(3)}deg)`;
    desk.style.transform = `rotateX(${tilt.toFixed(3)}deg) rotateZ(${rz.toFixed(3)}deg)`;
    const v = { tilt, rz, shift: view.shift, bookRz: view.rz, s: scaleS, deskY };
    window.__deskView = v;
    if (window.desk3d) window.desk3d.sync(v);
}

function setView(goal, duration) {
    if (!duration) {
        Object.assign(view, goal);
        tween.to = null;
        applyView();
        kick();
        return;
    }
    tween.from = { ...view };
    tween.to = goal;
    tween.start = performance.now();
    tween.dur = duration;
    kick();
}

/* ──────────────────────────────────────────────
   3. LAYOUT (HTML sheets) AND WHAT WEBGL DRAWS
   ────────────────────────────────────────────── */
const sheetPose = [];
function layoutSheets() {
    sheets.forEach((sheet, i) => {
        const z = restZ(i, flipped).toFixed(2);
        const t = i < flipped ? `translateZ(${z}px) rotateY(-180deg)` : `translateZ(${z}px)`;
        if (sheetPose[i] !== t) { sheetPose[i] = t; sheet.style.transform = t; }
    });
}

/* What actually lies on each side right now: the sheets in the air are not
   part of a stack (counted there, they were drawn twice: flying and as a
   block of paper or a black board left behind) */
function stacksNow(f, air) {
    const side = (from, to) => {
        let leaves = 0, n = 0;
        for (let i = from; i < to; i++) if (!air.has(i)) { n++; if (i > 0 && i < N - 1) leaves++; }
        if (!n) return null;
        // the front cover lies under the left stack or on top of the right one,
        // the back cover the other way round
        const lo = from === 0 ? 0 : N - 1, hi = from === 0 ? N - 1 : 0;
        return { leaves, board: from < to && inRange(lo, from, to) && !air.has(lo), topBoard: inRange(hi, from, to) && !air.has(hi) };
    };
    const inRange = (i, a, b) => i >= a && i < b;
    const h = s => (s ? (s.board ? BOARD_T : 0) + s.leaves * PAPER_T + (s.topBoard ? BOARD_T : 0) : 0);
    const left = side(0, f), right = side(f, N);
    return { left, right, hL: h(left), hR: h(right) };
}

/* Hand the book state to the WebGL scene */
let lastRest = [];
function pushBook() {
    const air = new Set(jobs.map(j => j.index));
    const st = air.size ? stacksNow(flipped, air) : stacks(flipped);
    const state = {
        N, flipped,
        stacks: st,
        // resting sheets lie on what is really under them
        rest: sheets.map((_, i) => (i < flipped ? st.hL + (i + 1) * EPS_Z : st.hR + (N - i) * EPS_Z)),
        turning: jobs.map(j => ({ index: j.index, angles: j.angles, z: j.z, lift: j.cast })),
    };
    lastRest = state.rest;
    window.__bookState = state;
    if (window.desk3d) window.desk3d.setBook(state);
}

function setState(target) {
    book.dataset.state = target === 0 ? 'closed' : target === N ? 'end' : 'open';
}

function fit() {
    const single = isSingle();
    document.documentElement.classList.toggle('single', single);
    const top = single ? 64 : 84;
    const bottom = single ? 112 : 92;          // phones: room for the hint pill above the bottom bar
    const availW = window.innerWidth * (single ? 0.9 : 0.84);
    const availH = (window.innerHeight - top - bottom) * 0.98;
    const s = Math.min(availW / (single ? PAGE_W : PAGE_W * 2), availH / (PAGE_H * (single ? 1 : 1.08)), 1.35);
    desk.style.setProperty('--s', s.toFixed(4));
    desk.style.setProperty('--desk-y', `${(top - bottom) / 2}px`);
    scaleS = +s.toFixed(4);
    deskY = (top - bottom) / 2;
    if (book) { applyView(); kick(); }
}

/* Only the visible pages can take focus or be read by assistive tech */
function visiblePages() {
    if (isSingle()) return [pos];
    const s = flipped;
    return [2 * s - 1, 2 * s].filter(p => p >= 0 && p < PAGES);
}

function updateAccess() {
    const vis = visiblePages();
    // is-on only drives the CSS ambient motion of the HTML pages: with the
    // WebGL book they are invisible, and restyling them costs a frame
    if (!gl()) pageEls.forEach((p, i) => p.classList.toggle('is-on', vis.includes(i)));
    idle(() => {
        const now = visiblePages();
        pageEls.forEach((p, i) => {
            const off = !now.includes(i);
            if (p.inert !== off) {
                p.inert = off;
                p.setAttribute('aria-hidden', String(off));
            }
        });
    });

    // Chapter of the right-hand page (or the focused one)
    const ref = pageEls[vis[vis.length - 1]];
    const chapter = ref ? ref.dataset.chapter : 'cover';
    document.querySelectorAll('.ui-chapters [data-goto]').forEach(b => {
        if (b.dataset.goto === chapter) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
    });

    const hash = chapter === 'cover' ? '' : `#${chapter}`;
    if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname + location.search);

    const label = vis.length === 2 ? `Pages ${vis[0]} and ${vis[1]}` : (vis[0] === 0 ? 'Cover' : `Page ${vis[0]}`);
    status.textContent = `${label} of ${PAGES - 1}`;

    document.querySelectorAll('.ui-arrow').forEach(b => {
        const dir = Number(b.dataset.step);
        b.disabled = dir < 0 ? pos === 0 && flipped === 0 : flipped === N && (!isSingle() || pos === PAGES - 1);
    });
}

/* ──────────────────────────────────────────────
   4. THE CURL
   ──────────────────────────────────────────────
   A turning sheet is SEG segments across, each at an absolute angle
   around the spine (0 = lying right, -180 = lying left). The free edge
   leads, so the paper bends; boards hardly bend. `limit` holds the angles
   of the sheet just ahead: no point may come closer than GAP_DEG to it,
   so sheets in flight never pass through each other. */
const WEIGHTS = (() => {
    const w = [0];
    for (let k = 1; k < SEG; k++) w.push(Math.pow(k, 1.3));
    const sum = w.reduce((a, b) => a + b, 0);
    return w.map(v => v / sum);
})();

function pose(j, t, limit) {
    const e = easeInOut(t);
    const dir = j.dir;
    const base = dir > 0 ? -180 * e : -180 * (1 - e);
    const room = dir > 0 ? 180 + base : -base;
    const curl = Math.min(CURL_DEG * (isCoverSheet(j.index) ? COVER_CURL : 1) * Math.sin(Math.PI * t), room);
    const sign = dir > 0 ? -1 : 1;
    let angle = 0;
    for (let k = 0; k < SEG; k++) {
        let next = angle + (k === 0 ? base : sign * curl * WEIGHTS[k]);
        if (limit) {
            next = dir > 0
                ? Math.min(0, Math.max(next, limit[k] + GAP_DEG))
                : Math.max(-180, Math.min(next, limit[k] - GAP_DEG));
        }
        angle = next;
        j.angles[k] = angle;
    }
    // The spine height glides from where the sheet lay to where it lands
    j.z = j.z0 + (j.z1 - j.z0) * e;
    j.cast = Math.sin(Math.PI * t);
    return j.angles;
}

/* ──────────────────────────────────────────────
   5. NAVIGATION: a continuous queue of turns
   ──────────────────────────────────────────────
   `goal` is how many sheets should end up turned. Every click moves the goal
   and the engine starts the next sheet right away, while the previous ones
   are still in the air (at least STAGGER_MS apart): clicking fast fans many
   pages over in a row, and the more are queued the faster each one turns.
   A change of direction waits for the pages in flight to land. */
let goal = 0;
let committed = 0;
const jobs = [];
let lastStart = -1e9;
const REST_FWD = new Array(SEG).fill(-180);
const REST_BACK = new Array(SEG).fill(0);
const isCoverSheet = i => i === 0 || i === N - 1;

function onGoalChange() {
    if (!gl() || reducedMQ.matches) {
        // No WebGL (or reduced motion): change pages at once
        setView(viewGoal(goal), 0);
        settle(goal);
        visiblePages().forEach(play);
        return;
    }
    busy = true;
    book.classList.add('is-busy');
    hovered = null;
    if (window.desk3d && window.desk3d.setHover) window.desk3d.setHover(-1, null);
    setState(goal);
    if (goal !== 0) document.body.classList.add('book-open');
    // Camera and book glide to where the queue will end, in about the time it takes
    const left = Math.abs(goal - committed);
    const flying = jobs.reduce((m, j) => Math.max(m, (1 - j.p) * j.dur), 0);
    const est = left ? flying + (left - 1) * STAGGER_MS + (left > 1 ? RAPID_MS : TURN_MS) : Math.max(flying, PAN_MS);
    setView(viewGoal(goal), Math.max(est, 300 * SLOW));
}

function startJob(index, dir, backlog) {
    const dur = backlog > 2 ? RAPID_MS
        : (backlog > 1 || jobs.length) ? FAST_MS
        : (isCoverSheet(index) ? COVER_MS : TURN_MS);
    const fStart = dir > 0 ? index : index + 1;
    const fEnd = dir > 0 ? index + 1 : index;
    const j = {
        index, dir, p: 0, dur,
        angles: new Array(SEG).fill(dir > 0 ? 0 : -180),
        // takes off from where it is drawn now; lands on the stack as it will be (see frame)
        z0: lastRest[index] ?? restZ(index, fStart), z1: restZ(index, fEnd), z: 0, cast: 0,
    };
    j.z = j.z0;
    // Pages already in the air speed up to keep pace with the queue
    jobs.forEach(o => { o.dur = Math.min(o.dur, dur); });
    jobs.push(j);
}

function pump(now) {
    const need = goal - committed;
    if (!need) return;
    const dir = Math.sign(need);
    if (jobs.length && jobs[0].dir !== dir) return;           // reversing: let the pages land first
    if (now - lastStart < STAGGER_MS) return;
    const index = dir > 0 ? committed : committed - 1;
    committed += dir;
    lastStart = now;
    startJob(index, dir, Math.abs(need));
}

function land(j) {
    flipped = j.dir > 0 ? j.index + 1 : j.index;
    layoutSheets();
}

/* ──────────────────────────────────────────────
   6. ONE LOOP FOR EVERYTHING THAT MOVES
   ────────────────────────────────────────────── */
let ticking = false;
let lastTick = 0;

function kick() {
    if (ticking) return;
    ticking = true;
    lastTick = performance.now();
    requestAnimationFrame(frame);
}

function frame(now) {
    const dt = Math.min(now - lastTick, 50) || 16.7;
    lastTick = now;
    let active = false;

    // Camera / book position
    if (tween.to) {
        const t = clamp((now - tween.start) / tween.dur, 0, 1);
        const e = easeInOut(t);
        for (const k in tween.to) view[k] = tween.from[k] + (tween.to[k] - tween.from[k]) * e;
        if (t < 1) active = true;
        else tween.to = null;
    }
    // Parallax eases towards the pointer
    const k = 1 - Math.pow(0.9, dt / 16.7);
    par.x += (par.tx - par.x) * k;
    par.y += (par.ty - par.y) * k;
    if (Math.abs(par.tx - par.x) > 0.002 || Math.abs(par.ty - par.y) > 0.002) active = true;
    applyView();

    // Pages in flight
    if (busy) {
        pump(now);
        let ahead = null;
        const air = new Set(jobs.map(o => o.index));
        for (let i = 0; i < jobs.length; i++) {
            const j = jobs[i];
            // landing height: the top of the stack it joins, counting itself
            air.delete(j.index);
            const after = stacksNow(j.dir > 0 ? Math.max(flipped, j.index + 1) : Math.min(flipped, j.index), air);
            j.z1 = j.dir > 0 ? after.hL + (j.index + 1) * EPS_Z : after.hR + (N - j.index) * EPS_Z;
            air.add(j.index);
            j.p = Math.min(1, j.p + dt / j.dur);
            ahead = pose(j, j.p, ahead);
            // Only the front sheet may land: one behind waits, pressed against it
            if (j.p >= 1 && i === 0) {
                jobs.shift();
                i--;
                land(j);
                ahead = j.dir > 0 ? REST_FWD : REST_BACK;
            }
        }
        if (jobs.length || committed !== goal) active = true;
        else {
            busy = false;
            book.classList.remove('is-busy');
            settle(goal);
        }
    }
    pushBook();
    if (window.desk3d) window.desk3d.render();

    if (active || busy) requestAnimationFrame(frame);
    else ticking = false;
}

function settle(target) {
    flipped = target;
    committed = target;
    goal = target;
    layoutSheets();
    setState(target);
    document.body.classList.toggle('book-open', target !== 0);
    updateAccess();
    pushBook();
    if (window.desk3d) window.desk3d.render();
}

function goToPage(p, { instant = false } = {}) {
    p = clamp(p, 0, PAGES - 1);
    const target = flippedFor(p);
    const wasPos = pos;
    pos = isSingle() ? p : spreadStart(target);

    if (instant && !busy) {
        setView(viewGoal(target), 0);
        settle(target);
        return;
    }
    if (target === goal && !busy) {
        // Same sheets turned: a pan in the single-page layout
        setView(viewGoal(target), reducedMQ.matches ? 0 : PAN_MS);
        settle(target);
        if (pos !== wasPos) play(pos);
        return;
    }
    goal = target;
    onGoalChange();
}

function step(dir) {
    if (isSingle()) goToPage(pos + dir);
    else goToPage(spreadStart(clamp(goal + dir, 0, N)));
}

function goTo(name) {
    if (!(name in chapters)) return false;
    goToPage(chapters[name]);
    return true;
}

/* ──────────────────────────────────────────────
   7. PAGES COMING TO LIFE
   ──────────────────────────────────────────────
   Only without WebGL: play(p) (re)starts the CSS entrance of page p
   (css/pages.css); alternating two class names restarts the animations
   without a reflow. The WebGL pages hold still: the only feedback there is
   the hover highlight on what can be clicked (section 8). */
function play(p) {
    const el = pageEls[p];
    if (!el || reducedMQ.matches || gl()) return;
    const next = el.classList.contains('play-a') ? 'play-b' : 'play-a';
    el.classList.remove('play-a', 'play-b');
    el.classList.add(next, 'is-on');
}

/* ──────────────────────────────────────────────
   8. INPUT
   ────────────────────────────────────────────── */
function initInput() {
    // Chapter links anywhere (index page, bottom nav, "Get in touch", logo...)
    document.addEventListener('click', e => {
        const g = e.target.closest('[data-goto]');
        if (g) { e.preventDefault(); goTo(g.dataset.goto); return; }
        const a = e.target.closest('a[href^="#"]');
        if (a && goTo(a.getAttribute('href').slice(1))) e.preventDefault();
        const s = e.target.closest('[data-step]');
        if (s) step(Number(s.dataset.step));
    });

    // Click on the book turns a page; links and buttons inside keep working.
    // While pages move the HTML is hidden: the side of the click decides.
    let swiped = false;
    stage.addEventListener('click', e => {
        if (swiped) { swiped = false; return; }
        if (e.target.closest('a, button, input, [data-goto], .ui-top, .ui-bottom')) return;
        const face = e.target.closest('.face');
        if (face && !isSingle() && !busy) { step(face.classList.contains('face-front') ? 1 : -1); return; }
        const r = stage.getBoundingClientRect();
        if (!e.target.closest('#book') && !busy) return;   // a click on the desk does nothing
        step(e.clientX > r.left + r.width / 2 ? 1 : -1);
    });

    document.addEventListener('keydown', e => {
        if (e.target.closest('input, textarea, select') || e.altKey || e.ctrlKey || e.metaKey) return;
        const keys = {
            ArrowRight: () => step(1), PageDown: () => step(1), ArrowDown: () => step(1),
            ArrowLeft: () => step(-1), PageUp: () => step(-1), ArrowUp: () => step(-1),
            Home: () => goToPage(0), Escape: () => goToPage(0), End: () => goToPage(PAGES - 1),
        };
        if (keys[e.key]) { e.preventDefault(); keys[e.key](); }
    });

    // Wheel / trackpad: a page per notch, queued like fast clicks
    let acc = 0, lockUntil = 0;
    stage.addEventListener('wheel', e => {
        e.preventDefault();
        const now = performance.now();
        if (now < lockUntil) { acc = 0; return; }
        acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(acc) > 50) {
            step(Math.sign(acc));
            acc = 0;
            lockUntil = now + 180;
        }
    }, { passive: false });

    // Swipe
    let sx = 0, sy = 0, tracking = false;
    stage.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse') return;
        tracking = true; sx = e.clientX; sy = e.clientY;
    });
    stage.addEventListener('pointerup', e => {
        if (!tracking) return;
        tracking = false;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            swiped = true;
            setTimeout(() => { swiped = false; }, 400);
            step(dx < 0 ? 1 : -1);
        }
    });
    stage.addEventListener('pointercancel', () => { tracking = false; });

    // Hover: what can be clicked on a page lights up in WebGL (the HTML on top
    // is invisible but still under the pointer). The box is measured in page
    // coordinates, through the offsets, which ignore the 3D transforms.
    const CLICKABLE = 'a, button, [data-goto]';
    function pageBox(el, page) {
        let x = 0, y = 0, n = el;
        while (n && n !== page) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
        if (n !== page) return null;
        const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
        const pad = 3;
        return { x: x - pad, y: y - pad, w: el.offsetWidth + 2 * pad, h: el.offsetHeight + 2 * pad, r: r + pad,
                 dark: page.matches('.page-ink, .page-ink-blue, .page-electric, .page-cover') };
    }
    function setHovered(el) {
        if (el === hovered) return;
        hovered = el;
        if (!window.desk3d || !window.desk3d.setHover) return;
        const page = el && el.closest('.page');
        const box = page && pageBox(el, page);
        window.desk3d.setHover(page ? Number(page.dataset.page) : -1, box);
    }
    stage.addEventListener('pointerover', e => {
        if (e.pointerType !== 'mouse' || busy || !gl()) return setHovered(null);
        const el = e.target.closest(CLICKABLE);
        setHovered(el && el.closest('.page') ? el : null);
    });
    stage.addEventListener('pointerleave', () => setHovered(null));

    // Light parallax with the mouse (desktop only)
    window.addEventListener('pointermove', e => {
        if (e.pointerType !== 'mouse' || !fineMQ.matches || reducedMQ.matches) return;
        par.tx = (e.clientX / window.innerWidth) * 2 - 1;
        par.ty = (e.clientY / window.innerHeight) * 2 - 1;
        kick();
    }, { passive: true });

    // The same parallax on phones and tablets, from the gyroscope: tilting the
    // device moves the camera like the mouse does. Relative to how the device
    // is held (the rest angle slowly follows the hand), filtered so sensor
    // noise does not keep the scene redrawing. Browsers only send orientation
    // to secure pages (https, localhost); iOS also asks permission on a tap.
    if (document.documentElement.classList.contains('touch') && 'DeviceOrientationEvent' in window) {
        const RANGE = 11;                         // degrees of tilt for the full effect
        let base = null, sb = 0, sg = 0;
        // ?gyro=debug: a small panel with what the sensor sends
        let dbg = null, events = 0;
        if (/[?&]gyro=debug/.test(location.search)) {
            dbg = document.createElement('pre');
            dbg.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;margin:0;padding:6px 8px;font:11px/1.35 monospace;color:#9f9;background:rgba(0,0,0,.8);border-radius:6px;pointer-events:none;';
            document.body.appendChild(dbg);
            const show = () => {
                dbg.textContent = `secure: ${window.isSecureContext}  events: ${events}\n`
                    + `perm API: ${typeof DeviceOrientationEvent.requestPermission}\n`
                    + `par: ${par.tx.toFixed(2)} ${par.ty.toFixed(2)}  reduced: ${reducedMQ.matches}`;
            };
            show();
            setInterval(show, 250);
        }
        const onTilt = e => {
            events++;
            if (e.beta == null || e.gamma == null || reducedMQ.matches) return;
            // device axes -> screen axes, for any screen rotation
            const a = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
            let x = e.gamma, y = e.beta;
            if (a === 90) { x = e.beta; y = -e.gamma; }
            else if (a === 270 || a === -90) { x = -e.beta; y = e.gamma; }
            else if (a === 180) { x = -e.gamma; y = -e.beta; }
            if (!base) { base = { x, y }; sb = 0; sg = 0; }
            base.x += (x - base.x) * 0.004;       // rest angle follows the hand (a few seconds)
            base.y += (y - base.y) * 0.004;
            sg += ((x - base.x) - sg) * 0.25;     // low-pass against sensor noise
            sb += ((y - base.y) - sb) * 0.25;
            const tx = Math.round(clamp(sg / RANGE, -1, 1) * 40) / 40;
            const ty = Math.round(clamp(sb / RANGE, -1, 1) * 40) / 40;
            if (tx === par.tx && ty === par.ty) return;   // still within the dead zone
            par.tx = tx;
            par.ty = ty;
            kick();
        };
        // Listen at once (where access is already granted, events just flow); where
        // the browser wants permission (iOS, recent Chrome), it can only be asked
        // from a tap: the first touch on the page asks it
        window.addEventListener('deviceorientation', onTilt);
        const ask = DeviceOrientationEvent.requestPermission;
        if (typeof ask === 'function') {
            document.addEventListener('touchend', function once() {
                document.removeEventListener('touchend', once);
                ask.call(DeviceOrientationEvent).catch(() => {});
            });
        }
        window.addEventListener('orientationchange', () => { base = null; });
    }

    window.addEventListener('hashchange', () => {
        const id = location.hash.slice(1);
        if (id) goTo(id);
    });

    window.addEventListener('resize', fit);
    singleMQ.addEventListener('change', () => {
        fit();
        goToPage(isSingle() ? pos : spreadStart(flipped), { instant: true });
    });
}

/* ──────────────────────────────────────────────
   9. START
   ────────────────────────────────────────────── */
function start() {
    book = document.getElementById('book');
    desk = document.getElementById('desk');
    stage = document.getElementById('stage');
    status = document.getElementById('book-status');
    if (!book || !window.bookPages) return;

    sheets = [...book.querySelectorAll('.sheet')];
    pageEls = [...book.querySelectorAll('.page')].sort((a, b) => a.dataset.page - b.dataset.page);
    chapters = window.bookPages.chapters;
    N = sheets.length;
    PAGES = pageEls.length;

    book.style.setProperty('--pw', `${PAGE_W}px`);
    book.style.setProperty('--ph', `${PAGE_H}px`);

    fit();
    initInput();

    const id = location.hash.slice(1);
    goToPage(id && id in chapters ? chapters[id] : 0, { instant: true });
    setTimeout(() => visiblePages().forEach(play), 350);

    requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('book-ready')));
    window.book = {
        goTo, goToPage, step,
        get page() { return pos; },
        pages: () => pageEls,
        // desk3d: the WebGL book is ready
        glReady() { if (!busy) { pushBook(); window.desk3d.render(); } },
    };
}

document.addEventListener('pagesReady', start, { once: true });

})();
