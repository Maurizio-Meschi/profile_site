/* ============================================================
   scene3d.js — Scroll-driven WebGL background (Three.js)
   ============================================================ */

import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

const GOLD   = new THREE.Color('#c9a86a');
const BLUE   = new THREE.Color('#3b82f6');
const INDIGO = new THREE.Color('#6366f1');

const CAM_Z = 10;
const FOV = 45;

/* Where the network globe sits while each section is on screen.
   x / y are fractions of the viewport, s is the radius as a fraction of its height. */
const SECTION_STATES = {
    projects:  { x:  0.40, y:  0.10, s: 0.16, op: 0.55, explode: 0.0 },
    stack:     { x: -0.40, y:  0.05, s: 0.13, op: 0.70, explode: 1.0 },
    education: { x:  0.40, y: -0.10, s: 0.12, op: 0.70, explode: 0.3 },
    contact:   { x:  0.00, y:  0.02, s: 0.30, op: 0.30, explode: 0.0 },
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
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

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', positions);
    lineGeo.setIndex(edges);
    const lineMat = new THREE.LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.32, depthWrite: false });
    const lines = new THREE.LineSegments(lineGeo, lineMat);

    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute('position', positions);
    const nodeMat = new THREE.PointsMaterial({
        color: GOLD, size: 0.07, map: tex, transparent: true, opacity: 0.9,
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
        color: BLUE, size: 0.16, map: tex, transparent: true, opacity: 1,
        depthWrite: false, blending: THREE.AdditiveBlending,
    });
    const packetPoints = new THREE.Points(packetGeo, packetMat);

    // Faceted core
    const coreMat = new THREE.MeshStandardMaterial({
        color: 0x161b25, metalness: 0.7, roughness: 0.3, flatShading: true,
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
    const rim = new THREE.PointLight(0x3b82f6, 5, 8);
    rim.position.set(-1.6, -1, 0.6);
    group.add(rim);

    function update(dt, time, explode) {
        const arr = positions.array;
        for (let i = 0; i < nVerts; i++) {
            const k = 1 + explode * 0.7 * jitter[i] + Math.sin(time * 1.2 + phase[i]) * 0.015;
            arr[i * 3]     = base[i * 3] * k;
            arr[i * 3 + 1] = base[i * 3 + 1] * k;
            arr[i * 3 + 2] = base[i * 3 + 2] * k;
        }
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

    return { group, shell, core, update, setOpacity };
}

/* ──────────────────────────────────────────────
   3. STAR FIELD  (wraps vertically around the camera)
   ────────────────────────────────────────────── */
function createField(count) {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const scale = new Float32Array(count);
    const phase = new Float32Array(count);
    const palette = [GOLD, GOLD, BLUE, INDIGO, new THREE.Color('#ffffff')];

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
    const colors = [GOLD, BLUE, INDIGO];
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
   5. MAIN
   ────────────────────────────────────────────── */
function init() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let renderer;
    try { renderer = createRenderer(); } catch (e) { console.warn('WebGL unavailable:', e); return; }

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0b0d12, 0.035);
    const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, CAM_Z);
    scene.add(camera);
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));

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
    let keys = [];

    function measure() {
        const w = window.innerWidth, h = window.innerHeight;
        renderer.setSize(w, h);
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
            if (narrow) { s.x *= 0.35; s.op *= 0.7; }
            keys.push({ at: a, id, s }, { at: b, id, s });
        }

        const maxScroll = document.documentElement.scrollHeight - h;
        for (const k of keys) k.at = Math.min(k.at, maxScroll);
        solids.layout(maxScroll * upp + viewH * 0.6, viewH, camera.aspect, narrow);
    }

    function heroState() {
        const el = avatar();
        if (!el) return { x: 0.3 * viewW, y: 0, s: viewH * 0.2, op: 1, explode: 0 };
        const r = el.getBoundingClientRect();
        return {
            x: (r.left + r.width / 2 - window.innerWidth / 2) * upp,
            y: -(r.top + r.height / 2 - window.innerHeight / 2) * upp,
            s: (r.width / 2) * upp * 1.5,
            op: 1,
            explode: 0,
        };
    }

    function stateAt(scrollY) {
        const resolve = k => k.id === 'hero'
            ? heroState()
            : { x: k.s.x * viewW, y: k.s.y * viewH, s: k.s.s * viewH, op: k.s.op, explode: k.s.explode };

        if (scrollY <= keys[0].at) return resolve(keys[0]);
        for (let i = 0; i < keys.length - 1; i++) {
            const k0 = keys[i], k1 = keys[i + 1];
            if (scrollY <= k1.at) {
                const t = k1.at === k0.at ? 1 : smooth(clamp((scrollY - k0.at) / (k1.at - k0.at), 0, 1));
                const a = resolve(k0), b = resolve(k1);
                return {
                    x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t),
                    op: lerp(a.op, b.op, t), explode: lerp(a.explode, b.explode, t),
                };
            }
        }
        return resolve(keys[keys.length - 1]);
    }

    measure();
    window.addEventListener('resize', measure);
    new ResizeObserver(() => measure()).observe(document.body);

    const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
    window.addEventListener('pointermove', e => {
        mouse.x = e.clientX / window.innerWidth - 0.5;
        mouse.y = e.clientY / window.innerHeight - 0.5;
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
        globe.update(dt, time, cur.explode);

        solids.update(time, smoothScroll, vel);

        renderer.render(scene, camera);
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

if (document.getElementById('hero')) init();
else document.addEventListener('componentsLoaded', init, { once: true });
