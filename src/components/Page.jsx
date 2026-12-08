import React, { forwardRef, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import AsciiEffect, { ASCII_EFFECTS } from './AsciiEffect';
import { ThemeProvider, useTheme } from '@contexts/ThemeContext';
import Typography from './Typography';
import Container from './Container';
import Button from './Button';
import ButtonGroup from './ButtonGroup';
import Icon from './Icon';
import { useGeniePortal } from './Genie';
import FloatingActionButton from './FloatingActionButton';

// =============================================================================
// DECORATIVE BACKGROUNDS
// =============================================================================
// Shared by Page, Container and Card through the `background*` props. Every
// pattern is drawn in CSS (styles/Page.css) from the active theme's color
// variables, so it follows theme changes and nested themes.

export const BACKGROUND_PATTERNS = [
    'grid', 'graph', 'dots', 'lines', 'diagonal', 'crosshatch',
    'checker', 'hex', 'plus', 'waves', 'zigzag', 'rings', 'rays'
];

// Animated by default; pass backgroundMotion="none" for a still version.
export const BACKGROUND_DYNAMIC = ['aurora', 'gradient', 'glow'];

// Drawn with depth. The first three move: a tilted plane, stacked cubes and a tunnel. The rest are quiet and
// still: well and halo (a centre) and blocks (an isometric lattice).
export const BACKGROUND_DEPTH = ['isometric', 'cubes', 'tunnel', 'well', 'halo', 'blocks'];

// Painted with light, haze and grain instead of lines. All still.
export const BACKGROUND_ART = ['mist', 'paper', 'dunes', 'sunrise', 'nebula', 'ribbons'];

export const BACKGROUNDS = [...BACKGROUND_PATTERNS, ...BACKGROUND_DYNAMIC, ...BACKGROUND_DEPTH, ...BACKGROUND_ART];

// Effects are a second layer over the background, still behind the content (the `effect` prop): any effect goes
// with any background. Meteors cross it on their own, the trail follows the pointer, and the last three are
// WebGL (below).
export const BACKGROUND_EFFECTS = ['meteors', 'trail', 'silk', 'ripples', 'sparks', 'flicker', 'warp', 'globe', 'llamas', 'flowers'];

// Where the pointer is over an element with the trail effect, kept in two variables on its effect layer (not on
// the element, whose every child would be restyled), written once a frame.
let trailAt = null;
if (typeof document !== 'undefined') {
    document.addEventListener('pointermove', (event) => {
        const layer = event.target.closest?.('.effect-trail')?.querySelector(':scope > .bg-effect');
        if (!layer) return;
        const waiting = trailAt;
        trailAt = { layer, x: event.clientX, y: event.clientY };
        if (waiting) return;
        requestAnimationFrame(() => {
            const at = trailAt;
            trailAt = null;
            const box = at.layer.getBoundingClientRect();
            at.layer.style.setProperty('--bg-x', `${at.x - box.left}px`);
            at.layer.style.setProperty('--bg-y', `${at.y - box.top}px`);
        });
    }, { passive: true });
}

export const BACKGROUND_TONES = ['auto', 'primary', 'secondary', 'tertiary', 'neutral', 'text', 'contrast'];

// Fill colors a pattern has to stay readable against (the backgroundColor prop).
const BACKGROUND_SURFACES = ['primary', 'secondary', 'tertiary'];

// Success, warning and error signal state; Page, Container and Card do not
// accept them as a fill color.
export const STATUS_COLORS = ['success', 'warning', 'error'];
export const BACKGROUND_INTENSITIES = ['subtle', 'medium', 'strong'];
export const BACKGROUND_SIZES = ['sm', 'md', 'lg'];
export const BACKGROUND_MOTIONS = ['none', 'drift', 'pulse'];
export const BACKGROUND_SPEEDS = ['slow', 'normal', 'fast'];
export const BACKGROUND_FADES = ['none', 'radial', 'radial-inverse', 'top', 'bottom', 'left', 'right', 'center'];

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

/**
 * Class names for the background props shared by Page, Container and Card.
 *
 * background          pattern or dynamic background name ('none' / null for no background)
 * backgroundTone      theme color the pattern is drawn in; 'auto' picks one that contrasts with backgroundColor
 * backgroundColor     the component's own fill color, used by the 'auto' tone
 * backgroundIntensity how strongly the pattern shows
 * backgroundSize      scale of the repeating pattern
 * backgroundMotion    'drift' scrolls a pattern, 'pulse' breathes it, 'none' stops any animation
 * backgroundSpeed     'slow', 'normal' or 'fast': how long one loop of a moving background takes
 * effect              a second layer over the background: 'meteors', 'trail', 'silk', 'ripples', 'sparks', 'flicker', 'warp', 'globe', 'llamas', 'flowers'
 * backgroundFade      fades the background out: 'radial' toward the edges, 'radial-inverse' toward a clear centre,
 *                     'top' / 'bottom' / 'left' / 'right' toward that side, 'center' from the left and right
 *                     edges toward a clear middle
 */
export function getBackgroundClass({
    background = null,
    backgroundTone = 'auto',
    backgroundIntensity = 'subtle',
    backgroundSize = 'md',
    backgroundMotion = null,
    backgroundFade = 'none',
    backgroundSpeed = 'normal',
    backgroundColor = null,
    effect = null
} = {}) {
    const drawn = Boolean(background) && BACKGROUNDS.includes(background);
    const moving = BACKGROUND_EFFECTS.includes(effect);
    if (!drawn && !moving) return '';

    const classes = [
        'has-background',
        ...(drawn ? [`bg-${background}`] : []),
        ...(moving ? ['has-effect', `effect-${effect}`] : []),
        `bg-tone-${pick(backgroundTone, BACKGROUND_TONES, 'auto')}`,
        `bg-intensity-${pick(backgroundIntensity, BACKGROUND_INTENSITIES, 'subtle')}`,
        `bg-size-${pick(backgroundSize, BACKGROUND_SIZES, 'md')}`
    ];
    if (BACKGROUND_SURFACES.includes(backgroundColor)) classes.push(`bg-on-${backgroundColor}`);
    if (BACKGROUND_MOTIONS.includes(backgroundMotion)) classes.push(`bg-motion-${backgroundMotion}`);
    if (backgroundSpeed === 'slow' || backgroundSpeed === 'fast') classes.push(`bg-pace-${backgroundSpeed}`);
    if (backgroundFade && backgroundFade !== 'none' && BACKGROUND_FADES.includes(backgroundFade)) {
        classes.push(`bg-fade-${backgroundFade}`);
    }
    return classes.join(' ');
}

// =============================================================================
// WEBGL BACKGROUNDS
// =============================================================================
// Shader effects, for pages built to carry them: no page uses one unless it asks. One WebGL context for the whole app
// draws every such effect that is on screen, at most 60 times a second, and copies each into the small canvas
// its owner holds (`BackgroundEffect`: out of the layout, behind the content, never taking a click), so the number
// of them is not held to the browser's handful of contexts. Nothing is drawn while a background is off screen,
// the tab is hidden or the system asks for reduced motion. Colours are the owner's tone and the theme's next
// brand colour, read again when the theme or its mode changes.
export const BACKGROUND_GL = ['silk', 'ripples', 'sparks', 'flicker', 'warp', 'globe'];

const GL_VERTEX = 'attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }';
const GL_HEAD = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float t; uniform vec2 size; uniform vec3 tone; uniform vec3 next; uniform float strength; uniform float scale;
float chance(vec2 v) { return fract(sin(dot(v, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(chance(i), chance(i + vec2(1.0, 0.0)), f.x), mix(chance(i + vec2(0.0, 1.0)), chance(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
    float v = 0.0; float a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; }
    return v;
}
vec4 paint();
void main() {
    vec4 c = paint();
    float d = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 128.0 * min(1.0, c.a * 40.0);
    c.a = clamp(c.a + d, 0.0, 1.0);
    c.rgb = clamp(c.rgb + d, 0.0, c.a);
    gl_FragColor = c;
}
`;
// Each shader returns a premultiplied colour; the head adds a one-step dither so a soft gradient never bands. A line is
// about one device pixel wide whatever the size of the layer, and `scale` is the size of the drawing's features.
const GL_SHADERS = {
    // Silk: slow folds of satin in the tone and the next colour, with a thin bright crease where a fold turns over.
    silk: `vec4 paint() {
        vec2 p = gl_FragCoord.xy / size.y / scale;
        vec2 q = vec2(fbm(p * 1.1 + vec2(0.0, t * 0.04)), fbm(p * 1.1 + vec2(5.2, 1.3) - t * 0.03));
        float f = fbm(p * 1.0 + 2.2 * q + t * 0.02);
        float body = smoothstep(0.3, 0.8, f);
        float crease = pow(abs(sin(f * 7.0 + q.x * 2.5)), 24.0) * body;
        vec3 colour = mix(tone, next, clamp(0.12 * smoothstep(0.25, 0.85, q.y) + 0.8 * crease, 0.0, 1.0));
        float a = strength * (0.9 * body + 3.0 * crease);
        return vec4(colour * a, a);
    }`,
    // Ripples: contour lines of a slowly moving surface, one pixel wide, every fifth one lit.
    ripples: `float height(vec2 p) {
        return (vnoise(p * 1.7 + vec2(t * 0.03, -t * 0.02)) * 0.55 + vnoise(p * 3.4 - vec2(t * 0.02, 0.0)) * 0.3 + vnoise(p * 6.8) * 0.15) * 9.0;
    }
    vec4 paint() {
        vec2 p = gl_FragCoord.xy / size.y / scale;
        float e = 1.0 / size.y / scale;
        float h = height(p);
        float slope = max(length(vec2(height(p + vec2(e, 0.0)) - h, height(p + vec2(0.0, e)) - h)) / e, 0.01);
        float near = abs(fract(h + 0.5) - 0.5) / slope * size.y * scale;
        float line = 1.0 - smoothstep(0.55, 1.45, near);
        float lit = step(4.5, mod(floor(h + 0.5), 5.0));
        vec3 colour = mix(tone, next, lit);
        float a = strength * line * (1.2 + 2.2 * lit) * (0.55 + 0.45 * gl_FragCoord.y / size.y);
        return vec4(colour * a, a);
    }`,
    // Sparks: motes of light at three depths, drifting up and swaying, the near ones large and soft.
    sparks: `vec4 paint() {
        vec2 p = gl_FragCoord.xy / size.y / scale;
        float light = 0.0; float warm = 0.0;
        for (int i = 0; i < 3; i++) {
            float depth = float(i);
            float grid = 7.0 + depth * 6.0;
            vec2 q = p * grid + vec2(depth * 3.7, -t * (0.05 + 0.04 * depth));
            vec2 cell = floor(q);
            vec2 at = vec2(0.5) + 0.3 * vec2(sin(t * 0.3 + chance(cell) * 6.283), cos(t * 0.25 + chance(cell + 4.1) * 6.283));
            float present = step(0.62, chance(cell + 1.7));
            float radius = (0.34 - depth * 0.1) * (0.5 + 0.5 * chance(cell + 9.2));
            float bright = 0.55 + 0.45 * sin(t * 0.8 + chance(cell + 3.1) * 6.283);
            float mote = smoothstep(radius, radius * 0.15, length(fract(q) - at)) * present * bright * (1.0 - depth * 0.28);
            light += mote;
            warm += mote * step(0.9, chance(cell + 2.2));
        }
        vec3 colour = mix(tone, next, clamp(warm * 3.0, 0.0, 1.0));
        float a = strength * (light * 2.0 + warm * 2.5);
        return vec4(colour * a, a);
    }`,
    // Flicker: a matrix of round dots whose size and light follow a wave crossing slowly.
    flicker: `vec4 paint() {
        float cell = 0.034 * scale;
        vec2 g = gl_FragCoord.xy / size.y / cell;
        vec2 c = floor(g) + 0.5;
        float d = length(fract(g) - 0.5);
        float wave = 0.5 + 0.5 * sin(length(c * cell - vec2(0.5 * size.x / size.y, 0.25)) * 8.0 / scale - t * 0.6 + chance(c) * 0.5);
        float radius = 0.06 + 0.27 * wave * wave;
        float edge = cell / size.y;
        float dotted = 1.0 - smoothstep(radius - edge * 0.8, radius + edge * 0.8, d);
        vec3 colour = mix(tone, next, smoothstep(0.85, 1.0, wave));
        float a = strength * dotted * (0.35 + 1.4 * wave) * 1.2;
        return vec4(colour * a, a);
    }`,
    // Warp: hairline streaks flying out from the middle, each brightest at its head and fading away behind it.
    warp: `vec4 paint() {
        vec2 p = (gl_FragCoord.xy - 0.5 * size) / size.y;
        float lanes = floor(84.0 / scale);
        float turn = atan(p.y, p.x) / 6.2832 * lanes;
        float id = floor(turn);
        float seed = chance(vec2(id, 3.1));
        float r = length(p);
        float head = pow(fract(seed * 7.0 + t * (0.06 + 0.09 * seed)), 1.8) * 1.15;
        float along = (head - r) / (0.04 + 0.5 * head);
        float body = step(0.0, along) * step(along, 1.0) * pow(1.0 - along, 2.2);
        float arc = abs(fract(turn) - 0.5) * r * 6.2832 / lanes;
        float line = 1.0 - smoothstep(0.5 / size.y, 1.5 / size.y, arc);
        float lit = step(0.9, chance(vec2(id, 8.8)));
        vec3 colour = mix(tone, next, lit);
        float a = strength * body * line * smoothstep(0.02, 0.3, r) * (3.0 + 4.0 * lit);
        return vec4(colour * a, a);
    }`,
    // Globe: a sphere drawn as a graticule of one-pixel lines with a dot where they cross, lit from the upper left.
    globe: `vec4 paint() {
        float radius = 0.44 * size.y * scale;
        vec2 centre = vec2(mix(0.5, 0.78, smoothstep(0.9, 1.6, size.x / size.y)) * size.x, 0.5 * size.y);
        vec2 p = (gl_FragCoord.xy - centre) / radius;
        float one = 1.0 / radius;
        float inside = 1.0 - dot(p, p);
        float rim = 1.0 - smoothstep(one * 0.5, one * 1.6, abs(length(p) - 1.0));
        float z = sqrt(max(inside, 0.0));
        float lon = atan(p.x, max(z, 0.0001)) + t * 0.12;
        float lat = asin(clamp(p.y, -1.0, 1.0));
        float step15 = 0.2618;
        float lineWidth = one * 1.4 / max(z, 0.22) / step15;
        vec2 cell = vec2(lon, lat) / step15;
        vec2 near = abs(fract(cell + 0.5) - 0.5);
        float meridian = 1.0 - smoothstep(lineWidth * 0.4, lineWidth, near.x);
        float parallel = 1.0 - smoothstep(one * 0.7 / step15, one * 1.6 / step15, near.y);
        float knot = 1.0 - smoothstep(0.1, 0.16, length(near));
        float light = clamp(dot(vec3(p, z), normalize(vec3(-0.5, 0.6, 0.62))), 0.0, 1.0);
        float body = step(0.0, inside) * (max(meridian, parallel) * 0.55 + knot * 1.5) * (0.25 + 0.75 * light) * z;
        vec3 colour = mix(tone, next, clamp(light * 1.2 - 0.2, 0.0, 1.0));
        float a = strength * (body * 3.0 + rim * (0.4 + 0.8 * light) * 2.0);
        return vec4(colour * a, a);
    }`
};

const glViews = new Map();
let glShared = null;
let glInk = null;
const glStill = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const glColour = (value) => {
    glInk = glInk || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!glInk || !value) return [0, 0, 0];
    glInk.canvas.width = 1;
    glInk.canvas.height = 1;
    glInk.fillStyle = value;
    glInk.fillRect(0, 0, 1, 1);
    const [r, g, b] = glInk.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255];
};
// The tone, strength and speed an effect is drawn with: its layer's own (`effectTone`, `effectIntensity`,
// `effectSpeed`), else its owner's background classes.
const glLook = (layer) => {
    const owner = layer.parentElement;
    const style = window.getComputedStyle(layer);
    const dressed = (name) => layer.classList.contains(name) || (!/bg-intensity-/.test(layer.className) && owner.classList.contains(name));
    const strength = dressed('bg-intensity-strong') ? 0.38 : dressed('bg-intensity-medium') ? 0.22 : 0.11;
    const paced = (name) => layer.classList.contains(name) || owner.classList.contains(name);
    return {
        tone: glColour(style.getPropertyValue('--bg-tone').trim() || style.getPropertyValue('--primary-color').trim()),
        next: glColour(style.getPropertyValue('--bg-wash-base-2').trim() || style.getPropertyValue('--secondary-color').trim()),
        strength: strength * (/\bbg-on-/.test(owner.className) ? 2.5 : 1),
        rate: layer.classList.contains('bg-effect-still') ? 0 : paced('bg-pace-slow') ? 0.5 : paced('bg-pace-fast') ? 2 : 1,
        scale: layer.classList.contains('bg-size-sm') ? 0.6 : layer.classList.contains('bg-size-lg') ? 1.7 : 1
    };
};
const glBuild = (shared) => {
    const { gl } = shared;
    shared.programs = {};
    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const shaderOf = (kind, source) => {
        const shader = gl.createShader(kind);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        return shader;
    };
    Object.entries(GL_SHADERS).forEach(([name, source]) => {
        const id = gl.createProgram();
        gl.attachShader(id, shaderOf(gl.VERTEX_SHADER, GL_VERTEX));
        gl.attachShader(id, shaderOf(gl.FRAGMENT_SHADER, GL_HEAD + source));
        gl.bindAttribLocation(id, 0, 'corner');
        gl.linkProgram(id);
        if (!gl.getProgramParameter(id, gl.LINK_STATUS)) {
            if (import.meta.env?.DEV) console.warn(`Effect ${name}:`, gl.getProgramInfoLog(id));
            return;
        }
        shared.programs[name] = { id, t: gl.getUniformLocation(id, 't'), size: gl.getUniformLocation(id, 'size'), tone: gl.getUniformLocation(id, 'tone'), next: gl.getUniformLocation(id, 'next'), strength: gl.getUniformLocation(id, 'strength'), scale: gl.getUniformLocation(id, 'scale') };
    });
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
};
const glDraw = (now) => {
    const shared = glShared;
    shared.frame = 0;
    if (document.hidden || glStill() || glViews.size === 0) return;
    shared.frame = requestAnimationFrame(glDraw);
    // A frame is drawn for every one the screen shows, up to 60 a second; time comes from the frame itself.
    if (now - shared.last < 15) return;
    shared.last = now;
    shared.count += 1;
    const { gl, canvas } = shared;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    glViews.forEach((view, target) => {
        const program = shared.programs[view.name];
        const width = Math.min(1280, Math.round(target.clientWidth * scale));
        const height = Math.min(1280, Math.round(target.clientHeight * scale));
        if (!view.seen || !program || width < 2 || height < 2) return;
        if (target.width !== width || target.height !== height) {
            target.width = width;
            target.height = height;
        }
        if (canvas.width < width || canvas.height < height) {
            canvas.width = Math.max(canvas.width, width);
            canvas.height = Math.max(canvas.height, height);
        }
        const layer = target.parentElement;
        const dress = `${layer.className} ${layer.parentElement.className}`;
        if (!view.look || view.dress !== dress) {
            view.dress = dress;
            view.look = glLook(layer);
        }
        const drawn = `${width}x${height}${view.dress}`;
        if (view.look.rate === 0 && view.drawn === drawn) return;
        view.drawn = view.look.rate === 0 ? drawn : null;
        gl.viewport(0, 0, width, height);
        gl.scissor(0, 0, width, height);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(program.id);
        gl.uniform1f(program.t, view.look.rate === 0 ? 40 : ((now / 1000) * view.look.rate) % 600);
        gl.uniform1f(program.scale, view.look.scale);
        gl.uniform2f(program.size, width, height);
        gl.uniform3fv(program.tone, view.look.tone);
        gl.uniform3fv(program.next, view.look.next);
        gl.uniform1f(program.strength, view.look.strength);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        view.pen.clearRect(0, 0, width, height);
        view.pen.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
    });
};
const glWake = () => {
    if (glShared?.gl && !glShared.frame) glShared.frame = requestAnimationFrame(glDraw);
};
const glStart = () => {
    if (glShared) return glShared;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
    glShared = { gl, canvas, programs: {}, frame: 0, last: 0, count: 0, watch: null };
    if (!gl) return glShared;
    glBuild(glShared);
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => glBuild(glShared));
    glShared.watch = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            const view = glViews.get(entry.target);
            if (view) view.seen = entry.isIntersecting;
        });
    });
    document.addEventListener('visibilitychange', glWake);
    document.addEventListener('themechange', () => glViews.forEach((view) => { view.look = null; }));
    window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
        glViews.forEach((view, target) => view.pen.clearRect(0, 0, target.width, target.height));
        glWake();
    });
    return glShared;
};
const glShow = (target, name) => {
    const shared = glStart();
    const pen = shared.gl && target.getContext('2d');
    if (!pen) return undefined;
    glViews.set(target, { name, pen, seen: false, look: null });
    shared.watch.observe(target);
    glWake();
    return () => {
        shared.watch.unobserve(target);
        glViews.delete(target);
    };
};

/** The effect layer: rendered by Page, Card and Container after their content. A WebGL effect is copied into its canvas. */
export const BackgroundEffect = ({ effect, tone = 'auto', intensity = null, speed = 'normal', size = null, fade = null, motion = null }) => {
    const ref = useRef(null);
    const drawn = BACKGROUND_GL.includes(effect);
    useEffect(() => (drawn && ref.current ? glShow(ref.current, effect) : undefined), [drawn, effect]);
    if (!BACKGROUND_EFFECTS.includes(effect)) return null;
    const dress = [
        'bg-effect',
        tone !== 'auto' && BACKGROUND_TONES.includes(tone) ? `bg-tone-${tone}` : '',
        BACKGROUND_INTENSITIES.includes(intensity) ? `bg-intensity-${intensity}` : '',
        speed === 'slow' || speed === 'fast' ? `bg-pace-${speed}` : '',
        BACKGROUND_SIZES.includes(size) ? `bg-size-${size}` : '',
        fade && fade !== 'none' && BACKGROUND_FADES.includes(fade) ? `bg-fade-${fade}` : '',
        motion === 'none' ? 'bg-effect-still' : ''
    ].filter(Boolean).join(' ');
    return (
        <span className={dress} aria-hidden="true">
            {drawn && <canvas ref={ref} className="bg-canvas" />}
            {effect === 'meteors' && <span className="bg-sky"><i /><i /><i /><i /><i /><i /><i /><i /></span>}
            {effect === 'trail' && <><i className="bg-dot" /><i className="bg-dot" /><i className="bg-dot" /></>}
            {ASCII_EFFECTS.includes(effect) && <AsciiEffect kind={effect} look={[intensity, speed, size, motion, tone].join('|')} />}
        </span>
    );
};

/**
 * Page - Enhanced base container component for all pages
 * Provides consistent layout structure and theme integration
 * Now includes Container-like layout capabilities and Genie integration
 *
 * Enhanced Features:
 * - Full layout support (flex, grid, multicolumn, etc.)
 * - Genie integration for page-level interactions
 * - Theme inheritance for nested components
 * - All Container layout props available at page level
 */
export const Page = forwardRef(({
    children,
    className = '',
    title = '',
    lead = '', // One line under the title saying what the page is for
    actions = null, // The page's own actions, shown at the right of the title
    brand = null, // Shown at the left of the title row in place of a title, for a page whose heading is in its content
    frame = false, // true keeps the content in the app's one column; a page with a title is always framed
    // Rails in the spaces beside the page's column, centred in them both ways. Where the screen is too
    // narrow for them, each becomes one floating button that opens it: the left one at the top left, the right one at
    // the bottom right. Each is { content, icon, label } or, for a rail of buttons, { actions, icon, label } with each
    // action { icon, label, onClick, selected, disabled, children }: a column of round buttons, or the floating button's own helper
    // buttons. The chosen section's `children` (its subsections, the same shape) make a second column beside it, which
    // shares the space; under the floating button they unfold beside their section, every section staying in place.
    left = null,
    right = null,
    // Layout props (same as Container)
    layout = 'block', // 'block', 'flex', 'flex-wrap', 'flex-column', 'grid', 'multicolumn', 'positioned'
    columns = 1, // 1-6 for grid layouts, or 'auto', 'auto-sm', 'auto-lg'
    gap = 'lg', // 'none', 'xs', 'sm', 'md', 'lg', 'xl'
    padding = 'lg', // 'none', 'xs', 'sm', 'md', 'lg', 'xl'
    align = 'start', // 'start', 'center', 'end', 'stretch', 'baseline'
    justify = 'start', // 'start', 'center', 'end', 'between', 'around', 'evenly', 'wrap'
    width = null, // Custom width
    height = null, // Custom height
    minWidth = null, // Minimum width
    minHeight = null, // Minimum height
    maxWidth = null, // Maximum width
    maxHeight = null, // Maximum height
    theme = null, // Optional theme override for this page and its children
    // Decorative background drawn from the theme colors
    background = null, // 'grid', 'graph', 'dots', 'lines', 'diagonal', 'crosshatch', 'checker', 'hex', 'plus', 'waves', 'zigzag', 'rings', 'rays', 'aurora', 'gradient', 'glow', 'isometric', 'cubes', 'tunnel', 'well', 'halo', 'blocks', 'mist', 'paper', 'dunes', 'sunrise', 'nebula', 'ribbons'
    backgroundTone = 'auto', // 'auto' contrasts with backgroundColor; or 'primary', 'secondary', 'tertiary', 'neutral', 'text', 'contrast'
    backgroundIntensity = 'subtle', // 'subtle', 'medium', 'strong'
    backgroundSize = 'md', // 'sm', 'md', 'lg' - scale of the repeating pattern
    backgroundMotion = null, // 'drift', 'pulse', or 'none' to stop an animated background
    backgroundFade = 'none', // 'none', 'radial', 'radial-inverse', 'top', 'bottom', 'left', 'right', 'center'
    backgroundSpeed = 'normal', // 'slow', 'normal', 'fast': how long one loop of a moving background takes
    effect = null, // A second layer over the background: 'meteors', 'trail', 'silk', 'ripples', 'sparks', 'flicker', 'warp', 'globe', 'llamas', 'flowers'
    effectTone = 'auto', // The effect's own tone ('auto' takes the background's)
    effectIntensity = null, // The effect's own strength: 'subtle', 'medium', 'strong' (null takes the background's)
    effectSpeed = 'normal', // 'slow', 'normal', 'fast'
    effectSize = null, // 'sm', 'md', 'lg': the size of what the effect draws
    effectFade = null, // 'none', 'radial', 'radial-inverse', 'top', 'bottom', 'left', 'right', 'center': where the effect thins out
    effectMotion = null, // 'none' draws one still frame
    backgroundColor = null, // Fill color: 'background' (the default), 'surface', 'primary', 'secondary', 'tertiary' (status colors are not fills)
    // Genie integration props
    genie = null, // Genie content to show OR object with {trigger, content, position}
    genieTrigger = 'click', // 'click', 'hover', 'contextmenu'
    onGenieShow = null, // Callback when genie shows
    onGenieHide = null, // Callback when genie hides
    ...props
}, ref) => {
    const {currentTheme: globalTheme} = useTheme();
    const effectiveTheme = useTheme();

    // Use theme prop if provided, otherwise use effective theme from context
    const pageTheme = theme || effectiveTheme.currentTheme;

    // Handle both old API (separate props) and new API (object with trigger, content, position)
    const genieConfig = useMemo(() => {
        if (!genie) return null;

        // New API: genie is an object with trigger, content, position
        if (typeof genie === 'object' && genie.content) {
            return {
                content: genie.content,
                trigger: genie.trigger || genieTrigger,
                position: genie.position || 'auto'
            };
        }

        // Old API: genie is just the content, other props are separate
        return {
            content: genie,
            trigger: genieTrigger,
            position: 'auto'
        };
    }, [genie, genieTrigger]);

    // Genie integration using simplified portal hook
    const pageRef = ref || useRef(null);
    const {triggerProps, GeniePortal} = useGeniePortal(
        genieConfig,
        pageRef,
        onGenieShow,
        onGenieHide
    );

    // With the rail-glide effect on, the left rail's first column glides to its new place when a second one appears.
    const railRef = useRef(null);
    const railAt = useRef(null);
    useLayoutEffect(() => {
        const column = railRef.current?.firstElementChild;
        if (!column) return;
        const at = { left: column.getBoundingClientRect().left, width: window.innerWidth };
        const was = railAt.current;
        railAt.current = at;
        if (effectiveTheme.fx?.railGlide && was && was.width === at.width && Math.abs(was.left - at.left) > 1) {
            column.animate([{ translate: `${was.left - at.left}px 0` }, { translate: '0 0' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
        }
    });

    // Layout class generation functions (same as Container)
    const getLayoutClass = () => {
        switch (layout) {
            case 'grid':
                return 'layout-grid';
            case 'flex':
                return 'layout-flex';
            case 'flex-wrap':
                return 'layout-flex-wrap';
            case 'flex-column':
                return 'layout-flex-column';
            case 'multicolumn':
                return 'layout-multicolumn';
            case 'positioned':
                return 'layout-positioned';
            default:
                return 'layout-block';
        }
    };

    const getColumnsClass = () => {
        if (layout === 'grid') {
            if (typeof columns === 'string') {
                return `grid-${columns}`;
            }
            if (typeof columns === 'number' && columns >= 1 && columns <= 6) {
                return `grid-${columns}`;
            }
        }
        if (layout === 'multicolumn') {
            if (typeof columns === 'string' && columns === 'auto') {
                return 'columns-auto';
            }
            if (typeof columns === 'number' && columns >= 2 && columns <= 4) {
                return `columns-${columns}`;
            }
        }
        return '';
    };

    const getGapClass = () => {
        return `gap-${gap}`;
    };

    const getPaddingClass = () => {
        return `p-${padding}`;
    };

    const getAlignClass = () => {
        return `align-${align}`;
    };

    const getJustifyClass = () => {
        return `justify-${justify}`;
    };

    // A theme that names a background gives it to every page in place of the page's own, and 'none' clears them all.
    // A background the person chose in Appearance comes before both; an effect they chose is laid over whichever it is.
    const look = effectiveTheme.effects?.pageBackgroundLook || {};
    const fill = look.fill || backgroundColor;
    const hasFill = fill && !STATUS_COLORS.includes(fill);
    const chosen = effectiveTheme.effects?.pageBackground;
    const themed = BACKGROUNDS.includes(chosen) ? chosen : effectiveTheme.themeBackground(pageTheme);
    // How the person set them (tone, strength, size, fade, animation, speed) goes with what they chose.
    // With none chosen, a theme that names an effect (its `--page-effect`) gives it to every page, then the page's own,
    // then the app's (`defaultEffect`, from ThemeContext).
    const chose = BACKGROUND_EFFECTS.includes(effectiveTheme.effects?.pageEffect);
    const themedEffect = effectiveTheme.themeEffect?.(pageTheme);
    const laid = chose ? effectiveTheme.effects.pageEffect : (BACKGROUND_EFFECTS.includes(themedEffect) ? themedEffect : effect || effectiveTheme.defaultEffect || null);
    const laidShape = chose ? (effectiveTheme.effects?.pageEffectLook || {}) : { tone: effectTone, intensity: effectIntensity, speed: effectSpeed, size: effectSize, fade: effectFade, motion: effectMotion };
    // While a model is working, a moving background or effect is drawn still.
    const laidLook = effectiveTheme.saving ? { ...laidShape, motion: 'none' } : laidShape;
    const backgroundClass = getBackgroundClass(themed
        ? { background: themed, backgroundColor: fill, backgroundTone: look.tone, backgroundIntensity: look.intensity, backgroundSize: look.size, backgroundMotion: effectiveTheme.saving ? 'none' : look.motion, backgroundFade: look.fade, backgroundSpeed: look.speed, effect: laid }
        : { background, backgroundTone: look.tone || backgroundTone, backgroundIntensity: look.intensity || backgroundIntensity, backgroundSize: look.size || backgroundSize, backgroundMotion: effectiveTheme.saving ? 'none' : look.motion || backgroundMotion, backgroundFade: look.fade || backgroundFade, backgroundSpeed: look.speed || backgroundSpeed, backgroundColor: fill, effect: laid });

    // Pass all props to DOM
    const domProps = props;

    // Merge user style
    const mergedStyle = {
        ...(hasFill && { backgroundColor: `var(--${fill}-color)` }),
        ...props.style
    };

    // A framed page keeps its title row and its content on the same two lines as every other page, and leaves
    // the corner of the title row free for the floating navigation button.
    const framed = frame || Boolean(title || brand);
    const layoutClasses = framed
        ? 'page-framed'
        : `${getLayoutClass()} ${getColumnsClass()} ${getGapClass()} ${getPaddingClass()} ${getAlignClass()} ${getJustifyClass()}`;

    const pageElement = (
        <div
            ref={pageRef}
            {...domProps}
            {...triggerProps}
            style={mergedStyle}
            className={`page themed-page ${layoutClasses} ${genieConfig ? 'genie-trigger' : ''} ${backgroundClass} theme-${pageTheme} ${className}`}
            data-theme={pageTheme}
            data-theme-source={theme ? 'local' : 'inherited'}
            data-genie-position={genieConfig?.position || 'auto'}
        >
            {framed ? (
                <div className="page-frame">
                    {(title || actions || brand) && (
                        <header className="page-header">
                            <div className="page-header-text">
                                {brand}
                                {title && <Typography as="h1" size="xl" weight="semibold" font="secondary">{title}</Typography>}
                                {lead && <Typography as="p" size="xs" color="muted" margin="none">{lead}</Typography>}
                            </div>
                            {actions && <div className="page-header-actions">{actions}</div>}
                        </header>
                    )}
                    <Container
                        className="page-body"
                        layout={layout === 'flex-wrap' ? 'flex' : layout === 'block' ? 'flex-column' : layout}
                        columns={columns}
                        gap={gap}
                        align={layout === 'block' ? 'stretch' : align}
                        justify={justify}
                        padding="none"
                        width="100%"
                        wrap={layout === 'flex' || layout === 'flex-wrap'}
                    >
                        {children}
                    </Container>
                </div>
            ) : children}

            {[['left', left, 'top-left'], ['right', right, 'bottom-right']].filter(([, rail]) => rail?.content || rail?.actions?.length).map(([side, rail, corner]) => (
                <React.Fragment key={side}>
                    <aside ref={side === 'left' ? railRef : undefined} className={`page-rail page-rail-${side}${rail.actions ? ' page-rail-buttons' : ''}`} aria-label={rail.label}>
                        {rail.actions ? [rail.actions, rail.actions.find((action) => action.selected && action.children?.length)?.children].filter(Boolean).map((column, depth) => (
                            <ButtonGroup key={depth} size="lg" vertical spaced selectable={false}>
                                {column.map((action) => (
                                    <Button key={action.label} size="lg" round selected={Boolean(action.selected)} aria-disabled={action.disabled ? true : undefined} title={action.label} aria-label={action.label} onClick={action.disabled ? undefined : action.onClick} {...(action.tip || {})}>
                                        <Icon name={action.icon} size="md" />
                                    </Button>
                                ))}
                            </ButtonGroup>
                        )) : rail.content}
                    </aside>
                    <div className={`page-rail-fab page-rail-fab-${side}`}>
                        <FloatingActionButton parentType="page" position={corner} size="lg" icon={rail.icon || 'FiMenu'} aria-label={rail.label} title={rail.label}
                            actions={rail.actions || null}
                            genie={rail.actions ? null : { trigger: 'click', position: side === 'left' ? 'bottom' : 'top', content: <Container layout="flex-column" gap="sm" padding="sm">{rail.content}</Container> }} />
                    </div>
                </React.Fragment>
            ))}

            <BackgroundEffect effect={laid} tone={laidLook.tone} intensity={laidLook.intensity} speed={laidLook.speed} size={laidLook.size} fade={laidLook.fade} motion={laidLook.motion} />

            {/* Genie Integration */}
            {GeniePortal}
        </div>
    );

    // If theme prop is provided, wrap with ThemeProvider for inheritance
    if (theme) {
        return (
            <ThemeProvider theme={theme}>
                {pageElement}
            </ThemeProvider>
        );
    }

    return pageElement;
});

export default Page;
