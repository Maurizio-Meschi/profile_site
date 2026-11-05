/* ============================================================
   desk3d.js — The lit scene: desk, lamp, props and the book
   ------------------------------------------------------------
   One lamp above the book lights everything in a dark room: the
   scanned walnut desk, the props, and the book itself — boards,
   paper stacks and pages, which curl as they turn and cast real
   shadows on the desk and on the pages below them.

   The pages' content is the real HTML (scripts/pages.js) "photographed"
   into textures with html-to-image; the HTML itself stays invisibly on
   top of the WebGL book for links and accessibility (see book.css).

   The camera is the CSS camera (perspective 1800px, origin 50% 18%,
   desk tilt and parallax), so WebGL and HTML line up. book.js calls
   sync()/setBook() with the state and render() once per frame while
   anything moves; nothing is drawn when the scene is still.
   ============================================================ */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toCanvas } from 'https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/+esm';

const PERSPECTIVE = 1800;         // must match #stage in css/book.css
const ORIGIN_Y = 0.18;            // perspective-origin y
const PW = 500;                   // page size, book units (see book.js)
const PH = 680;
const SEG = 24;                   // must match book.js
const MM = 2.8;                   // book units per millimetre
const BOARD_T = 1.8;              // must match book.js
const PAPER_T = 0.9;

/* The lamp hangs a little behind and left of the book (towards the top of
   the screen), aimed at it: lifted pages throw their shadow towards the
   viewer, as under a real desk lamp */
const LAMP = { x: -160, y: 560, h: 2500, aimX: 0, aimY: -30, angle: 0.34, intensity: 3.2, ambient: 0.03, near: 2000, far: 2900 };


/* ──────────────────────────────────────────────
   PAGES: the photo of the page, plus the hover highlight
   The pages themselves hold still (no entrance or ambient motion: it cost
   frames and sharpness). The only feedback is on what can be clicked: under
   the pointer it lights up with a soft ring, like a lifted card.
   ────────────────────────────────────────────── */
const PAGE_GLSL = /* glsl */`
uniform vec4 uHover;              // hovered element: x, y, w, h (page px, y down)
uniform vec4 uHoverFx;            // corner radius, strength 0..1, dark page, -
#ifdef USE_MAP
const vec2 PG = vec2(${PW}.0, ${PH}.0);
vec3 over(vec3 lin, vec3 srgb, float a) { return pow(mix(pow(max(lin, 0.0), vec3(1.0 / 2.2)), srgb, clamp(a, 0.0, 1.0)), vec3(2.2)); }
vec4 pageColor(vec2 uv) {
    // a slight negative LOD bias keeps small type crisp on the tilted page
    vec4 col = texture2D(map, uv, -0.5);
    float a = uHoverFx.y;
    if (a > 0.001) {
        vec2 p = vec2(uv.x * PG.x, (1.0 - uv.y) * PG.y);
        float rad = uHoverFx.x;
        vec2 d2 = abs(p - (uHover.xy + uHover.zw * 0.5)) - uHover.zw * 0.5 + rad;
        float d = length(max(d2, 0.0)) + min(max(d2.x, d2.y), 0.0) - rad;   // <0 inside
        if (d < 14.0) {
            bool dark = uHoverFx.z > 0.5;
            vec3 ring = dark ? vec3(0.62, 0.74, 1.0) : vec3(0.18, 0.36, 1.0);
            float edge = 1.0 - smoothstep(0.4, 1.4, abs(d - 0.3));
            float glow = d > 0.0 ? exp(-d / 6.0) * 0.16 : 0.0;
            float fill = d < 0.0 ? (dark ? 0.08 : 0.07) : 0.0;
            col.rgb = over(col.rgb, dark ? vec3(1.0) : vec3(0.3, 0.45, 1.0), fill * a);
            col.rgb = over(col.rgb, ring, (edge * 0.38 + glow) * a);
        }
    }
    return col;
}
#endif
`;

function pageMaterial(side) {
    const m = new THREE.MeshLambertMaterial({ color: '#ffffff', toneMapped: false, side });
    const u = { uHover: { value: new THREE.Vector4() }, uHoverFx: { value: new THREE.Vector4() } };
    m.userData.u = u;
    m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, u);
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + PAGE_GLSL)
            .replace('#include <map_fragment>', '#ifdef USE_MAP\n diffuseColor *= pageColor(vMapUv);\n#endif');
    };
    return m;
}

/* Soft shadows at half the cost: three's PCF filter reads the shadow map 17
   times for every lit pixel (the map is packed in RGBA, each read is a full
   texture fetch), and that was the largest part of a frame while a page
   turns. Nine reads on a rotated disk give the same soft edge. */
const PCF9 = `#if defined( SHADOWMAP_TYPE_PCF )
			vec2 r = shadowRadius / shadowMapSize;
			vec2 uv = shadowCoord.xy;
			float z = shadowCoord.z;
			shadow = (
				texture2DCompare( shadowMap, uv, z ) * 2.0 +
				texture2DCompare( shadowMap, uv + r * vec2(  0.92,  0.38 ), z ) +
				texture2DCompare( shadowMap, uv + r * vec2( -0.38,  0.92 ), z ) +
				texture2DCompare( shadowMap, uv + r * vec2( -0.92, -0.38 ), z ) +
				texture2DCompare( shadowMap, uv + r * vec2(  0.38, -0.92 ), z ) +
				texture2DCompare( shadowMap, uv + r * vec2(  0.35,  0.35 ), z ) +
				texture2DCompare( shadowMap, uv + r * vec2( -0.35,  0.35 ), z ) +
				texture2DCompare( shadowMap, uv + r * vec2( -0.35, -0.35 ), z ) +
				texture2DCompare( shadowMap, uv + r * vec2(  0.35, -0.35 ), z )
			) * ( 1.0 / 10.0 );`;
{
    const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
    const re = /#if defined\( SHADOWMAP_TYPE_PCF \)[\s\S]*?\) \* \( 1\.0 \/ 17\.0 \);/;
    if (re.test(chunk)) THREE.ShaderChunk.shadowmap_pars_fragment = chunk.replace(re, PCF9);
}

const canvas = document.getElementById('desk-gl');
let renderer = null;
try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
    console.warn('desk3d: WebGL unavailable, keeping the flat desk', e);
}
if (renderer) init();

function init() {
    // Full device resolution (up to 2x): the pages are for reading
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#000000');
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.035;             // a hint of room for the metals, the room is dark

    const camera = new THREE.PerspectiveCamera();
    camera.matrixAutoUpdate = false;

    // desk: tilted like #desk; world: book units, origin at the desk centre,
    // x right, y away from the viewer, z up from the desk
    const desk = new THREE.Group();
    desk.rotation.order = 'XYZ';
    scene.add(desk);
    const world = new THREE.Group();
    desk.add(world);

    /* ---------- lamp ---------- */
    const lamp = new THREE.SpotLight('#ffffff', LAMP.intensity, 0, LAMP.angle, 1, 0);
    lamp.position.set(LAMP.x, LAMP.y, LAMP.h);
    lamp.target.position.set(LAMP.aimX, LAMP.aimY, 0);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.camera.near = LAMP.near;
    lamp.shadow.camera.far = LAMP.far;
    lamp.shadow.radius = 5;
    lamp.shadow.bias = -0.0004;
    lamp.shadow.normalBias = 0.8;
    world.add(lamp, lamp.target, new THREE.AmbientLight('#ffffff', LAMP.ambient));

    /* ---------- desk: scanned walnut, darkened to the near-black of the room ---------- */
    const tl = new THREE.TextureLoader();
    const wood = (file, srgb) => {
        const t = tl.load(`assets/3d/wood/${file}`, () => requestRender(true));
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(5.2, 3.8);
        t.anisotropy = renderer.capabilities.getMaxAnisotropy();
        return t;
    };
    const woodMat = new THREE.MeshStandardMaterial({
        color: '#2e2a27',                             // tints the light walnut scan to a dark stain
        map: wood('walnut_diff_2k.jpg', true),
        roughnessMap: wood('walnut_rough_1k.jpg'),
        normalMap: wood('walnut_nor_gl_2k.jpg'),
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.75,
        metalness: 0,
    });
    const top = new THREE.Mesh(new THREE.PlaneGeometry(7600, 5600), woodMat);
    top.receiveShadow = true;
    world.add(top);

    /* ---------- the book ---------- */
    const bookGroup = new THREE.Group();
    world.add(bookGroup);
    const paperMat = new THREE.MeshLambertMaterial({ color: '#efece6', toneMapped: false });
    const boardMat = new THREE.MeshLambertMaterial({ color: '#141416', toneMapped: false });
    const edgeMat = new THREE.MeshLambertMaterial({ color: '#dcd7cd', toneMapped: false });
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0.5, 0, 0.5);                       // origin at the spine, bottom
    function stackMesh(mat) {
        const m = new THREE.Mesh(box, mat);
        m.castShadow = true;
        m.receiveShadow = true;
        bookGroup.add(m);
        return m;
    }
    const blocks = {
        L: { board: stackMesh(boardMat), paper: stackMesh(edgeMat), top: stackMesh(boardMat) },
        R: { board: stackMesh(boardMat), paper: stackMesh(edgeMat), top: stackMesh(boardMat) },
    };
    function layoutStack(b, s, side) {
        const parts = [b.board, b.paper, b.top];
        if (!s) { parts.forEach(p => { p.visible = false; }); return; }
        let z = 0;
        const put = (m, h) => {
            m.visible = h > 0;
            m.scale.set(PW, PH, Math.max(h, 0.01));      // never a negative scale: it would turn faces inside out
            m.position.set(side < 0 ? -PW : 0, 0, z);
            z += h;
        };
        put(b.board, s.board === false ? 0 : BOARD_T);
        put(b.paper, s.leaves * PAPER_T);
        put(b.top, s.topBoard ? BOARD_T : 0);
    }

    // Sheets: a strip of SEG segments; front and back share it
    const sheets = [];
    let pageTex = [];
    function makeSheet(i) {
        const geo = new THREE.BufferGeometry();
        const cols = SEG + 1;
        const posArr = new Float32Array(cols * 2 * 3);
        const nrmArr = new Float32Array(cols * 2 * 3);
        const uvArr = new Float32Array(cols * 2 * 2);
        const idx = [];
        for (let c = 0; c < cols; c++) {
            uvArr.set([c / SEG, 0, c / SEG, 1], c * 4);
            if (c < SEG) {
                const a = c * 2, b = a + 1, d = a + 2, e = a + 3;
                idx.push(a, d, b, b, d, e);
            }
        }
        geo.setIndex(idx);
        geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        const front = new THREE.Mesh(geo, pageMaterial(THREE.FrontSide));
        const back = new THREE.Mesh(geo, pageMaterial(THREE.BackSide));
        front.material.shadowSide = THREE.DoubleSide;
        front.receiveShadow = back.receiveShadow = true;
        back.castShadow = false;
        bookGroup.add(front, back);
        const s = { geo, front, back, key: '', cover: false };
        sheets.push(s);
        return s;
    }

    const flat0 = new Array(SEG).fill(0);
    const flat180 = new Array(SEG).fill(-180);
    const sw = PW / SEG;
    function poseSheet(s, angles, z) {
        const key = `${z.toFixed(2)}|${angles[0].toFixed(2)}|${angles[SEG >> 1].toFixed(2)}|${angles[SEG - 1].toFixed(2)}`;
        if (key === s.key) return;
        s.key = key;
        const P = s.geo.attributes.position.array;
        const Nn = s.geo.attributes.normal.array;
        let x = 0, zz = z;
        for (let c = 0; c <= SEG; c++) {
            // vertex column c sits at the end of segment c-1
            if (c > 0) {
                const a = angles[c - 1] * Math.PI / 180;
                x += sw * Math.cos(a);
                zz -= sw * Math.sin(a);
            }
            // normal: average of the two neighbouring segments
            const a0 = angles[Math.max(0, c - 1)] * Math.PI / 180;
            const a1 = angles[Math.min(SEG - 1, c)] * Math.PI / 180;
            const nx = (Math.sin(a0) + Math.sin(a1)) / 2, nz = (Math.cos(a0) + Math.cos(a1)) / 2;
            const nl = Math.hypot(nx, nz) || 1;
            for (let r = 0; r < 2; r++) {
                const o = (c * 2 + r) * 3;
                P[o] = x; P[o + 1] = r ? PH / 2 : -PH / 2; P[o + 2] = zz;
                Nn[o] = nx / nl; Nn[o + 1] = 0; Nn[o + 2] = nz / nl;
            }
        }
        s.geo.attributes.position.needsUpdate = true;
        s.geo.attributes.normal.needsUpdate = true;
        s.geo.computeBoundingSphere();
    }

    /* ---------- props ---------- */
    world.add(makePen(), makeRam());
    new GLTFLoader().load('assets/3d/potted_plant_04/potted_plant_04_1k.gltf', g => {
        const plant = g.scene;
        plant.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        plant.rotation.x = Math.PI / 2;             // glTF is y-up, the desk is z-up
        plant.scale.setScalar(1000 * MM * 0.62);    // ~11 cm wide
        plant.position.set(-760, 330, 0);
        world.add(plant);
        requestRender(true);
    }, undefined, e => console.warn('desk3d: plant model', e));

    /* ---------- state from book.js ---------- */
    let view = window.__deskView || null;
    let bookState = null;
    let dirty = true;
    let shadowsDirty = true;

    function sync(v) {
        if (view && v.tilt === view.tilt && v.rz === view.rz && v.shift === view.shift && v.bookRz === view.bookRz && v.s === view.s && v.deskY === view.deskY) return;
        // Tilt and parallax move desk, lamp and book together: the shadow map
        // stays valid (only its matrix follows, see render). Moving the book on
        // the desk or rescaling it changes what the lamp sees
        if (!view || v.shift !== view.shift || v.bookRz !== view.bookRz || v.s !== view.s) shadowsDirty = true;
        view = v;
        dirty = true;
    }

    let lastFlipped = -1;
    function setBook(st) {
        if (!st || !st.N) return;
        while (sheets.length < st.N) {
            const i = sheets.length;
            makeSheet(i);
            applyTextures(2 * i);
            applyTextures(2 * i + 1);
        }
        sheets.forEach((s, i) => { s.cover = i === 0 || i === st.N - 1; });
        if (st.flipped !== lastFlipped || st.turning.length || (bookState && bookState.turning.length)) {
            lastFlipped = st.flipped;
            layoutStack(blocks.L, st.stacks.left, -1);
            layoutStack(blocks.R, st.stacks.right, 1);
            const turning = new Map(st.turning.map(t => [t.index, t]));
            // The surface on top of each stack, not counting sheets in the air
            let topL = -1, topR = -1;
            for (let i = st.flipped - 1; i >= 0; i--) if (!turning.has(i)) { topL = i; break; }
            for (let i = st.flipped; i < st.N; i++) if (!turning.has(i)) { topR = i; break; }
            sheets.forEach((s, i) => {
                const t = turning.get(i);
                // A page in the air casts its shadow on the desk and the resting pages,
                // but does not receive any: a curved sheet shadowing itself shows
                // stripes (shadow acne)
                if (t) {
                    poseSheet(s, t.angles, t.z + 0.6);
                    s.front.castShadow = true;
                    s.front.receiveShadow = s.back.receiveShadow = false;
                } else {
                    poseSheet(s, i < st.flipped ? flat180 : flat0, st.rest[i]);
                    s.front.castShadow = false;
                    s.front.receiveShadow = s.back.receiveShadow = true;
                }
                // Only the surfaces that can be seen are drawn
                const visibleRest = !t && (i === topL || i === topR);
                s.front.visible = s.back.visible = !!t || visibleRest;
            });
            shadowsDirty = true;
            dirty = true;
        }
        bookState = st;
    }

    const pageMat = p => { const s = sheets[p >> 1]; return s && (p % 2 ? s.back : s.front).material; };
    function applyTextures(p) {
        const m = pageMat(p), tex = pageTex[p];
        if (!m || !tex) return;
        const hadMap = !!m.map;
        m.map = tex;
        m.color.set('#ffffff');
        if (!hadMap) m.needsUpdate = true;
        requestRender(false);
    }

    /* ---------- hover highlight (set by book.js) ---------- */
    const hover = { page: -1, a: 0, target: 0, raf: 0 };
    let lastBookRender = -1e9;
    function setHover(page, box) {
        if (page !== hover.page && hover.page >= 0) {
            const old = pageMat(hover.page);
            if (old) old.userData.u.uHoverFx.value.y = 0;
            hover.a = 0;
        }
        hover.page = box ? page : hover.page;
        hover.target = box ? 1 : 0;
        if (box) hover.a = 0;                           // a new element: light it up from zero
        const m = pageMat(hover.page);
        if (m && box) {
            m.userData.u.uHover.value.set(box.x, box.y, box.w, box.h);
            m.userData.u.uHoverFx.value.x = Math.min(box.r, box.w / 2, box.h / 2);
            m.userData.u.uHoverFx.value.z = box.dark ? 1 : 0;
        }
        if (!hover.raf) hover.raf = requestAnimationFrame(fadeHover);
    }
    // a short fade (about 150 ms), drawn only when book.js is not drawing anyway
    let fadeLast = 0;
    function fadeHover(now) {
        const dt = Math.min(50, now - (fadeLast || now - 16));
        fadeLast = now;
        const step = dt / 150;
        hover.a = hover.target > hover.a ? Math.min(hover.target, hover.a + step) : Math.max(hover.target, hover.a - step);
        const m = pageMat(hover.page);
        if (m) m.userData.u.uHoverFx.value.y = hover.a * hover.a * (3 - 2 * hover.a);
        dirty = true;
        if (performance.now() - lastBookRender > 24) render();
        if (hover.a !== hover.target) hover.raf = requestAnimationFrame(fadeHover);
        else { hover.raf = 0; fadeLast = 0; }
    }

    function render() {
        if (!dirty || !view) return;
        dirty = false;
        const W = window.innerWidth, H = window.innerHeight;
        const pr = renderer.getPixelRatio();
        if (canvas.width !== Math.round(W * pr) || canvas.height !== Math.round(H * pr)) renderer.setSize(W, H, false);

        // CSS camera: at (W/2, H*0.18, P) looking into the screen (y up here)
        const ox = W / 2, oy = H * ORIGIN_Y, P = PERSPECTIVE;
        const near = 10, far = 8000, k = near / P;
        camera.projectionMatrix.makePerspective(-ox * k, (W - ox) * k, oy * k, (oy - H) * k, near, far);
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        camera.matrix.makeTranslation(ox, -oy, P);
        camera.matrixWorld.copy(camera.matrix);
        camera.matrixWorldInverse.copy(camera.matrix).invert();

        desk.position.set(W / 2, -(H / 2 + view.deskY), 0);
        desk.rotation.set(THREE.MathUtils.degToRad(-view.tilt), 0, THREE.MathUtils.degToRad(-view.rz));
        world.scale.setScalar(view.s);
        bookGroup.position.set(view.shift, 0, 0);
        bookGroup.rotation.z = THREE.MathUtils.degToRad(-view.bookRz);

        // The shadow camera rolls with the desk (its "up" is the desk's y axis),
        // so a shadow map drawn at one tilt still fits the scene at another;
        // its depth range scales with the book
        scene.updateMatrixWorld();
        lamp.shadow.camera.up.set(0, 1, 0).transformDirection(world.matrixWorld);
        const sc = lamp.shadow.camera;
        if (sc.near !== LAMP.near * view.s) {
            sc.near = LAMP.near * view.s;
            sc.far = LAMP.far * view.s;
            sc.updateProjectionMatrix();
            lamp.shadow.normalBias = 0.8 * view.s;
            shadowsDirty = true;
        }
        if (shadowsDirty) { renderer.shadowMap.needsUpdate = true; shadowsDirty = false; }
        else lamp.shadow.updateMatrices(lamp);       // re-aim the existing map at the moved scene
        renderer.render(scene, camera);
    }

    function requestRender(shadows) {
        if (shadows) shadowsDirty = true;
        dirty = true;
        requestAnimationFrame(render);
    }
    window.addEventListener('resize', () => requestRender(true));

    const api = {
        bookReady: false,
        sync, setBook, setHover,
        render() { lastBookRender = performance.now(); render(); },
    };
    window.desk3d = api;
    if (window.__bookState) setBook(window.__bookState);
    document.documentElement.classList.add('gl-ready');
    requestRender(true);

    /* ---------- page textures: the HTML pages, photographed ---------- */
    rasterizePages(pageTex, applyTextures, () => {
        api.bookReady = true;
        document.documentElement.classList.add('gl-book');
        requestRender(true);
        if (bookApi()) bookApi().glReady();
    }, renderer.capabilities.getMaxAnisotropy());
}

/* ──────────────────────────────────────────────
   PAGE TEXTURES
   Each page is cloned into an off-screen host (so live animations and
   hidden states of the real page do not leak in) and drawn to a canvas.
   Visible pages first, then outwards; the book turns in WebGL as soon as
   the pages around the current spread are ready.
   ────────────────────────────────────────────── */
/* The book API from book.js (until it starts, window.book is the #book
   element itself, by id) */
function bookApi() {
    return window.book && typeof window.book.pages === 'function' ? window.book : null;
}
function breathe() {
    return new Promise(r => (window.requestIdleCallback
        ? window.requestIdleCallback(r, { timeout: 120 })
        : setTimeout(r, 30)));
}

/* Web fonts inlined for the page photos: only the latin subsets of the
   families in the Google Fonts stylesheet (it lists dozens of subsets) */
async function embedFonts() {
    const link = document.querySelector('link[href*="fonts.googleapis.com/css"]');
    if (!link) return '';
    const css = await (await fetch(link.href)).text();
    const blocks = css.split(/\/\*\s*([\w-]+)\s*\*\//).slice(1);   // [subset, block, subset, block, ...]
    const keep = [];
    for (let i = 0; i < blocks.length; i += 2) if (blocks[i] === 'latin') keep.push(blocks[i + 1]);
    const toData = async url => {
        const blob = await (await fetch(url)).blob();
        return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
    };
    const out = await Promise.all(keep.map(async b => {
        const m = b.match(/url\((https:[^)]+)\)/);
        return m ? b.replace(m[1], await toData(m[1])) : b;
    }));
    return out.join('\n');
}

/* The live "online" dot is a pseudo-element shown only on the page in view
   (.is-on): in the photo it is a real element, lit and still */
function addStatusDot(clone) {
    const num = clone.querySelector('.stat-item:first-child .stat-num');
    if (!num) return;
    const d = document.createElement('span');
    d.style.cssText = 'display:inline-block;width:6px;height:6px;margin-right:6px;vertical-align:1px;'
        + 'border-radius:50%;background:#3dff9a;box-shadow:0 0 8px #3dff9a;';
    num.prepend(d);
}

async function rasterizePages(out, onTexture, onReady, maxAniso) {
    while (!bookApi()) await new Promise(r => setTimeout(r, 50));
    const pages = bookApi().pages();
    if (!pages.length) return;
    await document.fonts.ready;
    let fontEmbedCSS = '';
    try { fontEmbedCSS = await embedFonts(); } catch (e) { console.warn('desk3d: fonts not embedded', e); }

    const host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-20000px;top:0;width:500px;height:680px;pointer-events:none;contain:strict;';
    document.body.appendChild(host);
    // Photos at twice the page size (on a 1x screen the page is drawn at about
    // half that: supersampled type; on 2x screens about 1:1)
    const ratio = 2;

    async function shoot(i) {
        const clone = pages[i].cloneNode(true);
        clone.classList.remove('play-a', 'play-b', 'is-on');
        clone.removeAttribute('aria-hidden');
        clone.inert = false;
        clone.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
        addStatusDot(clone);
        host.replaceChildren(clone);
        const c = await toCanvas(clone, { width: PW, height: PH, pixelRatio: ratio, fontEmbedCSS, skipAutoScale: true });
        host.replaceChildren();
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        // the back of a sheet is seen mirrored
        if (i % 2) { tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = -1; tex.offset.x = 1; }
        const old = out[i];
        out[i] = tex;
        onTexture(i);
        if (old) old.dispose();
    }

    // Order: around the page in view, nearest first
    const here = bookApi().page || 0;
    const order = [...pages.keys()].sort((a, b) => Math.abs(a - here) - Math.abs(b - here));
    let done = 0, ready = false;
    for (const i of order) {
        try { await shoot(i); } catch (e) { console.warn('desk3d: page', i, 'not rasterised', e); }
        done++;
        // the spread in view and two sheets either side: enough to start turning
        if (!ready && done >= Math.min(pages.length, 8)) { ready = true; onReady(); }
        await breathe();
    }
    if (!ready) onReady();

    // Project cards get their GitHub languages later: photograph those pages again
    document.addEventListener('pagesUpdated', async () => {
        for (const i of [4, 5, 6]) { try { await shoot(i); } catch (e) { /* keep the old one */ } }
    });
}

/* ──────────────────────────────────────────────
   PEN: lacquered barrel, chrome cap, clip and cone
   ────────────────────────────────────────────── */
function makePen() {
    const lacquer = new THREE.MeshPhysicalMaterial({ color: '#08080a', roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.05 });
    const chrome = new THREE.MeshStandardMaterial({ color: '#f2f3f5', metalness: 1, roughness: 0.12 });
    const tipMat = new THREE.MeshStandardMaterial({ color: '#2a2b2f', metalness: 1, roughness: 0.3 });
    const g = new THREE.Group();
    const R = 4.6 * MM;
    const seg = 48;
    const part = (geo, mat, y) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = y;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
        return mesh;
    };
    const end = part(new THREE.SphereGeometry(R, seg, 16, 0, Math.PI * 2, 0, Math.PI / 2), chrome, 70 * MM);
    end.scale.y = 0.35;
    part(new THREE.CylinderGeometry(R, R, 52 * MM, seg), lacquer, 44 * MM);
    part(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 2.2 * MM, seg), chrome, 17 * MM);
    part(new THREE.CylinderGeometry(R * 0.97, R * 0.92, 62 * MM, seg), lacquer, -15 * MM);
    part(new THREE.CylinderGeometry(R * 0.92, R * 0.25, 16 * MM, seg), chrome, -54 * MM);
    part(new THREE.CylinderGeometry(R * 0.25, R * 0.06, 4 * MM, 24), tipMat, -64 * MM);
    const clip = part(new THREE.BoxGeometry(2.4 * MM, 40 * MM, 1.0 * MM), chrome, 46 * MM);
    clip.position.z = R + 0.5 * MM;
    const ball = part(new THREE.SphereGeometry(1.4 * MM, 20, 12), chrome, 27 * MM);
    ball.position.z = R + 0.6 * MM;
    g.position.set(-660, -230, R);
    g.rotation.z = THREE.MathUtils.degToRad(24);
    return g;
}

/* ──────────────────────────────────────────────
   DDR5 MODULE: PCB with notches, memory chips with laser marking,
   PMIC, SMD row, gold fingers, label. Dimensions in mm.
   ────────────────────────────────────────────── */
function textTexture(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
}

function makeRam() {
    const w = 133.35, h = 31.25, th = 1.2;
    const g = new THREE.Group();
    const s = new THREE.Shape();
    const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, key = x0 + 63.4;
    s.moveTo(x0, y0);
    s.lineTo(key - 0.9, y0); s.lineTo(key - 0.9, y0 + 4.2); s.lineTo(key + 0.9, y0 + 4.2); s.lineTo(key + 0.9, y0);
    s.lineTo(x1, y0);
    s.lineTo(x1, y0 + 13); s.absarc(x1, y0 + 15, 2, -Math.PI / 2, Math.PI / 2, true); s.lineTo(x1, y1);
    s.lineTo(x0, y1);
    s.lineTo(x0, y0 + 17); s.absarc(x0, y0 + 15, 2, Math.PI / 2, -Math.PI / 2, true); s.lineTo(x0, y0);
    const pcb = new THREE.Mesh(
        new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.1, bevelSegments: 2, curveSegments: 16 }),
        new THREE.MeshPhysicalMaterial({ color: '#0c4529', roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 }),
    );
    pcb.castShadow = pcb.receiveShadow = true;
    g.add(pcb);

    const silk = new THREE.Mesh(new THREE.PlaneGeometry(60, 4), new THREE.MeshBasicMaterial({
        transparent: true,
        map: textTexture(1200, 80, (c, W, H) => {
            c.fillStyle = 'rgba(235,245,238,.7)';
            c.font = '600 46px JetBrains Mono, monospace';
            c.textBaseline = 'middle';
            c.fillText('PC5-48000  1Rx8  REV 1.2', 0, H / 2);
        }),
    }));
    silk.position.set(x0 + 33, y1 - 3, th + 0.02);
    g.add(silk);

    const chipTex = textTexture(256, 256, (c, W, H) => {
        const gr = c.createLinearGradient(0, 0, W, H);
        gr.addColorStop(0, '#1d1e22'); gr.addColorStop(1, '#0a0a0c');
        c.fillStyle = gr; c.fillRect(0, 0, W, H);
        c.fillStyle = '#76777f'; c.textAlign = 'center';
        c.font = '700 44px JetBrains Mono, monospace'; c.fillText('MM D5', W / 2, 108);
        c.font = '30px JetBrains Mono, monospace'; c.fillText('16Gb·6000', W / 2, 150);
        c.fillStyle = '#56575e'; c.font = '26px JetBrains Mono, monospace'; c.fillText('2650 GE', W / 2, 188);
        c.beginPath(); c.arc(30, 30, 9, 0, Math.PI * 2); c.fillStyle = '#2c2d33'; c.fill();
    });
    const side = new THREE.MeshStandardMaterial({ color: '#0f0f12', roughness: 0.5 });
    const chipMat = [side, side, side, side, new THREE.MeshStandardMaterial({ map: chipTex, roughness: 0.6 }), side];
    const chipGeo = new THREE.BoxGeometry(10.5, 11.5, 1.1);
    [-56, -43, -30, -17, 17, 30, 43, 56].forEach(x => {
        const chip = new THREE.Mesh(chipGeo, chipMat);
        chip.position.set(x, 3.4, th + 0.55);
        chip.castShadow = chip.receiveShadow = true;
        g.add(chip);
    });
    const pmic = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 0.9), chipMat);
    pmic.position.set(0, 4, th + 0.45);
    pmic.castShadow = true;
    g.add(pmic);

    const label = new THREE.Mesh(new THREE.PlaneGeometry(34, 9.5), new THREE.MeshStandardMaterial({
        metalness: 0.6, roughness: 0.28,
        map: textTexture(1024, 288, (c, W, H) => {
            const gr = c.createLinearGradient(0, 0, W, H);
            gr.addColorStop(0, '#f4f5f7'); gr.addColorStop(0.45, '#c3c8cf'); gr.addColorStop(0.7, '#eef0f3'); gr.addColorStop(1, '#b8bdc5');
            c.fillStyle = gr; c.fillRect(0, 0, W, H);
            const holo = c.createLinearGradient(0, 0, W, 0);
            holo.addColorStop(0.3, 'rgba(255,120,220,.16)'); holo.addColorStop(0.55, 'rgba(90,230,255,.2)'); holo.addColorStop(0.8, 'rgba(170,255,120,.12)');
            c.fillStyle = holo; c.fillRect(0, 0, W, H);
            c.fillStyle = '#141519';
            c.font = '700 92px Inter, sans-serif'; c.fillText('DDR5 · 32 GB', 34, 118);
            c.font = '52px JetBrains Mono, monospace'; c.fillStyle = '#383a40';
            c.fillText('6000 MT/s  CL30  1.35V', 34, 196);
            for (let i = 0, x = 34; i < 34; i++) { const bw = [3, 6, 3, 9][i % 4]; if (i % 2 === 0) c.fillRect(x, 222, bw, 40); x += bw + 4; }
        }),
    }));
    label.position.set(36.5, 3.4, th + 1.16);
    g.add(label);

    const mtx = new THREE.Matrix4();
    const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.8, 0.6), new THREE.MeshStandardMaterial({ color: '#8b7350', roughness: 0.6 }), 44);
    for (let i = 0; i < 44; i++) {
        mtx.makeTranslation(-60 + i * 2.8 + (i > 21 ? 3 : 0), -7.2, th + 0.3);
        caps.setMatrixAt(i, mtx);
    }
    g.add(caps);

    const gold = new THREE.MeshStandardMaterial({ color: '#f2c66a', metalness: 1, roughness: 0.22 });
    const pins = [];
    for (let x = x0 + 2.5; x < x1 - 2.5; x += 0.85) if (Math.abs(x - key) > 1.6) pins.push(x);
    const fingers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 4, 0.05), gold, pins.length);
    pins.forEach((x, i) => { mtx.makeTranslation(x, y0 + 2.4, th + 0.03); fingers.setMatrixAt(i, mtx); });
    g.add(fingers);

    g.scale.setScalar(MM);
    g.position.set(690, 40, 0);
    g.rotation.z = THREE.MathUtils.degToRad(72);
    return g;
}
