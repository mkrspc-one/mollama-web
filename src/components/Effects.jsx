import React, { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { EFFECTS, EFFECT_PRESETS, useTheme } from '@contexts/ThemeContext';
import Badge from './Badge';
import Button from './Button';
import ButtonGroup from './ButtonGroup';
import Card from './Card';
import Container from './Container';
import Icon from './Icon';
import Select from './Select';
import Switch from './Switch';
import Typography from './Typography';
import { BACKGROUNDS, BACKGROUND_EFFECTS, BACKGROUND_TONES } from './Page';

const PRESET_OPTIONS = [
    { value: 'none', label: 'None: no motion effects' },
    { value: 'subtle', label: 'Subtle: only what nobody notices (the usual)' },
    { value: 'lively', label: 'Lively: adds calm, noticeable motion' },
    { value: 'dramatic', label: 'Dramatic: adds effects you see and remember' },
    { value: 'everything', label: 'Everything: adds those we advise against' },
    { value: 'custom', label: 'My own choice' }
];
const KINDS = {
    subtle: { label: 'Subtle', color: 'success' },
    lively: { label: 'Lively', color: 'tertiary' },
    dramatic: { label: 'Dramatic', color: 'warning' },
    avoid: { label: 'Not recommended', color: 'error' }
};
const named = (name) => ({ value: name, label: name.charAt(0).toUpperCase() + name.slice(1) });
const BACKGROUND_OPTIONS = [{ value: '', label: 'The theme\'s own' }, ...BACKGROUNDS.map(named)];
const EFFECT_OPTIONS = [{ value: '', label: 'None' }, ...BACKGROUND_EFFECTS.map(named)];
const TONE_OPTIONS = BACKGROUND_TONES.map((tone) => ({ value: tone, label: tone === 'auto' ? 'Automatic' : tone === 'contrast' ? 'Contrast (for a coloured fill)' : tone.charAt(0).toUpperCase() + tone.slice(1) }));
const FILL_OPTIONS = [
    { value: '', label: 'The page\'s own' },
    { value: 'surface', label: 'Surface' },
    { value: 'primary', label: 'Primary' },
    { value: 'secondary', label: 'Secondary' },
    { value: 'tertiary', label: 'Tertiary' }
];
// A background is still unless asked to move: its own (aurora, gradient and glow move, patterns stay), drift, pulse or still.
const BACKGROUND_MOVES = [['', 'Its own'], ['drift', 'Drift'], ['pulse', 'Pulse'], ['none', 'Still']];
const FADE_OPTIONS = [
    { value: 'none', label: 'Everywhere' },
    { value: 'radial', label: 'Strongest in the middle' },
    { value: 'radial-inverse', label: 'Strongest at the edges' },
    { value: 'top', label: 'Strongest at the top' },
    { value: 'bottom', label: 'Strongest at the bottom' },
    { value: 'left', label: 'Strongest at the left' },
    { value: 'right', label: 'Strongest at the right' },
    { value: 'center', label: 'Clear in the middle' }
];
const STRENGTHS = [['subtle', 'Subtle'], ['medium', 'Medium'], ['strong', 'Strong']];
const SIZES = [['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']];
const SPEEDS = [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']];
const LOOK_OPEN = { tone: 'auto', intensity: 'subtle', size: 'md', fade: 'none', motion: null, speed: 'normal' };

// Whole looks to start from: a background, an effect, how each is set and how much motion the app has.
const LOOKS = [
    { id: 'plain', icon: 'FiMinus', label: 'Plain', note: 'The theme as it is, with quiet motion.', motion: 'subtle', background: '', effect: '' },
    { id: 'calm', icon: 'FiWind', label: 'Calm', note: 'Soft mist behind everything, slow silk folds.', motion: 'subtle', background: 'mist', backgroundLook: { intensity: 'medium' }, effect: 'silk', effectLook: { speed: 'slow', fade: 'radial' } },
    { id: 'studio', icon: 'FiLayers', label: 'Studio', note: 'Paper grain, drifting motes of light.', motion: 'lively', background: 'paper', effect: 'sparks', effectLook: { speed: 'slow', size: 'lg' } },
    { id: 'night', icon: 'FiMoon', label: 'Night', note: 'A nebula with a turning globe.', motion: 'lively', background: 'nebula', backgroundLook: { intensity: 'medium' }, effect: 'globe', effectLook: { fade: 'radial' } },
    { id: 'lively', icon: 'FiZap', label: 'Lively', note: 'A moving glow, meteors, and every calm motion on.', motion: 'dramatic', background: 'glow', effect: 'meteors', effectLook: { intensity: 'medium' } },
    { id: 'still', icon: 'FiPause', label: 'Stillness', note: 'No motion effects and nothing moving behind the page.', motion: 'none', background: '', effect: '' }
];
const motionFlags = (preset) => Object.fromEntries(EFFECTS.map((effect) => [effect.id, Boolean(EFFECT_PRESETS[preset]?.(effect))]));
const choose = (list) => list[Math.floor(Math.random() * list.length)];

/** The setting a layer (a page background or a page effect) takes, as buttons in a row. */
const Choice = ({ label, options, value, onChange, disabled = false }) => (
    <Container layout="flex-column" gap="xs" padding="none" minWidth="0">
        <Typography as="p" size="xxs" color="muted" margin="none">{label}</Typography>
        <ButtonGroup size="xs" selectable={false} wrap={false} justify="start">
            {options.map(([id, name]) => <Button key={id} disabled={disabled} selected={value === id} onClick={() => onChange(id)}>{name}</Button>)}
        </ButtonGroup>
    </Container>
);

/** One layer's settings: what it is, its tone, strength, size, where it fades, whether it moves and how fast. */
const LayerControls = ({ title, note, kinds, kind, onKind, look, onLook, icon, background = false }) => {
    const set = (key) => (value) => onLook({ ...look, [key]: value });
    const dressed = { ...LOOK_OPEN, ...look };
    const idle = !kind && !background;
    return (
        <Card layout="flex-column" gap="md" padding="md" width="100%" minWidth="0">
            <Container layout="flex" align="center" gap="xs" padding="none" wrap={false}>
                <Icon name={icon} size="sm" />
                <Typography as="h3" size="sm" weight="semibold" margin="none">{title}</Typography>
            </Container>
            <Typography as="p" size="xxs" color="muted" margin="none">{note}</Typography>
            <Container layout="grid" columns="auto-sm" gap="sm" padding="none" width="100%">
                <Select size="sm" label="Kind" options={kinds} value={kind || ''} onChange={(value) => onKind(value || '')} />
                <Select size="sm" label="Tone" options={TONE_OPTIONS} value={dressed.tone} disabled={idle} onChange={set('tone')} />
                <Select size="sm" label="Fade" options={FADE_OPTIONS} value={dressed.fade} disabled={idle} onChange={set('fade')} />
                {background && <Select size="sm" label="Fill" options={FILL_OPTIONS} value={dressed.fill || ''} onChange={(value) => set('fill')(value || null)} />}
            </Container>
            <Container layout="flex" gap="md" padding="none" width="100%">
                <Choice label="Strength" options={STRENGTHS} value={dressed.intensity} disabled={idle} onChange={set('intensity')} />
                <Choice label="Size" options={SIZES} value={dressed.size} disabled={idle} onChange={set('size')} />
                {background && <Choice label="Motion" options={BACKGROUND_MOVES} value={dressed.motion || ''} onChange={(value) => set('motion')(value || null)} />}
                <Choice label="Speed" options={SPEEDS} value={dressed.speed} disabled={idle || dressed.motion === 'none'} onChange={set('speed')} />
            </Container>
            {!background && <Switch size="sm" label="Animated" checked={dressed.motion !== 'none'} disabled={idle} onChange={() => set('motion')(dressed.motion === 'none' ? null : 'none')} />}
        </Card>
    );
};

/**
 * EffectSettings - the switches for every motion effect, one card for each place an effect shows. What is chosen is kept
 * by ThemeContext in this browser.
 */
export const EffectSettings = () => {
    const { effects, setEffect, setEffects } = useTheme();
    const preset = Object.keys(EFFECT_PRESETS).find((name) => EFFECTS.every((effect) => Boolean(effects[effect.id]) === Boolean(EFFECT_PRESETS[name](effect)))) || 'custom';
    const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    return (
        <Container layout="flex-column" gap="md" padding="none" width="100%">
            {still && <Typography as="p" size="xs" color="muted">Your system asks for reduced motion, so none of these run until that is turned off.</Typography>}
            <Select size="sm" label="Motion" width="320px" options={PRESET_OPTIONS} value={preset} onChange={(value) => value !== 'custom' && setEffects(value)} />
            <Container layout="flex-column" gap="xs" padding="none" width="100%">
                <Switch size="sm" label="Pause while a model is working" checked={effects.pauseWhenBusy !== false} onChange={() => setEffect('pauseWhenBusy', effects.pauseWhenBusy === false)} />
                <Typography as="p" size="xxs" color="muted">While a reply is being written, every effect here, the llamas and moving page backgrounds stop, so the graphics card is left to the model.</Typography>
            </Container>
            {[...new Set(EFFECTS.map((effect) => effect.where))].map((where) => (
                <Card key={where} layout="flex-column" gap="sm" padding="md" width="100%">
                    <Typography as="h3" size="sm" weight="semibold">{where}</Typography>
                    <Container layout="grid" columns="auto" gap="md" padding="none" width="100%">
                        {Object.keys(KINDS).flatMap((kind) => EFFECTS.filter((effect) => effect.where === where && effect.kind === kind)).map((effect) => (
                            <Container key={effect.id} layout="flex-column" gap="xs" padding="none" minWidth="0">
                                <Container layout="flex" align="center" gap="xs" padding="none" wrap={false}>
                                    <Switch size="sm" label={effect.label} checked={Boolean(effects[effect.id])} onChange={() => setEffect(effect.id, !effects[effect.id])} />
                                    <Badge size="xs" color={KINDS[effect.kind].color}>{KINDS[effect.kind].label}</Badge>
                                </Container>
                                <Typography as="p" size="xxs" color="muted">{effect.note}</Typography>
                            </Container>
                        ))}
                    </Container>
                </Card>
            ))}
        </Container>
    );
};

/**
 * AppearancePanel - one page for how the app looks and moves: looks to start from, the theme (given as
 * `themes`, or a plain choice of the app's own), the background and effect of every page with all their settings, and
 * every motion switch. What is chosen is kept by ThemeContext in this browser.
 */
export const AppearancePanel = ({ themes = null }) => {
    const { currentTheme, availableThemes, themes: allThemes, switchTheme, mode, setMode, effects, applyEffects } = useTheme();
    const [lastLook, setLastLook] = useState('');
    const bgLook = effects.pageBackgroundLook || {};
    const fxLook = effects.pageEffectLook || {};

    const wear = (look) => {
        setLastLook(look.id);
        applyEffects({
            ...motionFlags(look.motion),
            pageBackground: look.background || '',
            pageBackgroundLook: { ...look.backgroundLook },
            pageEffect: look.effect || '',
            pageEffectLook: { ...look.effectLook }
        });
    };
    const surprise = () => {
        setLastLook('surprise');
        const intensity = () => choose(['subtle', 'subtle', 'medium']);
        const tone = () => choose(['auto', 'auto', 'primary', 'secondary', 'tertiary']);
        applyEffects({
            pageBackground: choose(BACKGROUNDS),
            pageBackgroundLook: { tone: tone(), intensity: intensity() },
            pageEffect: choose(['', ...BACKGROUND_EFFECTS]),
            pageEffectLook: { tone: tone(), intensity: intensity(), speed: choose(['slow', 'normal']) }
        });
    };

    return (
        <Container layout="flex-column" gap="lg" padding="none" width="100%">
            <Card layout="flex-column" gap="sm" padding="md" width="100%">
                <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                    <Typography as="h3" size="sm" weight="semibold" margin="none">Looks to start from</Typography>
                    <Button size="xs" variant="ghost" onClick={surprise}><Icon name="FiShuffle" size="xs" />Surprise me</Button>
                </Container>
                <Container layout="grid" columns="auto-sm" gap="sm" padding="none" width="100%">
                    {LOOKS.map((look) => (
                        <Card key={look.id} layout="flex-column" gap="xs" padding="sm" onClick={() => wear(look)} borderColor={lastLook === look.id ? 'primary' : null}>
                            <Container layout="flex" align="center" gap="xs" padding="none" wrap={false}>
                                <Icon name={look.icon} size="sm" variant={lastLook === look.id ? 'primary' : 'muted'} />
                                <Typography as="h4" size="xs" weight="semibold" margin="none">{look.label}</Typography>
                            </Container>
                            <Typography as="p" size="xxs" color="muted" margin="none">{look.note}</Typography>
                        </Card>
                    ))}
                </Container>
            </Card>

            <Card layout="flex-column" gap="sm" padding="md" width="100%">
                <Typography as="h3" size="sm" weight="semibold" margin="none">Theme</Typography>
                {themes || (
                    <Container layout="flex-column" gap="sm" padding="none" width="100%">
                        <ButtonGroup size="sm" spaced justify="start" selectable={false}>
                            {availableThemes.map((name) => (
                                <Button key={name} theme={name} selected={currentTheme === name} onClick={() => switchTheme(name)}>{allThemes[name]?.name || name.charAt(0).toUpperCase() + name.slice(1)}</Button>
                            ))}
                        </ButtonGroup>
                        <Switch size="sm" label={`Dark ${allThemes[currentTheme]?.name || 'theme'}`} checked={mode === 'dark'} onChange={() => setMode(mode === 'dark' ? 'light' : 'dark')} />
                    </Container>
                )}
            </Card>

            <Container layout="grid" columns="auto-lg" gap="md" padding="none" width="100%">
                <LayerControls
                    icon="FiImage"
                    title="Page background"
                    note="Drawn behind every page from the theme's colours. Left on the theme's own, it keeps the theme's."
                    kinds={BACKGROUND_OPTIONS}
                    kind={effects.pageBackground}
                    onKind={(value) => applyEffects({ pageBackground: value })}
                    look={bgLook}
                    onLook={(look) => applyEffects({ pageBackgroundLook: look })}
                    background
                />
                <LayerControls
                    icon="FiSun"
                    title="Page effect"
                    note="A second layer over the background and under the content. Any effect goes with any background."
                    kinds={EFFECT_OPTIONS}
                    kind={effects.pageEffect}
                    onKind={(value) => applyEffects({ pageEffect: value })}
                    look={fxLook}
                    onLook={(look) => applyEffects({ pageEffectLook: look })}
                />
            </Container>

            <EffectSettings />
        </Container>
    );
};

/** With the page cross-fade on, a change of page is shown as a view transition. For an app's navigation. */
export const crossFade = (change) => {
    if (!document.startViewTransition || !document.body.classList.contains('fx-page-cross')) return change();
    return document.startViewTransition(() => flushSync(change));
};

/**
 * EffectsLayer - the effects that need to know where the pointer is: the card spotlight and tilt, magnetic
 * buttons and the click ripple. It draws nothing itself; it only writes variables on the element under the
 * pointer, which styles/Effects.css reads. Mounted once, by NotificationDisplay.
 */
export const EffectsLayer = () => {
    const { fx } = useTheme();

    useEffect(() => {
        if (!fx.cardSpotlight && !fx.cardTilt) return undefined;
        const moved = (event) => {
            const card = event.target.closest?.('.card');
            if (!card) return;
            const box = card.getBoundingClientRect();
            card.style.setProperty('--fx-x', `${event.clientX - box.left}px`);
            card.style.setProperty('--fx-y', `${event.clientY - box.top}px`);
            card.style.setProperty('--fx-tilt-x', `${(0.5 - (event.clientY - box.top) / box.height) * 7}deg`);
            card.style.setProperty('--fx-tilt-y', `${((event.clientX - box.left) / box.width - 0.5) * 7}deg`);
        };
        document.addEventListener('pointermove', moved, { passive: true });
        return () => document.removeEventListener('pointermove', moved);
    }, [fx.cardSpotlight, fx.cardTilt]);

    useEffect(() => {
        if (!fx.magnetic) return undefined;
        let held = null;
        const rest = () => {
            held?.style.removeProperty('--fx-mx');
            held?.style.removeProperty('--fx-my');
            held = null;
        };
        const moved = (event) => {
            const button = event.target.closest?.('.button.themed-button:not(.floating-action-button, :disabled)');
            if (button !== held) rest();
            if (!button || event.pointerType === 'touch') return;
            held = button;
            const box = button.getBoundingClientRect();
            const pull = (offset) => `${Math.max(-6, Math.min(6, offset * 0.25))}px`;
            button.style.setProperty('--fx-mx', pull(event.clientX - box.left - box.width / 2));
            button.style.setProperty('--fx-my', pull(event.clientY - box.top - box.height / 2));
        };
        document.addEventListener('pointermove', moved, { passive: true });
        document.documentElement.addEventListener('pointerleave', rest);
        return () => {
            rest();
            document.removeEventListener('pointermove', moved);
            document.documentElement.removeEventListener('pointerleave', rest);
        };
    }, [fx.magnetic]);

    useEffect(() => {
        if (!fx.clickRipple) return undefined;
        const pressed = (event) => {
            const button = event.target.closest?.('.button.themed-button:not(:disabled)');
            if (!button) return;
            const box = button.getBoundingClientRect();
            button.style.setProperty('--fx-px', `${event.clientX - box.left}px`);
            button.style.setProperty('--fx-py', `${event.clientY - box.top}px`);
            button.removeAttribute('data-ripple');
            void button.offsetWidth;
            button.setAttribute('data-ripple', '');
        };
        document.addEventListener('pointerdown', pressed, { passive: true });
        return () => document.removeEventListener('pointerdown', pressed);
    }, [fx.clickRipple]);

    return null;
};

export default EffectSettings;
