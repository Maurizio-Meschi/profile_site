/* ============================================================
   scene3d.js — Scroll-driven WebGL background (Three.js)
   ============================================================ */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const GOLD   = new THREE.Color('#c9a86a');
const LAVENDER = new THREE.Color('#9aa8ff');
const ROSE   = new THREE.Color('#e9a08e');
const CREAM  = new THREE.Color('#f2efe6');

/* Background palettes, one per section: [base, glow A, glow B] */
const PALETTES = [
    ['#0d1020', '#2c3378', '#6e4128'],   // hero       — night with a golden horizon
    ['#0b1126', '#22408a', '#5a2f58'],   // projects   — deep blue & plum
    ['#0e0f24', '#3d3283', '#6b4626'],   // stack      — violet & amber
    ['#120f20', '#5b3a74', '#7a4a2a'],   // education  — mauve & copper
    ['#150e1e', '#74354c', '#2b3878'],   // contact    — rose sunset
].map(p => p.map(c => new THREE.Color(c)));

const CAM_Z = 10;
const FOV = 45;

/* Where the network globe sits while each section is on screen.
   x / y are fractions of the viewport, s is the radius as a fraction of its height. */
const SECTION_STATES = {
    projects:  { x:  0.40, y:  0.10, s: 0.16, op: 0.55, explode: 0.0, idx: 1 },
    stack:     { x: -0.40, y:  0.05, s: 0.13, op: 0.70, explode: 1.0, idx: 2 },
    education: { x:  0.40, y: -0.10, s: 0.12, op: 0.70, explode: 0.3, idx: 3 },
    contact:   { x:  0.00, y:  0.02, s: 0.30, op: 0.30, explode: 0.0, idx: 4 },
};

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);
// Frame-rate independent damping factor (f is the per-frame factor at 60fps)
const damp = (f, dt) => 1 - Math.pow(1 - f, dt * 60);

/* ──────────────────────────────────────────────
   1. SETUP
   ────────────────────────────────────────────── */
function createRenderer() {
    const canvas = document.createElement('canvas');
    canvas.id = 'bg3d';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    // CSS (#bg3d) owns the on-screen size; never let three.js write inline pixel sizes
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setClearColor(0x000000, 0);
    return renderer;
}

function dotTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.35, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
}

/* ──────────────────────────────────────────────
   2. NETWORK GLOBE  (nodes + links + data packets)
   ────────────────────────────────────────────── */
function createGlobe(tex) {
    const src = new THREE.IcosahedronGeometry(1, 3).getAttribute('position');

    // Merge duplicated vertices and collect unique edges
    const verts = [];
    const lookup = new Map();
    const tri = [];
    for (let i = 0; i < src.count; i++) {
        const x = src.getX(i), y = src.getY(i), z = src.getZ(i);
        const key = `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
        if (!lookup.has(key)) { lookup.set(key, verts.length / 3); verts.push(x, y, z); }
        tri.push(lookup.get(key));
    }
    const edgeSet = new Set();
    const edges = [];
    for (let i = 0; i < tri.length; i += 3) {
        for (const [a, b] of [[tri[i], tri[i + 1]], [tri[i + 1], tri[i + 2]], [tri[i + 2], tri[i]]]) {
            const key = a < b ? `${a}-${b}` : `${b}-${a}`;
            if (!edgeSet.has(key)) { edgeSet.add(key); edges.push(a, b); }
        }
    }
    const nVerts = verts.length / 3;
    const adjacency = Array.from({ length: nVerts }, () => []);
    for (let i = 0; i < edges.length; i += 2) {
        adjacency[edges[i]].push(edges[i + 1]);
        adjacency[edges[i + 1]].push(edges[i]);
    }

    const base = new Float32Array(verts);
    const jitter = new Float32Array(nVerts).map(() => 0.3 + Math.random() * 1.2);
    const phase = new Float32Array(nVerts).map(() => Math.random() * Math.PI * 2);
    const positions = new THREE.BufferAttribute(new Float32Array(verts), 3);
    positions.setUsage(THREE.DynamicDrawUsage);
    const colors = new THREE.BufferAttribute(new Float32Array(nVerts * 3), 3);
    colors.setUsage(THREE.DynamicDrawUsage);

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', positions);
    lineGeo.setAttribute('color', colors);
    lineGeo.setIndex(edges);
    const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false });
    const lines = new THREE.LineSegments(lineGeo, lineMat);

    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute('position', positions);
    nodeGeo.setAttribute('color', colors);
    const nodeMat = new THREE.PointsMaterial({
        vertexColors: true, size: 0.07, map: tex, transparent: true, opacity: 0.9,
        depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const nodes = new THREE.Points(nodeGeo, nodeMat);

    // Packets travelling along the links
    const PACKETS = 36;
    const packets = Array.from({ length: PACKETS }, () => {
        const a = Math.floor(Math.random() * nVerts);
        const nb = adjacency[a];
        return { a, b: nb[Math.floor(Math.random() * nb.length)], t: Math.random(), speed: 0.8 + Math.random() * 1.6 };
    });
    const packetPos = new THREE.BufferAttribute(new Float32Array(PACKETS * 3), 3);
    packetPos.setUsage(THREE.DynamicDrawUsage);
    const packetGeo = new THREE.BufferGeometry();
    packetGeo.setAttribute('position', packetPos);
    const packetMat = new THREE.PointsMaterial({
        color: LAVENDER, size: 0.16, map: tex, transparent: true, opacity: 1,
        depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const packetPoints = new THREE.Points(packetGeo, packetMat);

    // Faceted core
    const coreMat = new THREE.MeshStandardMaterial({
        color: 0x161a33, metalness: 0.7, roughness: 0.3, flatShading: true,
        emissive: 0x1d1608, transparent: true,
    });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), coreMat);
    const coreEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(core.geometry),
        new THREE.LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.6 })
    );
    core.add(coreEdges);

    const shell = new THREE.Group();
    shell.add(lines, nodes, packetPoints);

    const group = new THREE.Group();
    group.add(shell, core);

    const light = new THREE.PointLight(0xc9a86a, 6, 8);
    light.position.set(1.4, 1.2, 1.6);
    group.add(light);
    const rim = new THREE.PointLight(0x8f9cff, 5, 8);
    rim.position.set(-1.6, -1, 0.6);
    group.add(rim);

    /* Ripples: waves of light that sweep across the sphere from a point */
    const ripples = [];
    const dir = new THREE.Vector3();
    const rotated = new THREE.Vector3();
    const inv = new THREE.Matrix4();
    const WAVE_COLOR = CREAM.clone().lerp(LAVENDER, 0.4);

    function ripple(time, origin) {
        ripples.push({ dir: origin ? origin.clone().normalize() : dir.randomDirection().clone(), t0: time });
        if (ripples.length > 4) ripples.shift();
    }

    // pointer = position in the globe's local units (radius 1), or null when away
    function rippleAtPointer(time, pointer) {
        const d2 = pointer.x * pointer.x + pointer.y * pointer.y;
        if (d2 > 1.4) return false;
        const z = Math.sqrt(Math.max(0, 1 - d2));
        inv.copy(shell.matrix).invert();
        ripple(time, new THREE.Vector3(pointer.x, pointer.y, z).applyMatrix4(inv));
        return true;
    }

    function update(dt, time, explode, pointer, hover) {
        const arr = positions.array;
        const col = colors.array;
        shell.updateMatrix();
        for (let r = ripples.length - 1; r >= 0; r--) if (time - ripples[r].t0 > 2.6) ripples.splice(r, 1);

        for (let i = 0; i < nVerts; i++) {
            const bx = base[i * 3], by = base[i * 3 + 1], bz = base[i * 3 + 2];
            let k = 1 + explode * 0.7 * jitter[i] + Math.sin(time * 1.2 + phase[i]) * 0.015;
            let glow = 0;

            for (const rp of ripples) {
                const age = time - rp.t0;
                const ang = Math.acos(clamp(bx * rp.dir.x + by * rp.dir.y + bz * rp.dir.z, -1, 1));
                const w = Math.exp(-Math.pow((ang - age * 1.7) / 0.22, 2)) * (1 - age / 2.6);
                k += w * 0.16;
                glow += w;
            }

            if (hover > 0.01) {
                rotated.set(bx, by, bz).applyMatrix4(shell.matrix);
                if (rotated.z > -0.1) {
                    const dx = rotated.x - pointer.x, dy = rotated.y - pointer.y;
                    const m = Math.exp(-(dx * dx + dy * dy) * 7) * hover;
                    k += m * 0.32;
                    glow += m * 0.6;
                }
            }

            arr[i * 3]     = bx * k;
            arr[i * 3 + 1] = by * k;
            arr[i * 3 + 2] = bz * k;

            const g = clamp(glow, 0, 1);
            col[i * 3]     = lerp(GOLD.r, WAVE_COLOR.r, g) * (1 + g);
            col[i * 3 + 1] = lerp(GOLD.g, WAVE_COLOR.g, g) * (1 + g);
            col[i * 3 + 2] = lerp(GOLD.b, WAVE_COLOR.b, g) * (1 + g);
        }
        colors.needsUpdate = true;
        positions.needsUpdate = true;

        const pa = packetPos.array;
        for (let i = 0; i < PACKETS; i++) {
            const p = packets[i];
            p.t += dt * p.speed;
            if (p.t >= 1) {
                p.t -= 1;
                const nb = adjacency[p.b];
                let next = nb[Math.floor(Math.random() * nb.length)];
                if (next === p.a && nb.length > 1) next = nb[(nb.indexOf(next) + 1) % nb.length];
                p.a = p.b;
                p.b = next;
            }
            pa[i * 3]     = lerp(arr[p.a * 3],     arr[p.b * 3],     p.t);
            pa[i * 3 + 1] = lerp(arr[p.a * 3 + 1], arr[p.b * 3 + 1], p.t);
            pa[i * 3 + 2] = lerp(arr[p.a * 3 + 2], arr[p.b * 3 + 2], p.t);
        }
        packetPos.needsUpdate = true;
    }

    function setOpacity(op) {
        lineMat.opacity = 0.32 * op;
        nodeMat.opacity = 0.9 * op;
        packetMat.opacity = op;
        coreMat.opacity = clamp(op * 1.4, 0, 1);
        coreEdges.material.opacity = 0.6 * op;
    }

    return { group, shell, core, update, setOpacity, ripple, rippleAtPointer };
}

/* ──────────────────────────────────────────────
   3. STAR FIELD  (wraps vertically around the camera)
   ────────────────────────────────────────────── */
function createField(count) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const scale = new Float32Array(count);
    const phase = new Float32Array(count);
    const palette = [GOLD, GOLD, LAVENDER, ROSE, CREAM];

    for (let i = 0; i < count; i++) {
        pos[i * 3]     = (Math.random() - 0.5) * 40;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 40;
        pos[i * 3 + 2] = -22 + Math.random() * 28;
        const c = palette[Math.floor(Math.random() * palette.length)];
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        scale[i] = 0.4 + Math.random() * 1.8;
        phase[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aScale', new THREE.BufferAttribute(scale, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));

    const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
        uniforms: {
            uTime:  { value: 0 },
            uCamY:  { value: 0 },
            uRange: { value: 40 },
            uSize:  { value: 3.2 * Math.min(window.devicePixelRatio, 2) },
            uWarp:  { value: 0 },
        },
        vertexShader: /* glsl */`
            uniform float uTime, uCamY, uRange, uSize, uWarp;
            attribute float aScale, aPhase;
            varying float vAlpha;
            varying vec3 vColor;
            void main() {
                vec3 p = position;
                p.y = uCamY + mod(p.y - uCamY + uRange * 0.5, uRange) - uRange * 0.5;
                p.x += sin(uTime * 0.15 + aPhase) * 0.25;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_Position = projectionMatrix * mv;
                float depth = -mv.z;
                gl_PointSize = uSize * aScale * (10.0 / depth) * (1.0 + uWarp * 0.6);
                vAlpha = (0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.3 + aPhase * 6.0)))
                       * smoothstep(34.0, 12.0, depth) * smoothstep(0.8, 4.0, depth);
                vColor = color;
            }
        `,
        fragmentShader: /* glsl */`
            varying float vAlpha;
            varying vec3 vColor;
            void main() {
                float d = length(gl_PointCoord - 0.5);
                if (d > 0.5) discard;
                float a = smoothstep(0.5, 0.0, d);
                gl_FragColor = vec4(vColor, a * a * vAlpha * 0.85);
            }
        `,
    });

    return new THREE.Points(geo, mat);
}

/* ──────────────────────────────────────────────
   4. FLOATING WIREFRAME SOLIDS
   ────────────────────────────────────────────── */
function createSolids() {
    const geos = [
        new THREE.TorusKnotGeometry(0.55, 0.16, 64, 8),
        new THREE.OctahedronGeometry(0.8),
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.TorusGeometry(0.65, 0.2, 8, 20),
        new THREE.DodecahedronGeometry(0.75),
        new THREE.TetrahedronGeometry(0.9),
        new THREE.IcosahedronGeometry(0.8, 0),
        new THREE.CylinderGeometry(0.5, 0.5, 1.1, 6, 1),
    ];
    const colors = [GOLD, LAVENDER, ROSE];
    const group = new THREE.Group();
    const items = [];

    const COUNT = 14;
    for (let i = 0; i < COUNT; i++) {
        const geo = geos[i % geos.length];
        const color = colors[i % colors.length];
        const mesh = new THREE.LineSegments(
            new THREE.EdgesGeometry(geo, 1),
            new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false })
        );
        const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.035, depthWrite: false }));
        mesh.add(fill);
        mesh.scale.setScalar(0.7 + Math.random() * 0.9);
        group.add(mesh);
        items.push({
            mesh,
            side: i % 2 === 0 ? 1 : -1,
            spread: 0.8 + Math.random() * 0.2,
            z: -1.5 - Math.random() * 6,
            frac: (i + 0.5) / COUNT,
            spin: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.8),
            phase: Math.random() * Math.PI * 2,
        });
    }

    function layout(totalWorldHeight, viewH, aspect, narrow) {
        for (const it of items) {
            it.mesh.material.opacity = narrow ? 0.18 : 0.38;
            const dist = CAM_Z - it.z;
            const halfW = (viewH * dist / CAM_Z) * aspect / 2;
            it.baseX = it.side * halfW * it.spread;
            it.baseY = -(it.frac * totalWorldHeight) + viewH * 0.2;
            it.mesh.position.set(it.baseX, it.baseY, it.z);
        }
    }

    function update(time, scrollY, vel) {
        for (const it of items) {
            const m = it.mesh;
            m.rotation.x = it.phase + time * it.spin.x + scrollY * 0.0012 * it.side;
            m.rotation.y = it.phase + time * it.spin.y + scrollY * 0.0018;
            m.rotation.z = time * it.spin.z * 0.5;
            m.position.y = it.baseY + Math.sin(time * 0.6 + it.phase) * 0.25 + vel * 0.004 * it.side;
        }
    }

    return { group, layout, update };
}

/* ──────────────────────────────────────────────
   5. BACKDROP  (flowing organic gradient + topographic contour lines + grain)
   ────────────────────────────────────────────── */
function createBackdrop() {
    const mat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
            uRes:    { value: new THREE.Vector2(1, 1) },
            uTime:   { value: 0 },
            uScroll: { value: 0 },
            uMouse:  { value: new THREE.Vector2(0, 0) },
            uBase:   { value: new THREE.Color() },
            uA:      { value: new THREE.Color() },
            uB:      { value: new THREE.Color() },
        },
        vertexShader: /* glsl */`
            void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
        `,
        fragmentShader: /* glsl */`
            uniform vec2 uRes, uMouse;
            uniform float uTime, uScroll;
            uniform vec3 uBase, uA, uB;

            // Sine-free hash (Dave Hoskins): no precision artifacts / diagonal banding
            float hash(vec2 p) {
                vec3 p3 = fract(vec3(p.xyx) * 0.1031);
                p3 += dot(p3, p3.yzx + 33.33);
                return fract((p3.x + p3.y) * p3.z);
            }
            float noise(vec2 p) {
                vec2 i = floor(p), f = fract(p);
                vec2 u = f * f * (3.0 - 2.0 * f);
                return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
                           mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
            }
            float fbm(vec2 p) {
                float v = 0.0, a = 0.5;
                mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
                for (int i = 0; i < 4; i++) { v += a * noise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
                return v;
            }

            void main() {
                vec2 uv = gl_FragCoord.xy / uRes;
                vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
                float t = uTime * 0.035;

                // Domain-warped noise drifting with the scroll, like flying over terrain
                vec2 q = p * 1.5 + vec2(0.0, uScroll);
                vec2 w = vec2(fbm(q + vec2(t, 0.0)), fbm(q + vec2(5.2, 1.3) - t));
                float n  = fbm(q + 1.8 * w + t * 0.5);
                float n2 = fbm(q * 0.7 - w + vec2(3.1, -t));

                vec3 col = uBase;
                col = mix(col, uA, smoothstep(0.30, 0.85, n) * 0.9);
                col = mix(col, uB, smoothstep(0.40, 0.90, n2) * 0.75);

                // Topographic contour lines on the height field
                float h = n * 14.0;
                float d = abs(fract(h) - 0.5);
                float line = 1.0 - smoothstep(0.0, max(fwidth(h) * 1.8, 0.02), 0.5 - d);
                float major = step(0.5, fract(h * 0.2 + 0.1));
                col += vec3(0.79, 0.66, 0.42) * line * mix(0.035, 0.07, major);

                // Soft light that follows the pointer
                float md = length(p - uMouse);
                col += uA * 0.45 * exp(-md * md * 5.0);

                // Vignette + film grain
                col *= 1.0 - 0.35 * pow(length(uv - 0.5) * 1.2, 2.0);
                // Static dithering: breaks up gradient banding without flickering
                col += (hash(gl_FragCoord.xy) - 0.5) * 0.012;

                gl_FragColor = vec4(col, 1.0);
            }
        `,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -10;

    function setPalette(idx) {
        const i0 = clamp(Math.floor(idx), 0, PALETTES.length - 1);
        const i1 = Math.min(i0 + 1, PALETTES.length - 1);
        const f = smooth(clamp(idx - i0, 0, 1));
        mat.uniforms.uBase.value.copy(PALETTES[i0][0]).lerp(PALETTES[i1][0], f);
        mat.uniforms.uA.value.copy(PALETTES[i0][1]).lerp(PALETTES[i1][1], f);
        mat.uniforms.uB.value.copy(PALETTES[i0][2]).lerp(PALETTES[i1][2], f);
    }

    return { mesh, uniforms: mat.uniforms, setPalette };
}

/* ──────────────────────────────────────────────
   6. MAIN
   ────────────────────────────────────────────── */
function init() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let renderer;
    try { renderer = createRenderer(); } catch (e) { console.warn('WebGL unavailable:', e); return; }

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0d1020, 0.035);
    const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, CAM_Z);
    scene.add(camera);
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));

    const backdrop = createBackdrop();
    scene.add(backdrop.mesh);

    const tex = dotTexture();
    const globe = createGlobe(tex);
    camera.add(globe.group);           // globe lives in screen space
    globe.group.position.z = -CAM_Z;

    const field = createField(window.innerWidth < 700 ? 900 : 1800);
    scene.add(field);

    const solids = createSolids();
    scene.add(solids.group);

    const avatar = () => document.querySelector('.hero-avatar');

    let viewH = 0, viewW = 0, upp = 0;  // world units at the globe plane, units per pixel
    let canvasW = 0, canvasH = 0;
    let keys = [];

    function measure() {
        const w = window.innerWidth;
        // Mobile URL bars change innerHeight while scrolling: the canvas is sized with 100lvh
        // (the tallest viewport), so it only really resizes on rotation or window changes.
        const h = Math.max(renderer.domElement.clientHeight, window.innerHeight);
        const dpr = Math.min(window.devicePixelRatio, 1.75);
        if (w !== canvasW || Math.abs(h - canvasH) > 1 || dpr !== renderer.getPixelRatio()) {
            canvasW = w;
            canvasH = h;
            renderer.setPixelRatio(dpr);
            field.material.uniforms.uSize.value = 3.2 * dpr;
            renderer.setSize(w, h, false);
            renderer.getDrawingBufferSize(backdrop.uniforms.uRes.value);
        }
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        viewH = 2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z;
        viewW = viewH * camera.aspect;
        upp = viewH / h;

        // Scroll keyframes: hold each section's state while it fills the screen
        const narrow = w < 700;
        keys = [{ at: 0, id: 'hero' }];
        const heroEl = document.getElementById('hero');
        keys.push({ at: heroEl ? heroEl.offsetHeight * 0.3 : h * 0.3, id: 'hero' });
        for (const id of Object.keys(SECTION_STATES)) {
            const el = document.getElementById(id);
            if (!el) continue;
            const top = el.getBoundingClientRect().top + window.scrollY;
            const prev = keys[keys.length - 1].at;
            const a = Math.max(prev + h * 0.2, top - h * 0.35);
            const b = Math.max(a, top + el.offsetHeight - h * 0.75);
            const s = { ...SECTION_STATES[id] };
            if (narrow) { s.x *= 0.35; s.op *= 0.5; }
            keys.push({ at: a, id, s }, { at: b, id, s });
        }

        const maxScroll = document.documentElement.scrollHeight - h;
        for (const k of keys) k.at = Math.min(k.at, maxScroll);
        solids.layout(maxScroll * upp + viewH * 0.6, viewH, camera.aspect, narrow);
    }

    function heroState() {
        const el = avatar();
        if (!el) return { x: 0.3 * viewW, y: 0, s: viewH * 0.2, op: 1, explode: 0, idx: 0 };
        const r = el.getBoundingClientRect();
        return {
            x: (r.left + r.width / 2 - canvasW / 2) * upp,
            y: -(r.top + r.height / 2 - canvasH / 2) * upp,
            s: (r.width / 2) * upp * 1.5,
            op: 1,
            explode: 0,
            idx: 0,
        };
    }

    function stateAt(scrollY) {
        const resolve = k => k.id === 'hero'
            ? heroState()
            : { x: k.s.x * viewW, y: k.s.y * viewH, s: k.s.s * viewH, op: k.s.op, explode: k.s.explode, idx: k.s.idx };

        if (scrollY <= keys[0].at) return resolve(keys[0]);
        for (let i = 0; i < keys.length - 1; i++) {
            const k0 = keys[i], k1 = keys[i + 1];
            if (scrollY <= k1.at) {
                const t = k1.at === k0.at ? 1 : smooth(clamp((scrollY - k0.at) / (k1.at - k0.at), 0, 1));
                const a = resolve(k0), b = resolve(k1);
                return {
                    x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t),
                    op: lerp(a.op, b.op, t), explode: lerp(a.explode, b.explode, t), idx: lerp(a.idx, b.idx, t),
                };
            }
        }
        return resolve(keys[keys.length - 1]);
    }

    measure();
    window.addEventListener('resize', measure);
    new ResizeObserver(() => measure()).observe(document.body);

    const mouse = { x: 0, y: 0, sx: 0, sy: 0, inside: false };
    window.addEventListener('pointermove', e => {
        mouse.x = e.clientX / canvasW - 0.5;
        mouse.y = e.clientY / canvasH - 0.5;
        mouse.inside = e.pointerType === 'mouse';
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { mouse.inside = false; });

    const pointer = new THREE.Vector2();
    let hover = 0;
    let nextAutoRipple = 1.5;
    window.addEventListener('pointerdown', e => {
        const px = ((e.clientX / canvasW - 0.5) * viewW - cur.x) / cur.s;
        const py = (-(e.clientY / canvasH - 0.5) * viewH - cur.y) / cur.s;
        if (globe.rippleAtPointer(clock.elapsedTime, { x: px, y: py })) nextAutoRipple = clock.elapsedTime + 5;
    }, { passive: true });

    const cur = { ...stateAt(window.scrollY) };
    let smoothScroll = window.scrollY;
    let lastScroll = window.scrollY;
    let vel = 0;
    let spin = 0;
    const clock = new THREE.Clock();

    function frame() {
        const dt = Math.min(clock.getDelta(), 0.05);
        const time = clock.elapsedTime;
        const sy = window.scrollY;

        vel = lerp(vel, (sy - lastScroll) / (dt * 60 || 1), damp(0.15, dt));
        lastScroll = sy;
        smoothScroll = lerp(smoothScroll, sy, damp(0.1, dt));

        mouse.sx = lerp(mouse.sx, mouse.x, damp(0.05, dt));
        mouse.sy = lerp(mouse.sy, mouse.y, damp(0.05, dt));

        // Camera glides down through the field, slightly behind the content
        camera.position.x = mouse.sx * 0.8;
        camera.position.y = -smoothScroll * upp * 0.9 - mouse.sy * 0.5;
        camera.rotation.z = clamp(vel * 0.0008, -0.04, 0.04);
        field.material.uniforms.uCamY.value = camera.position.y;
        field.material.uniforms.uTime.value = time;
        field.material.uniforms.uWarp.value = clamp(Math.abs(vel) / 60, 0, 1);

        // Globe: interpolate between section states (fast follow so it sticks to the avatar)
        const target = stateAt(sy);
        const f = damp(sy < (keys[1]?.at ?? 0) ? 0.5 : 0.12, dt);
        for (const k of ['x', 'y', 's', 'op', 'explode']) cur[k] = lerp(cur[k], target[k], f);
        cur.idx = lerp(cur.idx, target.idx, damp(0.06, dt));

        // Backdrop: palette follows the section, terrain drifts with the scroll
        backdrop.setPalette(cur.idx);
        backdrop.uniforms.uTime.value = time;
        backdrop.uniforms.uScroll.value = smoothScroll / canvasH * 0.35;
        backdrop.uniforms.uMouse.value.set(mouse.sx * camera.aspect, -mouse.sy);

        // Pointer in the globe's local units
        pointer.set((mouse.x * viewW - cur.x) / cur.s, (-mouse.y * viewH - cur.y) / cur.s);
        const near = mouse.inside && pointer.lengthSq() < 1.8 ? 1 : 0;
        hover = lerp(hover, near, damp(0.1, dt));

        if (time > nextAutoRipple) {
            globe.ripple(time);
            nextAutoRipple = time + 3.5 + Math.random() * 3;
        }

        globe.group.position.x = cur.x;
        globe.group.position.y = cur.y;
        globe.group.scale.setScalar(cur.s);
        globe.setOpacity(cur.op);

        spin += dt * 0.18 + vel * 0.0025;
        globe.shell.rotation.y = spin;
        globe.shell.rotation.x = 0.35 + mouse.sy * 0.6 + Math.sin(time * 0.3) * 0.08;
        globe.shell.rotation.z = mouse.sx * 0.3;
        globe.core.rotation.y = -spin * 1.6;
        globe.core.rotation.x = time * 0.4;
        globe.update(dt, time, cur.explode, pointer, hover);

        solids.update(time, smoothScroll, vel);

        renderer.render(scene, camera);
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

if (document.getElementById('hero')) init();
else document.addEventListener('componentsLoaded', init, { once: true });
