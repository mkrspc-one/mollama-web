import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Container from './Container';
import './styles/Scroll.css';

// Scroll-driven motion for long pages (landing pages, tours): a pinned scene plays as it is scrolled through, a row
// travels sideways, layers drift. Text motion is Typography's `animation`, and reveal on scroll is `reveal` on
// Container and Card. Every part writes its progress to CSS variables on its own
// element (no render per frame), and with reduced motion each shows its finished state and nothing moves.
const stillWanted = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const clamp = (value) => Math.min(1, Math.max(0, value));

const watchers = new Set();
let ticking = false;
const runAll = () => {
    ticking = false;
    watchers.forEach((watch) => watch());
};
const queue = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(runAll);
};
const watchScroll = (watch) => {
    if (!watchers.size) {
        window.addEventListener('scroll', queue, { passive: true, capture: true });
        window.addEventListener('resize', queue, { passive: true });
    }
    watchers.add(watch);
    queue();
    return () => {
        watchers.delete(watch);
        if (!watchers.size) {
            window.removeEventListener('scroll', queue, { capture: true });
            window.removeEventListener('resize', queue);
        }
    };
};

// How far an element has travelled through the window: 0 as its top meets the bottom of the window, 1 as its bottom
// leaves the top (`through`), or, for a pinned scene, 0 at its top reaching the top and 1 at its bottom reaching the
// bottom; `leave` runs from 0 to 1 as it goes out at the top.
const progressOf = (element, mode) => {
    const box = element.getBoundingClientRect();
    const height = window.innerHeight || 1;
    if (mode === 'leave') return clamp(-box.top / Math.max(1, box.height * 0.8));
    if (mode === 'pinned') return clamp(-box.top / Math.max(1, box.height - height));
    if (mode === 'enter') return clamp((height - box.top) / Math.max(1, Math.min(box.height, height)));
    return clamp((height - box.top) / (box.height + height));
};

// The part of the page that scrolls an element: the nearest scrolling ancestor, else the window.
const scrollerOf = (element) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight) return parent;
    }
    return window;
};

// `always` keeps following the scroll under reduced motion, for a part whose steps change by scrolling.
export const useScrollProgress = (ref, { mode = 'through', variable = '--scroll', onProgress, always = false } = {}) => {
    const latest = useRef(onProgress);
    latest.current = onProgress;
    useEffect(() => {
        const element = ref.current;
        if (!element) return undefined;
        if (stillWanted() && !always) {
            element.style.setProperty(variable, '1');
            latest.current?.(1);
            return undefined;
        }
        let last = -1;
        return watchScroll(() => {
            const value = progressOf(element, mode);
            if (Math.abs(value - last) < 0.0005) return;
            last = value;
            element.style.setProperty(variable, value.toFixed(4));
            latest.current?.(value);
        });
    }, [ref, mode, variable, always]);
};

const SceneContext = createContext({ progress: 0, step: 0, steps: 1 });
export const useScene = () => useContext(SceneContext);

// A tall stretch of page whose content stays pinned on screen while it is scrolled through. `length` is how many
// screens the scene lasts; `steps` splits it into that many parts, and only a change of step renders again.
// `lead` starts it that part of a screen early, over the end of what comes before, so its content is already rising
// into place while that leaves (not on a narrow screen). Inside it `--scene` runs from 0 to 1; children may be a function of { step, steps, go }, where go(n) scrolls to step n.
// `bleed` lets the stage run past the page's column to the right edge of the window, its left edge staying where the column's is.
export const ScrollScene = ({ children, length = 3, steps = 1, lead = 0, bleed = false, className = '', label, id, onStep }) => {
    const outer = useRef(null);
    const inner = useRef(null);
    const [step, setStep] = useState(0);
    const stepRef = useRef(0);
    useScrollProgress(outer, {
        mode: 'pinned',
        variable: '--scene',
        always: true,
        onProgress: (value) => {
            inner.current?.style.setProperty('--scene', value.toFixed(4));
            const next = Math.min(steps - 1, Math.floor(value * steps));
            if (next !== stepRef.current) {
                stepRef.current = next;
                setStep(next);
                onStep?.(next);
            }
        }
    });
    useLayoutEffect(() => {
        outer.current?.style.setProperty('--scene-length', String(length));
        outer.current?.style.setProperty('--scene-lead', String(lead));
        inner.current?.style.setProperty('--steps', String(steps));
    }, [length, steps, lead]);
    // Content taller than the screen it is pinned to is made smaller until it fits, so nothing is cut off.
    useLayoutEffect(() => {
        const stage = inner.current;
        const content = stage?.firstElementChild;
        if (!content) return undefined;
        const fit = () => {
            const space = parseFloat(getComputedStyle(stage).paddingTop) + parseFloat(getComputedStyle(stage).paddingBottom);
            stage.style.setProperty('--fit', Math.min(1, (stage.clientHeight - space) / Math.max(1, content.offsetHeight)).toFixed(3));
        };
        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(stage);
        observer.observe(content);
        return () => observer.disconnect();
    }, []);
    const go = (to) => {
        const element = outer.current;
        if (!element) return;
        const box = element.getBoundingClientRect();
        const travel = box.height - (window.innerHeight || 0);
        scrollerOf(element).scrollBy({ top: box.top + travel * ((Math.min(steps - 1, Math.max(0, to)) + 0.5) / steps), behavior: stillWanted() ? 'auto' : 'smooth' });
    };
    const value = { step, steps, go };
    return (
        <section ref={outer} id={id} className={`scroll-scene ${bleed ? 'scroll-scene-bleed' : ''} ${className}`} aria-label={label}>
            <div ref={inner} className="scroll-scene-stage" data-step={step}>
                <SceneContext.Provider value={value}>
                    {typeof children === 'function' ? children(value) : children}
                </SceneContext.Provider>
            </div>
        </section>
    );
};

// The place a scene's steps share: each step lies on the others, so the tallest sets the height.
export const SceneSteps = ({ children, className = '' }) => <div className={`scroll-scene-steps ${className}`}>{children}</div>;

// One part of a scene shown while its step is on. It moves and fades with the scroll itself, not at a threshold:
// it rises into place as its step begins and carries on up and out as the next one comes.
export const SceneStep = ({ at, children, className = '' }) => {
    const { step, steps } = useScene();
    const list = Array.isArray(at) ? at : [at];
    const first = Math.min(...list);
    const last = Math.max(...list);
    const on = list.includes(step);
    return (
        <div
            ref={(node) => {
                node?.style.setProperty('--i', String(first));
                node?.style.setProperty('--span', String(last - first + 1));
            }}
            className={`scroll-scene-step ${on ? 'scroll-scene-on' : ''} ${first === 0 ? 'scroll-scene-first' : ''} ${last === steps - 1 ? 'scroll-scene-last' : ''} ${className}`}
            aria-hidden={!on}
        >
            {children}
        </div>
    );
};

// A picture or panel that grows from a smaller, rounder frame to fill its place as it scrolls in (or the reverse with `out`).
export const ScrollZoom = ({ children, from = 0.82, out = false, className = '' }) => {
    const ref = useRef(null);
    useScrollProgress(ref, { mode: 'enter' });
    useLayoutEffect(() => {
        ref.current?.style.setProperty('--zoom-from', String(from));
    }, [from]);
    return <div ref={ref} className={`scroll-zoom ${out ? 'scroll-zoom-out' : ''} ${className}`}>{children}</div>;
};

// A layer that moves slower or faster than the page (speed -1 to 1; 0 moves with the page).
export const Parallax = ({ children, speed = 0.3, className = '' }) => {
    const ref = useRef(null);
    useScrollProgress(ref, { mode: 'through' });
    useLayoutEffect(() => {
        ref.current?.style.setProperty('--speed', String(speed));
    }, [speed]);
    return <div ref={ref} className={`scroll-parallax ${className}`}>{children}</div>;
};

// A row of panels that travels sideways while the page is scrolled down, pinned meanwhile. The scene lasts as long as
// the row has to travel (`pace` screens of scrolling for each screen of travel); with reduced motion it is an ordinary
// row scrolled sideways. `lead` starts it that part of a screen early, as a scene's does. On a screen narrower than
// 641px it is not pinned: the panels are one column that scrolls with the page, each coming in as it is reached.
// `head` stays above the row for as long as it is pinned; inside it `--head` runs from 0 to 1 as the section comes in,
// which lights a Typography's scroll-words there.
export const ScrollTrack = ({ children, head = null, className = '', label, id, pace = 1, lead = 0 }) => {
    const outer = useRef(null);
    const track = useRef(null);
    const [stacked, setStacked] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 640px)').matches));
    useEffect(() => {
        const query = window.matchMedia?.('(max-width: 640px)');
        if (!query) return undefined;
        const change = () => setStacked(query.matches);
        query.addEventListener('change', change);
        return () => query.removeEventListener('change', change);
    }, []);
    const travelOf = () => (track.current ? Math.max(0, track.current.scrollWidth - track.current.parentElement.clientWidth) : 0);
    useScrollProgress(outer, {
        mode: 'pinned',
        variable: '--scene',
        onProgress: (value) => track.current?.style.setProperty('--travel', `${(-travelOf() * value).toFixed(1)}px`)
    });
    useScrollProgress(outer, { mode: 'enter', variable: '--head' });
    useLayoutEffect(() => {
        const element = track.current;
        if (!element) return undefined;
        const measure = () => outer.current?.style.setProperty('--scene-length', (1 + (travelOf() / (window.innerHeight || 1)) * pace).toFixed(3));
        outer.current?.style.setProperty('--scene-lead', String(lead));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        observer.observe(element.parentElement);
        return () => observer.disconnect();
    }, [pace, lead]);
    return (
        <section ref={outer} id={id} className={`scroll-scene scroll-track-scene ${stacked ? 'scroll-track-stacked' : ''} ${className}`} aria-label={label}>
            <div className={`scroll-scene-stage scroll-track-stage ${head ? 'scroll-track-headed' : ''}`}>
                {head && <div className="scroll-track-head">{head}</div>}
                <div ref={track} className="scroll-track">
                    {stacked ? React.Children.map(children, (child) => child && <Container reveal="up" padding="none" gap="none">{child}</Container>) : children}
                </div>
            </div>
        </section>
    );
};

// A part that stays on screen while the rest of its row is scrolled past (not on a narrow screen); `width` is its own.
export const ScrollKeep = ({ children, width = null, className = '' }) => {
    const ref = useRef(null);
    useLayoutEffect(() => {
        if (width) ref.current?.style.setProperty('--keep-width', width);
        else ref.current?.style.removeProperty('--keep-width');
    }, [width]);
    return <div ref={ref} className={`scroll-keep ${className}`}>{children}</div>;
};

// A part that sinks back, shrinking and fading, as it is scrolled out at the top, so the next part arrives over it.
export const ScrollAway = ({ children, className = '' }) => {
    const ref = useRef(null);
    useScrollProgress(ref, { mode: 'leave' });
    return <div ref={ref} className={`scroll-away ${className}`}>{children}</div>;
};

// A line down the side of a long page with a stop for each part ({ id, label }, the ids of elements on the page).
// It fills as the page is read, shows which part is on screen and what is still to come, and a stop scrolls to its
// part. On a narrow screen it is a thin bar across the top.
export const ScrollRail = ({ items, label = 'On this page', className = '' }) => {
    const ref = useRef(null);
    const [now, setNow] = useState(0);
    const nowRef = useRef(0);
    useEffect(() => {
        const element = ref.current;
        if (!element || !items?.length) return undefined;
        return watchScroll(() => {
            const middle = (window.innerHeight || 1) * 0.5;
            const tops = items.map((item) => document.getElementById(item.id)?.getBoundingClientRect().top ?? Infinity);
            let index = 0;
            tops.forEach((top, at) => { if (top <= middle) index = at; });
            const next = tops[index + 1];
            const part = Number.isFinite(next) && next > tops[index] ? clamp((middle - tops[index]) / (next - tops[index])) : 0;
            element.style.setProperty('--rail', ((index + part) / Math.max(1, items.length - 1)).toFixed(4));
            if (index !== nowRef.current) {
                nowRef.current = index;
                setNow(index);
            }
        });
    }, [items]);
    const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: stillWanted() ? 'auto' : 'smooth', block: 'start' });
    return (
        <nav ref={ref} className={`scroll-rail ${className}`} aria-label={label}>
            <span className="scroll-rail-line" aria-hidden="true"><span className="scroll-rail-fill" /></span>
            {(items || []).map((item, index) => (
                <button key={item.id} type="button" className={`scroll-rail-stop ${index <= now ? 'scroll-rail-passed' : ''} ${index === now ? 'scroll-rail-now' : ''}`} aria-current={index === now ? 'step' : undefined} onClick={() => go(item.id)}>
                    <span className="scroll-rail-dot" aria-hidden="true" />
                    <span className="scroll-rail-label">{item.label}</span>
                </button>
            ))}
        </nav>
    );
};

export default ScrollScene;
