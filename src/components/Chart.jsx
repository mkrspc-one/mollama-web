import React, { useEffect, useMemo, useRef, useState } from 'react';
import './styles/Chart.css';

// One chart for every kind of data: rows of plain objects, `x` the column along the bottom (or the names of bars),
// `y` the column or columns plotted. `kind` picks the form by the data's job: line, area or multiples for change over
// time; column, bar or diverging to compare amounts; stacked, segmented, donut, waffle or treemap for parts of a whole;
// scatter or bubble for two or three measures; histogram or box for how values spread; heatmap or calendar for a grid
// of values or days; timeline for spans of time; dumbbell or slope for before and after; radar for a profile; meter
// for one share of a limit; sparkline for a trend inside text. One series takes the theme's
// primary colour; several take fixed slots (--chart-1 to 8, checked for colour blindness in light and dark), a
// ninth and later folding into "Other". Text keeps the theme's text colours; hover or arrow keys show every value;
// a Table button shows them all as a table.
export const CHART_KINDS = ['line', 'area', 'column', 'bar', 'stacked', 'diverging', 'multiples', 'segmented', 'donut', 'waffle', 'treemap', 'scatter', 'bubble', 'histogram', 'box', 'heatmap', 'calendar', 'timeline', 'dumbbell', 'slope', 'radar', 'meter', 'sparkline'];
const MAX_SERIES = 8;
const SCATTER_SERIES = 3;

const asNumber = (value) => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const parsed = Number(String(value ?? '').replace(/[^0-9.eE+-]/g, ''));
    return String(value ?? '').trim() === '' || !Number.isFinite(parsed) ? null : parsed;
};
const compact = (value) => {
    const size = Math.abs(value);
    if (size >= 1e9) return `${+(value / 1e9).toFixed(1)}B`;
    if (size >= 1e6) return `${+(value / 1e6).toFixed(1)}M`;
    if (size >= 1e4) return `${+(value / 1e3).toFixed(1)}K`;
    return Number.isInteger(value) ? value.toLocaleString() : (+value.toFixed(2)).toLocaleString();
};
export const formatValue = (value, unit = '') => {
    if (value === null || value === undefined) return '–';
    const text = Math.abs(value) >= 1e4 ? compact(value) : (Number.isInteger(value) ? value : +value.toFixed(2)).toLocaleString();
    if (!unit) return text;
    return /^[$£€¥]$/.test(unit) ? `${value < 0 ? '-' : ''}${unit}${text.replace('-', '')}` : unit === '%' ? `${text}%` : `${text} ${unit}`;
};
const niceStep = (span, count) => {
    const raw = span / Math.max(1, count);
    const power = 10 ** Math.floor(Math.log10(raw || 1));
    const scaled = raw / power;
    return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 2.5 ? 2.5 : scaled <= 5 ? 5 : 10) * power;
};
const ticksFor = (low, high, count = 4, whole = false) => {
    if (low === high) high = low + 1;
    const step = whole ? Math.max(1, niceStep(high - low, count)) : niceStep(high - low, count);
    const start = Math.floor(low / step) * step;
    const end = Math.ceil(high / step) * step;
    const ticks = [];
    for (let value = start; value <= end + step / 2; value += step) ticks.push(+value.toFixed(10));
    return ticks;
};

// Wide rows ({ month, cpu, memory }) stay as they are; long rows ({ month, part, value }) are turned wide by `series`.
const shapeData = (data, x, y, series) => {
    const rows = Array.isArray(data) ? data.filter((row) => row && typeof row === 'object') : [];
    if (series) {
        const valueKey = (Array.isArray(y) ? y[0] : y) || 'value';
        const names = [];
        const byX = new Map();
        rows.forEach((row) => {
            const name = String(row[series] ?? '');
            if (!names.includes(name)) names.push(name);
            const key = String(row[x] ?? '');
            if (!byX.has(key)) byX.set(key, { [x]: row[x] });
            byX.get(key)[name] = row[valueKey];
        });
        return { rows: [...byX.values()], keys: names };
    }
    const keys = (Array.isArray(y) ? y : y ? [y] : Object.keys(rows[0] || {}).filter((key) => key !== x && rows.some((row) => asNumber(row[key]) !== null)));
    return { rows, keys };
};
const foldSeries = (rows, keys, limit) => {
    if (keys.length <= limit) return { rows, keys };
    const kept = keys.slice(0, limit - 1);
    const rest = keys.slice(limit - 1);
    return {
        keys: [...kept, 'Other'],
        rows: rows.map((row) => ({ ...row, Other: rest.reduce((sum, key) => sum + (asNumber(row[key]) || 0), 0) }))
    };
};
const colourOf = (index, count) => (count === 1 ? 'var(--chart-single)' : `var(--chart-${index + 1})`);

const useWidth = (ref, fallback) => {
    const [width, setWidth] = useState(fallback);
    useEffect(() => {
        const element = ref.current;
        if (!element || typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(([entry]) => setWidth(Math.max(120, Math.round(entry.contentRect.width))));
        observer.observe(element);
        return () => observer.disconnect();
    }, [ref]);
    return width;
};

const Legend = ({ keys, kind, hidden, onToggle }) => (
    <div className="chart-legend" role="list">
        {keys.map((key, index) => (
            <button key={key} type="button" role="listitem" className={`chart-legend-item ${hidden.includes(key) ? 'chart-legend-off' : ''}`} onClick={() => onToggle(key)} aria-pressed={!hidden.includes(key)} title={hidden.includes(key) ? `Show ${key}` : `Hide ${key}`}>
                <span className={`chart-key chart-key-${kind === 'line' || kind === 'scatter' ? 'line' : 'box'}`} style={{ '--key': colourOf(index, keys.length) }} />
                {key}
            </button>
        ))}
    </div>
);

const Tooltip = ({ at, title, rows, unit }) => (at ? (
    <div className="chart-tooltip" style={{ left: at.x, top: at.y }} role="status">
        {title !== undefined && <div className="chart-tooltip-title">{String(title)}</div>}
        {rows.map((row) => (
            <div key={row.name} className="chart-tooltip-row">
                <span className="chart-key chart-key-line" style={{ '--key': row.colour }} />
                <strong>{formatValue(row.value, unit)}</strong>
                <span>{row.name}</span>
            </div>
        ))}
    </div>
) : null);

const cellText = (value, unit) => (typeof value === 'number' || /^\s*-?[\d,]*\.?\d+\s*$/.test(String(value ?? '')) ? formatValue(asNumber(value), unit) : String(value ?? ''));
const TableView = ({ rows, keys, x, unit }) => (
    <div className="chart-table-wrap">
        <table className="chart-table">
            <thead><tr>{x && <th scope="col">{x}</th>}{keys.map((key) => <th key={key} scope="col">{key}</th>)}</tr></thead>
            <tbody>
                {rows.map((row, index) => (
                    <tr key={index}>{x && <th scope="row">{String(row[x] ?? '')}</th>}{keys.map((key) => <td key={key}>{cellText(row[key], unit)}</td>)}</tr>
                ))}
            </tbody>
        </table>
    </div>
);

// The plotted forms that share axes: line, area, column, stacked, bar, diverging, scatter and bubble. `domain` fixes the
// value scale (small multiples share one); `touching` packs columns edge to edge (a histogram's ranges); `size` is the
// column a bubble's area follows.
const Plot = ({ kind, rows, keys, x, unit, width, height, emphasis, label, domain, touching, size }) => {
    const [active, setActive] = useState(null);
    const [hover, setHover] = useState(null);
    const diverging = kind === 'diverging';
    const horizontal = kind === 'bar' || diverging;
    const scatter = kind === 'scatter' || kind === 'bubble';
    const sizes = kind === 'bubble' && size ? rows.map((row) => Math.max(0, asNumber(row[size]) || 0)) : null;
    const biggest = sizes ? Math.max(...sizes, 1) : 1;
    const nameKey = scatter ? Object.keys(rows[0] || {}).find((key) => key !== x && !keys.includes(key) && key !== size && rows.some((row) => asNumber(row[key]) === null && row[key] !== undefined && row[key] !== '')) : null;
    const radiusOf = (index) => (sizes ? 4 + Math.sqrt(sizes[index] / biggest) * 20 : 4.5);
    const stacked = kind === 'stacked';
    const values = rows.map((row) => keys.map((key) => asNumber(row[key])));
    const totals = values.map((list) => list.reduce((sum, value) => sum + Math.max(0, value || 0), 0));
    const flat = values.flat().filter((value) => value !== null);
    const xs = scatter ? rows.map((row) => asNumber(row[x])) : [];
    const high = stacked ? Math.max(0, ...totals) : Math.max(0, ...flat);
    const low = stacked ? 0 : Math.min(0, ...flat);
    const whole = flat.every((value) => Number.isInteger(value));
    const ticks = domain ? ticksFor(domain[0], domain[1], 3, whole) : ticksFor(kind === 'line' || scatter ? Math.min(...flat) : low, high, 4, whole);
    const [yMin, yMax] = [ticks[0], ticks[ticks.length - 1]];
    const names = rows.map((row) => String(row[x] ?? ''));
    const tickText = ticks.map((tick) => formatValue(tick, unit));
    const nameWidth = horizontal ? Math.min(width * 0.38, 8 + 6.4 * Math.max(...names.map((name) => name.length), 2)) : 0;
    const pad = { top: 10, right: horizontal ? 56 : 14, bottom: horizontal ? 20 : 24, left: horizontal ? nameWidth : 10 + 6.4 * Math.max(...tickText.map((text) => text.length)) };
    const innerW = Math.max(40, width - pad.left - pad.right);
    const innerH = Math.max(40, (horizontal ? Math.max(height, rows.length * 30 + 30) : height) - pad.top - pad.bottom);
    const fullH = innerH + pad.top + pad.bottom;
    const scaleV = (value) => (horizontal ? pad.left + ((value - yMin) / (yMax - yMin)) * innerW : pad.top + innerH - ((value - yMin) / (yMax - yMin)) * innerH);
    const xTicks = scatter ? ticksFor(Math.min(...xs.filter((v) => v !== null)), Math.max(...xs.filter((v) => v !== null))) : null;
    const scaleX = (value) => pad.left + ((value - xTicks[0]) / (xTicks[xTicks.length - 1] - xTicks[0])) * innerW;
    const band = (horizontal ? innerH : innerW) / Math.max(1, rows.length);
    const pointAt = (index) => (kind === 'line' || kind === 'area' ? pad.left + (rows.length === 1 ? innerW / 2 : (index / (rows.length - 1)) * innerW) : pad.left + band * (index + 0.5));
    const grouped = kind === 'column' || kind === 'bar';
    const groupCount = grouped ? keys.length : 1;
    const thick = touching ? Math.max(2, band - 2) : Math.min(24, Math.max(3, (band * 0.7) / groupCount - (groupCount > 1 ? 2 : 0)));
    const shown = active ?? hover;
    const colour = (index, value = 0) => (diverging ? (value < 0 ? 'var(--chart-2)' : 'var(--chart-1)') : emphasis && keys.length > 1 ? (keys[index] === emphasis ? 'var(--chart-single)' : 'var(--chart-quiet)') : colourOf(index, keys.length));
    const labelEvery = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor(innerW / 64))));
    const zero = scaleV(Math.max(yMin, 0));

    const nearest = (event) => {
        const box = event.currentTarget.getBoundingClientRect();
        const along = horizontal ? event.clientY - box.top - pad.top : event.clientX - box.left;
        if (horizontal) return Math.min(rows.length - 1, Math.max(0, Math.floor(along / band)));
        if (scatter) {
            const y = event.clientY - box.top;
            let best = null;
            rows.forEach((row, index) => keys.forEach((key) => {
                const vx = xs[index];
                const vy = asNumber(row[key]);
                if (vx === null || vy === null) return;
                const distance = Math.hypot(scaleX(vx) - along, scaleV(vy) - y);
                if (distance < 28 && (!best || distance < best.distance)) best = { index, distance };
            }));
            return best?.index ?? null;
        }
        let best = 0;
        rows.forEach((_, index) => { if (Math.abs(pointAt(index) - along) < Math.abs(pointAt(best) - along)) best = index; });
        return best;
    };
    const keyMove = (event) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (event.key === 'Escape') return setActive(null);
        if (!step) return undefined;
        event.preventDefault();
        return setActive((now) => (now === null ? 0 : Math.min(rows.length - 1, Math.max(0, now + step))));
    };
    const tip = shown === null || shown === undefined ? null : (() => {
        const row = rows[shown];
        const where = scatter ? scaleX(xs[shown]) : horizontal ? pad.left + innerW / 2 : pointAt(shown);
        const top = horizontal ? pad.top + band * shown : pad.top;
        return {
            at: { x: Math.min(width - 150, Math.max(0, where + 12)), y: top },
            title: scatter ? `${nameKey ? `${row[nameKey]} · ` : ''}${x}: ${formatValue(xs[shown])}` : row[x],
            rows: [...keys.map((key, index) => ({ name: key, value: asNumber(row[key]), colour: colour(index, asNumber(row[key]) || 0) })), ...(sizes ? [{ name: size, value: sizes[shown], colour: 'var(--chart-quiet)' }] : [])].filter((one) => one.value !== null)
        };
    })();

    const marks = [];
    if (kind === 'line' || kind === 'area') {
        keys.forEach((key, s) => {
            const points = rows.map((row, index) => [pointAt(index), asNumber(row[key])]).filter(([, value]) => value !== null).map(([px, value]) => [px, scaleV(value)]);
            if (!points.length) return;
            const path = points.map(([px, py], index) => `${index ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');
            if (kind === 'area') marks.push(<path key={`a${key}`} className="chart-area" d={`${path}L${points[points.length - 1][0].toFixed(1)},${zero}L${points[0][0].toFixed(1)},${zero}Z`} style={{ '--mark': colour(s) }} />);
            marks.push(<path key={`l${key}`} className="chart-line" d={path} style={{ '--mark': colour(s) }} />);
            const [ex, ey] = points[points.length - 1];
            marks.push(<circle key={`e${key}`} className="chart-dot" cx={ex} cy={ey} r={4} style={{ '--mark': colour(s) }} />);
            if (shown !== null && shown !== undefined && asNumber(rows[shown][key]) !== null) marks.push(<circle key={`h${key}`} className="chart-dot" cx={pointAt(shown)} cy={scaleV(asNumber(rows[shown][key]))} r={4.5} style={{ '--mark': colour(s) }} />);
        });
    } else if (scatter) {
        rows.forEach((row, index) => keys.forEach((key, s) => {
            const vx = xs[index];
            const vy = asNumber(row[key]);
            if (vx === null || vy === null) return;
            marks.push(<circle key={`${index}-${key}`} className={`chart-dot ${sizes ? 'chart-bubble' : ''} ${shown === index ? 'chart-mark-on' : ''}`} cx={scaleX(vx)} cy={scaleV(vy)} r={radiusOf(index)} style={{ '--mark': colour(s) }} />);
        }));
    } else {
        rows.forEach((row, index) => {
            let base = 0;
            keys.forEach((key, s) => {
                const value = asNumber(row[key]);
                if (value === null || (stacked && value <= 0)) return;
                const from = stacked ? base : 0;
                const to = stacked ? base + value : value;
                base = to;
                const a = scaleV(from);
                const b = scaleV(to);
                const offset = grouped && keys.length > 1 ? (s - (keys.length - 1) / 2) * (thick + 2) : 0;
                const centre = pad.top * horizontal + (horizontal ? band * (index + 0.5) : pointAt(index)) + offset;
                const gap = stacked && s > 0 ? 2 : 0;
                const length = Math.max(0, Math.abs(b - a) - gap);
                const top = stacked ? s === keys.length - 1 || keys.slice(s + 1).every((later) => (asNumber(row[later]) || 0) <= 0) : true;
                const radius = top ? Math.min(4, length / 2, thick / 2) : 0;
                const positive = to >= from && value >= 0;
                const d = horizontal
                    ? barPath(Math.min(a, b) + (positive ? gap : 0), centre - thick / 2, length, thick, radius, positive ? 'right' : 'left')
                    : barPath(centre - thick / 2, Math.min(a, b) + (positive ? 0 : gap), thick, length, radius, positive ? 'up' : 'down');
                marks.push(<path key={`${index}-${key}`} className={`chart-bar ${shown === index ? 'chart-mark-on' : ''}`} d={d} style={{ '--mark': colour(s, value) }} />);
            });
            if (horizontal && keys.length === 1) {
                const value = asNumber(row[keys[0]]);
                if (value !== null) marks.push(<text key={`v${index}`} className="chart-value" x={scaleV(value) + (value < 0 ? -6 : 6)} y={pad.top + band * (index + 0.5)} textAnchor={value < 0 ? 'end' : 'start'} dominantBaseline="middle">{formatValue(value, unit)}</text>);
            }
        });
    }

    return (
        <div className="chart-plot">
            <svg width={width} height={fullH} role="img" aria-label={label} tabIndex={0} onKeyDown={keyMove} onBlur={() => setActive(null)}
                onPointerMove={(event) => setHover(nearest(event))} onPointerLeave={() => setHover(null)}>
                {ticks.map((tick, index) => (horizontal ? (
                    <g key={tick}>
                        <line className="chart-grid" x1={scaleV(tick)} x2={scaleV(tick)} y1={pad.top} y2={pad.top + innerH} />
                        <text className="chart-tick" x={scaleV(tick)} y={fullH - 4} textAnchor="middle">{tickText[index]}</text>
                    </g>
                ) : (
                    <g key={tick}>
                        <line className={tick === 0 ? 'chart-axis' : 'chart-grid'} x1={pad.left} x2={pad.left + innerW} y1={scaleV(tick)} y2={scaleV(tick)} />
                        <text className="chart-tick" x={pad.left - 6} y={scaleV(tick)} textAnchor="end" dominantBaseline="middle">{tickText[index]}</text>
                    </g>
                )))}
                {diverging && <line className="chart-axis" x1={scaleV(0)} x2={scaleV(0)} y1={pad.top} y2={pad.top + innerH} />}
                {horizontal && names.map((name, index) => <text key={index} className="chart-tick chart-name" x={pad.left - 8} y={pad.top + band * (index + 0.5)} textAnchor="end" dominantBaseline="middle">{name.length > 28 ? `${name.slice(0, 27)}…` : name}</text>)}
                {!horizontal && !scatter && names.map((name, index) => (index % labelEvery === 0 || index === rows.length - 1 ? <text key={index} className="chart-tick" x={pointAt(index)} y={fullH - 6} textAnchor="middle">{name.length > 12 ? `${name.slice(0, 11)}…` : name}</text> : null))}
                {scatter && xTicks.map((tick) => <text key={tick} className="chart-tick" x={scaleX(tick)} y={fullH - 6} textAnchor="middle">{formatValue(tick)}</text>)}
                {(kind === 'line' || kind === 'area') && shown !== null && shown !== undefined && <line className="chart-cross" x1={pointAt(shown)} x2={pointAt(shown)} y1={pad.top} y2={pad.top + innerH} />}
                {marks}
            </svg>
            {tip && <Tooltip {...tip} unit={unit} />}
        </div>
    );
};
// A bar with 4px rounding on its data end only, square on its baseline.
const barPath = (x, y, w, h, r, toward) => {
    if (w <= 0 || h <= 0) return '';
    if (!r) return `M${x},${y}h${w}v${h}h${-w}Z`;
    if (toward === 'up') return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
    if (toward === 'down') return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
    if (toward === 'right') return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
    return `M${x + w},${y}H${x + r}Q${x},${y} ${x},${y + r}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w}Z`;
};

// One whole split into its parts, as one bar; tall prints each share inside where it fits.
const Segmented = ({ rows, keys, x, unit, width, tall }) => {
    const [shown, setShown] = useState(null);
    const parts = keys.length === 1 && rows.length > 1
        ? rows.map((row) => ({ name: String(row[x] ?? ''), value: Math.max(0, asNumber(row[keys[0]]) || 0) }))
        : keys.map((key) => ({ name: key, value: Math.max(0, asNumber(rows[0]?.[key]) || 0) }));
    const folded = parts.length > 6 ? [...parts.slice(0, 5), { name: 'Other', value: parts.slice(5).reduce((sum, part) => sum + part.value, 0) }] : parts;
    const total = folded.reduce((sum, part) => sum + part.value, 0) || 1;
    const height = tall ? 28 : 8;
    let at = 0;
    return (
        <div className="chart-plot">
            <svg width={width} height={height} role="img" aria-label={folded.map((part) => `${part.name} ${Math.round((part.value / total) * 100)}%`).join(', ')}>
                {folded.map((part, index) => {
                    const w = (part.value / total) * width;
                    const left = at;
                    at += w;
                    if (w <= 0) return null;
                    const inner = Math.max(0, w - (index < folded.length - 1 ? 2 : 0));
                    const share = `${Math.round((part.value / total) * 100)}%`;
                    return (
                        <g key={part.name} onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)}>
                            <rect className={`chart-bar ${shown === index ? 'chart-mark-on' : ''}`} x={left} y={0} width={inner} height={height} rx={tall ? 4 : height / 2} style={{ '--mark': `var(--chart-${index + 1})` }} />
                            {tall && inner > share.length * 7 + 12 && <text className={`chart-inside ${[1, 2, 3, 4].includes(index) ? 'chart-inside-dark' : ''}`} x={left + 6} y={height / 2} dominantBaseline="middle">{share}</text>}
                        </g>
                    );
                })}
            </svg>
            <div className="chart-legend">
                {folded.map((part, index) => (
                    <span key={part.name} className="chart-legend-item">
                        <span className="chart-key chart-key-box" style={{ '--key': `var(--chart-${index + 1})` }} />
                        {part.name}{shown === index ? ` · ${formatValue(part.value, unit)}` : ''}
                    </span>
                ))}
            </div>
        </div>
    );
};

// One share of a limit, as a track filled by how much is used; past `warn` it turns to warning, past `danger` to error.
export const Meter = ({ value, max = 100, label, unit = '', warn = 0.75, danger = 0.9, note }) => {
    const share = Math.min(1, Math.max(0, (asNumber(value) || 0) / (asNumber(max) || 1)));
    const tone = share >= danger ? 'error' : share >= warn ? 'warning' : 'primary';
    return (
        <div className="chart-meter" role="meter" aria-valuemin={0} aria-valuemax={asNumber(max) || 0} aria-valuenow={asNumber(value) || 0} aria-label={label}>
            {(label || note !== false) && (
                <div className="chart-meter-head">
                    {label && <span className="chart-meter-label">{label}</span>}
                    {note !== false && <span className="chart-meter-figure">{note ?? `${formatValue(asNumber(value), unit)} of ${formatValue(asNumber(max), unit)}`}</span>}
                </div>
            )}
            <div className={`chart-meter-track chart-tone-${tone}`}><div className="chart-meter-fill" style={{ width: `${share * 100}%` }} /></div>
        </div>
    );
};

// A trend small enough to sit beside a number: no axes, the last point marked.
export const Sparkline = ({ values, width = 96, height = 24, label }) => {
    const list = (values || []).map(asNumber).filter((value) => value !== null);
    if (list.length < 2) return null;
    const low = Math.min(...list);
    const high = Math.max(...list);
    const point = (value, index) => [2 + (index / (list.length - 1)) * (width - 6), 3 + (high === low ? 0.5 : 1 - (value - low) / (high - low)) * (height - 6)];
    const path = list.map((value, index) => `${index ? 'L' : 'M'}${point(value, index).map((n) => n.toFixed(1)).join(',')}`).join('');
    const [ex, ey] = point(list[list.length - 1], list.length - 1);
    return (
        <svg className="chart-sparkline" width={width} height={height} role="img" aria-label={label || `Trend from ${formatValue(list[0])} to ${formatValue(list[list.length - 1])}`}>
            <path className="chart-line chart-line-quiet" d={path} />
            <circle className="chart-dot" cx={ex} cy={ey} r={3} style={{ '--mark': 'var(--chart-single)' }} />
        </svg>
    );
};

// A headline number: its label, value, change against a named period and an optional trend.
export const Stat = ({ label, value, unit = '', delta, deltaUnit = unit, period, upIsGood = true, trend, note }) => {
    const number = asNumber(value);
    const change = asNumber(delta);
    const good = change === null || change === 0 ? null : (change > 0) === upIsGood;
    return (
        <div className="chart-stat">
            <span className="chart-stat-label">{label}</span>
            <span className="chart-stat-value">{number === null ? String(value ?? '–') : formatValue(number, unit)}</span>
            {(change !== null || trend) && (
                <span className="chart-stat-foot">
                    {change !== null && <span className={`chart-stat-delta ${good === null ? '' : good ? 'chart-good' : 'chart-bad'}`}>{`${change > 0 ? '▲ +' : change < 0 ? '▼ ' : ''}${formatValue(change, deltaUnit)}${period ? ` vs ${period}` : ''}`}</span>}
                    {trend && <Sparkline values={trend} />}
                </span>
            )}
            {note && <span className="chart-stat-note">{note}</span>}
        </div>
    );
};

// The parts of one whole: one Row per part (x names it, the first y is its amount), or one Row whose columns are the parts.
const partsOf = (rows, keys, x, most = 6) => {
    const parts = (keys.length === 1 && rows.length > 1
        ? rows.map((row) => ({ name: String(row[x] ?? ''), value: Math.max(0, asNumber(row[keys[0]]) || 0) }))
        : keys.map((key) => ({ name: key, value: Math.max(0, asNumber(rows[0]?.[key]) || 0) }))).filter((part) => part.value > 0);
    return parts.length > most ? [...parts.slice(0, most - 1), { name: 'Other', value: parts.slice(most - 1).reduce((sum, part) => sum + part.value, 0) }] : parts;
};
const shareOf = (value, total) => `${Math.round((value / (total || 1)) * 100)}%`;
// Text on a coloured fill: near-black on the light slots (2 to 5), white on the rest.
const insideClass = (index) => `chart-inside ${[1, 2, 3, 4].includes(index) ? 'chart-inside-dark' : ''}`;
// A step of the main colour for a value from 0 to 1, mixed with the surface: light for little, full for most.
const shade = (share) => `color-mix(in srgb, var(--chart-single) ${Math.round(12 + Math.max(0, Math.min(1, share)) * 88)}%, var(--chart-surface))`;
const asTime = (value) => {
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number') return value;
    const text = String(value ?? '').trim();
    if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
    const time = Date.parse(text);
    return Number.isFinite(time) ? time : null;
};
const dayText = (time) => new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const PartsLegend = ({ parts, total, unit, shown }) => (
    <div className="chart-legend">
        {parts.map((part, index) => (
            <span key={part.name} className="chart-legend-item">
                <span className="chart-key chart-key-box" style={{ '--key': `var(--chart-${index + 1})` }} />
                {part.name} · {shareOf(part.value, total)}{shown === index ? ` · ${formatValue(part.value, unit)}` : ''}
            </span>
        ))}
    </div>
);

// One whole as a ring, its total in the middle.
const Donut = ({ rows, keys, x, unit, width }) => {
    const [shown, setShown] = useState(null);
    const parts = partsOf(rows, keys, x);
    const total = parts.reduce((sum, part) => sum + part.value, 0);
    const size = Math.min(width, 240);
    const outer = size / 2 - 4;
    const inner = outer * 0.62;
    let angle = -Math.PI / 2;
    const point = (radius, at) => [size / 2 + radius * Math.cos(at), size / 2 + radius * Math.sin(at)];
    return (
        <div className="chart-plot chart-centred">
            <svg width={size} height={size} role="img" aria-label={parts.map((part) => `${part.name} ${shareOf(part.value, total)}`).join(', ')}>
                {parts.map((part, index) => {
                    const sweep = (part.value / (total || 1)) * Math.PI * 2;
                    const from = angle;
                    angle += sweep;
                    const to = angle - (parts.length > 1 ? 0.012 : 0);
                    const large = to - from > Math.PI ? 1 : 0;
                    const [a, b] = point(outer, from);
                    const [c, d] = point(outer, to);
                    const [e, f] = point(inner, to);
                    const [g, h] = point(inner, from);
                    const path = parts.length === 1
                        ? `M${size / 2 - outer},${size / 2}a${outer},${outer} 0 1,0 ${outer * 2},0a${outer},${outer} 0 1,0 ${-outer * 2},0ZM${size / 2 - inner},${size / 2}a${inner},${inner} 0 1,1 ${inner * 2},0a${inner},${inner} 0 1,1 ${-inner * 2},0Z`
                        : `M${a},${b}A${outer},${outer} 0 ${large} 1 ${c},${d}L${e},${f}A${inner},${inner} 0 ${large} 0 ${g},${h}Z`;
                    return <path key={part.name} className={`chart-bar ${shown === index ? 'chart-mark-on' : ''}`} d={path} fillRule="evenodd" style={{ '--mark': `var(--chart-${index + 1})` }} onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)} />;
                })}
                <text className="chart-centre-value" x={size / 2} y={size / 2 - 4} textAnchor="middle">{formatValue(shown === null ? total : parts[shown].value, unit)}</text>
                <text className="chart-tick" x={size / 2} y={size / 2 + 14} textAnchor="middle">{shown === null ? 'in all' : parts[shown].name}</text>
            </svg>
            <PartsLegend parts={parts} total={total} unit={unit} shown={shown} />
        </div>
    );
};

// One whole as a hundred squares, each one per cent.
const Waffle = ({ rows, keys, x, unit, width }) => {
    const [shown, setShown] = useState(null);
    const parts = partsOf(rows, keys, x);
    const total = parts.reduce((sum, part) => sum + part.value, 0);
    const exact = parts.map((part) => (part.value / (total || 1)) * 100);
    const counts = exact.map(Math.floor);
    [...exact.keys()].sort((a, b) => (exact[b] % 1) - (exact[a] % 1)).slice(0, 100 - counts.reduce((sum, n) => sum + n, 0)).forEach((index) => { counts[index] += 1; });
    const owner = counts.flatMap((count, index) => Array(count).fill(index));
    const cell = Math.max(8, Math.min(20, Math.floor((Math.min(width, 260) - 18) / 10)));
    const side = cell * 10 + 18;
    return (
        <div className="chart-plot chart-centred">
            <svg width={side} height={side} role="img" aria-label={parts.map((part, index) => `${part.name} ${counts[index]}%`).join(', ')}>
                {owner.map((index, square) => (
                    <rect key={square} className={`chart-bar ${shown === index ? 'chart-mark-on' : ''}`} x={(square % 10) * (cell + 2)} y={Math.floor(square / 10) * (cell + 2)} width={cell} height={cell} rx={2} style={{ '--mark': `var(--chart-${index + 1})` }} onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)} />
                ))}
            </svg>
            <PartsLegend parts={parts} total={total} unit={unit} shown={shown} />
        </div>
    );
};

// Blocks sized by their share of the whole, the largest first (squarified, so the blocks stay near square).
const Treemap = ({ rows, keys, x, unit, width, height }) => {
    const [shown, setShown] = useState(null);
    const parts = partsOf(rows, keys, x, 8).sort((a, b) => b.value - a.value);
    const total = parts.reduce((sum, part) => sum + part.value, 0);
    const boxes = [];
    const lay = (items, box) => {
        if (!items.length) return;
        const area = box.w * box.h;
        const scale = area / items.reduce((sum, item) => sum + item.value, 0);
        const short = Math.min(box.w, box.h);
        let row = [];
        const worst = (list) => {
            const sum = list.reduce((s, item) => s + item.value * scale, 0);
            return Math.max(...list.map((item) => Math.max((short * short * item.value * scale) / (sum * sum), (sum * sum) / (short * short * item.value * scale))));
        };
        let rest = items;
        while (rest.length && (!row.length || worst([...row, rest[0]]) <= worst(row))) {
            row = [...row, rest[0]];
            rest = rest.slice(1);
        }
        const sum = row.reduce((s, item) => s + item.value * scale, 0);
        const thick = sum / short;
        let along = 0;
        row.forEach((item) => {
            const length = (item.value * scale) / thick;
            boxes.push(box.w >= box.h ? { ...item, x: box.x, y: box.y + along, w: thick, h: length } : { ...item, x: box.x + along, y: box.y, w: length, h: thick });
            along += length;
        });
        lay(rest, box.w >= box.h ? { x: box.x + thick, y: box.y, w: box.w - thick, h: box.h } : { x: box.x, y: box.y + thick, w: box.w, h: box.h - thick });
    };
    lay(parts, { x: 0, y: 0, w: width, h: height });
    return (
        <div className="chart-plot">
            <svg width={width} height={height} role="img" aria-label={parts.map((part) => `${part.name} ${shareOf(part.value, total)}`).join(', ')}>
                {boxes.map((box, index) => (
                    <g key={box.name} onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)}>
                        <rect className={`chart-bar ${shown === index ? 'chart-mark-on' : ''}`} x={box.x + 1} y={box.y + 1} width={Math.max(0, box.w - 2)} height={Math.max(0, box.h - 2)} rx={4} style={{ '--mark': `var(--chart-${index + 1})` }} />
                        {box.w > box.name.length * 6.5 + 14 && box.h > 34 && (
                            <>
                                <text className={insideClass(index)} x={box.x + 8} y={box.y + 16}>{box.name}</text>
                                <text className={insideClass(index)} x={box.x + 8} y={box.y + 30}>{shareOf(box.value, total)}</text>
                            </>
                        )}
                    </g>
                ))}
            </svg>
            <Tooltip at={shown === null ? null : { x: Math.min(width - 150, boxes[shown].x + 8), y: boxes[shown].y + 8 }} title={boxes[shown]?.name} rows={shown === null ? [] : [{ name: shareOf(boxes[shown].value, total), value: boxes[shown].value, colour: `var(--chart-${shown + 1})` }]} unit={unit} />
        </div>
    );
};

// A grid of values: a Row for each line, a column for each y; the darker the cell, the larger the value.
const Heatmap = ({ rows, keys, x, unit, width }) => {
    const [shown, setShown] = useState(null);
    const values = rows.flatMap((row) => keys.map((key) => asNumber(row[key]))).filter((value) => value !== null);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const names = rows.map((row) => String(row[x] ?? ''));
    const left = Math.min(width * 0.3, 8 + 6.4 * Math.max(2, ...names.map((name) => name.length)));
    const top = 20;
    const cellW = Math.max(14, (width - left) / Math.max(1, keys.length) - 2);
    const cellH = Math.min(36, Math.max(18, cellW * 0.6));
    const fullW = left + keys.length * (cellW + 2);
    return (
        <div className="chart-plot">
            <svg width={fullW} height={top + rows.length * (cellH + 2)} role="img" aria-label={`Grid of ${rows.length} rows by ${keys.length} columns, from ${formatValue(low, unit)} to ${formatValue(high, unit)}`}>
                {keys.map((key, column) => <text key={key} className="chart-tick" x={left + column * (cellW + 2) + cellW / 2} y={12} textAnchor="middle">{key.length > cellW / 6 ? `${key.slice(0, Math.max(1, Math.floor(cellW / 6) - 1))}…` : key}</text>)}
                {rows.map((row, line) => (
                    <g key={line}>
                        <text className="chart-tick chart-name" x={left - 6} y={top + line * (cellH + 2) + cellH / 2} textAnchor="end" dominantBaseline="middle">{names[line].length > 24 ? `${names[line].slice(0, 23)}…` : names[line]}</text>
                        {keys.map((key, column) => {
                            const value = asNumber(row[key]);
                            const share = value === null || high === low ? 0.5 : (value - low) / (high - low);
                            const on = shown?.line === line && shown?.column === column;
                            return (
                                <g key={key} onPointerEnter={() => setShown({ line, column })} onPointerLeave={() => setShown(null)}>
                                    <rect className={`chart-cell ${on ? 'chart-mark-on' : ''}`} x={left + column * (cellW + 2)} y={top + line * (cellH + 2)} width={cellW} height={cellH} rx={3} style={{ fill: value === null ? 'var(--chart-surface)' : shade(share) }} />
                                    {value !== null && cellW > formatValue(value).length * 6.5 + 6 && <text className={`chart-inside ${share < 0.55 ? 'chart-inside-ink' : ''}`} x={left + column * (cellW + 2) + cellW / 2} y={top + line * (cellH + 2) + cellH / 2} textAnchor="middle" dominantBaseline="middle">{formatValue(value)}</text>}
                                </g>
                            );
                        })}
                    </g>
                ))}
            </svg>
            <Tooltip at={shown ? { x: Math.min(width - 150, left + shown.column * (cellW + 2) + cellW), y: top + shown.line * (cellH + 2) } : null} title={shown ? `${names[shown.line]} · ${keys[shown.column]}` : ''} rows={shown ? [{ name: keys[shown.column], value: asNumber(rows[shown.line][keys[shown.column]]), colour: 'var(--chart-single)' }] : []} unit={unit} />
        </div>
    );
};

// A year of days as weeks of squares, darker on busier days (x holds the date).
const Calendar = ({ rows, keys, x, unit, width }) => {
    const [shown, setShown] = useState(null);
    const day = 86400000;
    const byDay = new Map();
    rows.forEach((row) => {
        const time = asTime(row[x]);
        const value = asNumber(row[keys[0]]);
        if (time === null || value === null) return;
        const key = new Date(time).toISOString().slice(0, 10);
        byDay.set(key, (byDay.get(key) || 0) + value);
    });
    const times = [...byDay.keys()].map((key) => Date.parse(`${key}T00:00:00Z`)).sort((a, b) => a - b);
    if (!times.length) return <div className="chart-empty">No dates to draw.</div>;
    const first = times[0] - ((new Date(times[0]).getUTCDay() + 6) % 7) * day;
    const weeks = Math.floor((times[times.length - 1] - first) / day / 7) + 1;
    const high = Math.max(...byDay.values());
    const cell = Math.max(8, Math.min(16, Math.floor((width - 30) / weeks) - 2));
    const days = [];
    for (let time = first; time <= times[times.length - 1]; time += day) days.push(time);
    const at = (time) => ({ column: Math.floor((time - first) / day / 7), line: (new Date(time).getUTCDay() + 6) % 7 });
    return (
        <div className="chart-plot">
            <svg width={30 + weeks * (cell + 2)} height={18 + 7 * (cell + 2)} role="img" aria-label={`${byDay.size} days, the busiest ${formatValue(high, unit)}`}>
                {['Mon', 'Wed', 'Fri'].map((name, index) => <text key={name} className="chart-tick" x={0} y={18 + index * 2 * (cell + 2) + cell - 1}>{name}</text>)}
                {days.filter((time) => new Date(time).getUTCDate() <= 7 && new Date(time).getUTCDay() === 1).map((time) => <text key={time} className="chart-tick" x={30 + at(time).column * (cell + 2)} y={11}>{new Date(time).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' })}</text>)}
                {days.map((time) => {
                    const key = new Date(time).toISOString().slice(0, 10);
                    const value = byDay.get(key);
                    const { column, line } = at(time);
                    return <rect key={key} className={`chart-cell ${shown === key ? 'chart-mark-on' : ''}`} x={30 + column * (cell + 2)} y={18 + line * (cell + 2)} width={cell} height={cell} rx={2} style={{ fill: value ? shade(value / high) : 'color-mix(in srgb, var(--border-color) 45%, var(--chart-surface))' }} onPointerEnter={() => setShown(key)} onPointerLeave={() => setShown(null)} />;
                })}
            </svg>
            {shown && <div className="chart-note">{`${new Date(`${shown}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}: ${formatValue(byDay.get(shown) || 0, unit)}`}</div>}
        </div>
    );
};

// Bars from a start to an end on one time line, one Row each (y names the start and end columns).
const Timeline = ({ rows, keys, x, unit, width }) => {
    const [shown, setShown] = useState(null);
    const spans = rows.map((row) => ({ name: String(row[x] ?? ''), from: asTime(row[keys[0]]), to: asTime(row[keys[1]] ?? row[keys[0]]), row })).filter((span) => span.from !== null && span.to !== null);
    if (!spans.length) return <div className="chart-empty">No starts and ends to draw.</div>;
    const dates = spans.some((span) => span.from > 1e10);
    const low = Math.min(...spans.map((span) => span.from));
    const high = Math.max(...spans.map((span) => span.to));
    const left = Math.min(width * 0.35, 8 + 6.4 * Math.max(2, ...spans.map((span) => span.name.length)));
    const inner = width - left - 12;
    const place = (value) => left + ((value - low) / ((high - low) || 1)) * inner;
    const band = 30;
    const ticks = dates ? Array.from({ length: 5 }, (_, index) => low + ((high - low) * index) / 4) : ticksFor(low, high);
    const now = Date.now();
    return (
        <div className="chart-plot">
            <svg width={width} height={spans.length * band + 26} role="img" aria-label={spans.map((span) => `${span.name}: ${dates ? dayText(span.from) : span.from} to ${dates ? dayText(span.to) : span.to}`).join('; ')}>
                {ticks.map((tick) => (
                    <g key={tick}>
                        <line className="chart-grid" x1={place(tick)} x2={place(tick)} y1={0} y2={spans.length * band} />
                        <text className="chart-tick" x={place(tick)} y={spans.length * band + 16} textAnchor="middle">{dates ? dayText(tick) : formatValue(tick, unit)}</text>
                    </g>
                ))}
                {dates && now > low && now < high && <line className="chart-today" x1={place(now)} x2={place(now)} y1={0} y2={spans.length * band} />}
                {spans.map((span, index) => (
                    <g key={index} onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)}>
                        <text className="chart-tick chart-name" x={left - 8} y={index * band + band / 2} textAnchor="end" dominantBaseline="middle">{span.name.length > 28 ? `${span.name.slice(0, 27)}…` : span.name}</text>
                        <rect className={`chart-bar ${shown === index ? 'chart-mark-on' : ''}`} x={place(span.from)} y={index * band + 7} width={Math.max(4, place(span.to) - place(span.from))} height={band - 14} rx={4} style={{ '--mark': 'var(--chart-single)' }} />
                    </g>
                ))}
            </svg>
            {shown !== null && <div className="chart-note">{`${spans[shown].name}: ${dates ? dayText(spans[shown].from) : formatValue(spans[shown].from, unit)} to ${dates ? dayText(spans[shown].to) : formatValue(spans[shown].to, unit)}${dates ? `, ${Math.round((spans[shown].to - spans[shown].from) / 86400000)} days` : ''}`}</div>}
        </div>
    );
};

// Two values for each Row, before and after: a dumbbell joins them on one line; a slope draws each Row from left to right.
const Pairs = ({ rows, keys, x, unit, width, slope }) => {
    const [shown, setShown] = useState(null);
    const [a, b] = keys;
    const items = rows.map((row) => ({ name: String(row[x] ?? ''), a: asNumber(row[a]), b: asNumber(row[b]) })).filter((item) => item.a !== null && item.b !== null);
    const ticks = ticksFor(Math.min(...items.flatMap((item) => [item.a, item.b])), Math.max(...items.flatMap((item) => [item.a, item.b])));
    const [low, high] = [ticks[0], ticks[ticks.length - 1]];
    if (slope) {
        const height = 240;
        const at = (value) => 20 + (1 - (value - low) / ((high - low) || 1)) * (height - 40);
        const left = 70;
        const right = width - Math.min(width * 0.35, 12 + 6.4 * Math.max(...items.map((item) => item.name.length + 6)));
        return (
            <div className="chart-plot">
                <svg width={width} height={height} role="img" aria-label={items.map((item) => `${item.name}: ${formatValue(item.a, unit)} to ${formatValue(item.b, unit)}`).join('; ')}>
                    <text className="chart-tick" x={left} y={10} textAnchor="middle">{a}</text>
                    <text className="chart-tick" x={right} y={10} textAnchor="middle">{b}</text>
                    <line className="chart-axis" x1={left} x2={left} y1={16} y2={height - 16} />
                    <line className="chart-axis" x1={right} x2={right} y1={16} y2={height - 16} />
                    {items.map((item, index) => {
                        const colour = items.length <= 8 ? `var(--chart-${index + 1})` : 'var(--chart-single)';
                        return (
                            <g key={index} className={shown !== null && shown !== index ? 'chart-faded' : ''} onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)}>
                                <line className="chart-line" x1={left} x2={right} y1={at(item.a)} y2={at(item.b)} style={{ '--mark': colour }} />
                                <circle className="chart-dot" cx={left} cy={at(item.a)} r={4} style={{ '--mark': colour }} />
                                <circle className="chart-dot" cx={right} cy={at(item.b)} r={4} style={{ '--mark': colour }} />
                                <text className="chart-tick" x={left - 8} y={at(item.a)} textAnchor="end" dominantBaseline="middle">{formatValue(item.a, unit)}</text>
                                <text className="chart-tick chart-name" x={right + 8} y={at(item.b)} dominantBaseline="middle">{`${formatValue(item.b, unit)} ${item.name}`}</text>
                            </g>
                        );
                    })}
                </svg>
            </div>
        );
    }
    const left = Math.min(width * 0.35, 8 + 6.4 * Math.max(2, ...items.map((item) => item.name.length)));
    const place = (value) => left + ((value - low) / ((high - low) || 1)) * (width - left - 16);
    const band = 28;
    return (
        <div className="chart-plot">
            <div className="chart-legend">
                <span className="chart-legend-item"><span className="chart-key chart-key-box" style={{ '--key': 'var(--chart-1)' }} />{a}</span>
                <span className="chart-legend-item"><span className="chart-key chart-key-box" style={{ '--key': 'var(--chart-2)' }} />{b}</span>
            </div>
            <svg width={width} height={items.length * band + 22} role="img" aria-label={items.map((item) => `${item.name}: ${a} ${formatValue(item.a, unit)}, ${b} ${formatValue(item.b, unit)}`).join('; ')}>
                {ticks.map((tick) => (
                    <g key={tick}>
                        <line className="chart-grid" x1={place(tick)} x2={place(tick)} y1={0} y2={items.length * band} />
                        <text className="chart-tick" x={place(tick)} y={items.length * band + 16} textAnchor="middle">{formatValue(tick, unit)}</text>
                    </g>
                ))}
                {items.map((item, index) => {
                    const y = index * band + band / 2;
                    return (
                        <g key={index} onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)}>
                            <text className="chart-tick chart-name" x={left - 8} y={y} textAnchor="end" dominantBaseline="middle">{item.name}</text>
                            <line className="chart-link" x1={place(item.a)} x2={place(item.b)} y1={y} y2={y} />
                            <circle className="chart-dot" cx={place(item.a)} cy={y} r={5} style={{ '--mark': 'var(--chart-1)' }} />
                            <circle className="chart-dot" cx={place(item.b)} cy={y} r={5} style={{ '--mark': 'var(--chart-2)' }} />
                            {shown === index && <text className="chart-value" x={Math.max(place(item.a), place(item.b)) + 10} y={y} dominantBaseline="middle">{`${formatValue(item.a, unit)} → ${formatValue(item.b, unit)}`}</text>}
                        </g>
                    );
                })}
            </svg>
        </div>
    );
};

// How many values fall in each range of one column.
const Histogram = ({ rows, keys, unit, width, height }) => {
    const values = rows.map((row) => asNumber(row[keys[0]])).filter((value) => value !== null);
    const count = Math.max(5, Math.min(30, Math.ceil(Math.log2(values.length || 1) + 1)));
    const edges = ticksFor(Math.min(...values), Math.max(...values), count);
    const bins = edges.slice(0, -1).map((from, index) => ({ from, to: edges[index + 1], count: 0 }));
    values.forEach((value) => {
        const bin = bins.find((one, index) => value >= one.from && (value < one.to || index === bins.length - 1));
        if (bin) bin.count += 1;
    });
    const data = bins.map((bin) => ({ range: `${formatValue(bin.from, unit)}–${formatValue(bin.to, unit)}`, count: bin.count }));
    return <Plot kind="column" rows={data} keys={['count']} x="range" unit="" width={width} height={height} label={`How many ${keys[0]} values fall in each range, ${values.length} in all`} touching />;
};

// One box for each y column: the middle half of its values, the median as a line, whiskers to the least and most.
const BoxPlot = ({ rows, keys, unit, width }) => {
    const [shown, setShown] = useState(null);
    const quantile = (sorted, share) => {
        const at = (sorted.length - 1) * share;
        const below = Math.floor(at);
        return sorted[below] + (sorted[Math.min(sorted.length - 1, below + 1)] - sorted[below]) * (at - below);
    };
    const boxes = keys.map((key) => {
        const sorted = rows.map((row) => asNumber(row[key])).filter((value) => value !== null).sort((a, b) => a - b);
        return sorted.length ? { name: key, low: sorted[0], q1: quantile(sorted, 0.25), median: quantile(sorted, 0.5), q3: quantile(sorted, 0.75), high: sorted[sorted.length - 1], n: sorted.length } : null;
    }).filter(Boolean);
    const ticks = ticksFor(Math.min(...boxes.map((box) => box.low)), Math.max(...boxes.map((box) => box.high)));
    const left = Math.min(width * 0.3, 8 + 6.4 * Math.max(2, ...boxes.map((box) => box.name.length)));
    const place = (value) => left + ((value - ticks[0]) / ((ticks[ticks.length - 1] - ticks[0]) || 1)) * (width - left - 16);
    const band = 40;
    return (
        <div className="chart-plot">
            <svg width={width} height={boxes.length * band + 22} role="img" aria-label={boxes.map((box) => `${box.name}: median ${formatValue(box.median, unit)}, middle half ${formatValue(box.q1, unit)} to ${formatValue(box.q3, unit)}`).join('; ')}>
                {ticks.map((tick) => (
                    <g key={tick}>
                        <line className="chart-grid" x1={place(tick)} x2={place(tick)} y1={0} y2={boxes.length * band} />
                        <text className="chart-tick" x={place(tick)} y={boxes.length * band + 16} textAnchor="middle">{formatValue(tick, unit)}</text>
                    </g>
                ))}
                {boxes.map((box, index) => {
                    const y = index * band + band / 2;
                    const colour = colourOf(index, boxes.length);
                    return (
                        <g key={box.name} onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)}>
                            <text className="chart-tick chart-name" x={left - 8} y={y} textAnchor="end" dominantBaseline="middle">{box.name}</text>
                            <line className="chart-link" x1={place(box.low)} x2={place(box.high)} y1={y} y2={y} />
                            <line className="chart-link" x1={place(box.low)} x2={place(box.low)} y1={y - 6} y2={y + 6} />
                            <line className="chart-link" x1={place(box.high)} x2={place(box.high)} y1={y - 6} y2={y + 6} />
                            <rect className={`chart-box ${shown === index ? 'chart-mark-on' : ''}`} x={place(box.q1)} y={y - 11} width={Math.max(2, place(box.q3) - place(box.q1))} height={22} rx={4} style={{ '--mark': colour }} />
                            <line className="chart-median" x1={place(box.median)} x2={place(box.median)} y1={y - 11} y2={y + 11} style={{ '--mark': colour }} />
                        </g>
                    );
                })}
            </svg>
            {shown !== null && <div className="chart-note">{`${boxes[shown].name}: least ${formatValue(boxes[shown].low, unit)}, middle half ${formatValue(boxes[shown].q1, unit)} to ${formatValue(boxes[shown].q3, unit)}, median ${formatValue(boxes[shown].median, unit)}, most ${formatValue(boxes[shown].high, unit)} (${boxes[shown].n} values)`}</div>}
        </div>
    );
};

// Each Row is a spoke; each y column (three at most) is a shape across the spokes.
const Radar = ({ rows, keys, x, unit, width }) => {
    const [shown, setShown] = useState(null);
    const size = Math.min(width, 320);
    const centre = size / 2;
    const radius = centre - 46;
    const names = rows.map((row) => String(row[x] ?? ''));
    const high = ticksFor(0, Math.max(...rows.flatMap((row) => keys.map((key) => asNumber(row[key]) || 0)))).at(-1);
    const point = (index, value) => {
        const angle = -Math.PI / 2 + (index / rows.length) * Math.PI * 2;
        const length = (Math.max(0, value) / (high || 1)) * radius;
        return [centre + length * Math.cos(angle), centre + length * Math.sin(angle)];
    };
    return (
        <div className="chart-plot chart-centred">
            {keys.length > 1 && <div className="chart-legend">{keys.map((key, index) => <span key={key} className="chart-legend-item"><span className="chart-key chart-key-line" style={{ '--key': colourOf(index, keys.length) }} />{key}</span>)}</div>}
            <svg width={size} height={size} role="img" aria-label={keys.map((key) => `${key}: ${rows.map((row, index) => `${names[index]} ${formatValue(asNumber(row[key]), unit)}`).join(', ')}`).join('; ')}>
                {[0.25, 0.5, 0.75, 1].map((ring) => <polygon key={ring} className="chart-grid-shape" points={rows.map((_, index) => point(index, high * ring).join(',')).join(' ')} />)}
                {rows.map((_, index) => {
                    const [ex, ey] = point(index, high);
                    const [lx, ly] = point(index, high * 1.16);
                    return (
                        <g key={index}>
                            <line className="chart-grid" x1={centre} y1={centre} x2={ex} y2={ey} />
                            <text className={`chart-tick chart-name ${shown === index ? 'chart-strong' : ''}`} x={lx} y={ly} textAnchor={Math.abs(lx - centre) < 8 ? 'middle' : lx > centre ? 'start' : 'end'} dominantBaseline="middle" onPointerEnter={() => setShown(index)} onPointerLeave={() => setShown(null)}>{names[index].length > 14 ? `${names[index].slice(0, 13)}…` : names[index]}</text>
                        </g>
                    );
                })}
                {keys.map((key, series) => (
                    <g key={key} style={{ '--mark': colourOf(series, keys.length) }}>
                        <polygon className="chart-shape" points={rows.map((row, index) => point(index, asNumber(row[key]) || 0).join(',')).join(' ')} />
                        {rows.map((row, index) => { const [px, py] = point(index, asNumber(row[key]) || 0); return <circle key={index} className="chart-dot" cx={px} cy={py} r={3.5} />; })}
                    </g>
                ))}
            </svg>
            {shown !== null && <div className="chart-note">{`${names[shown]}: ${keys.map((key) => `${key} ${formatValue(asNumber(rows[shown][key]), unit)}`).join(', ')}`}</div>}
        </div>
    );
};

// The same small chart for each y column, side by side on one scale, so their shapes compare.
const Multiples = ({ rows, keys, x, unit, width, height }) => {
    const columns = width >= 720 ? 3 : width >= 420 ? 2 : 1;
    const each = Math.floor((width - (columns - 1) * 16) / columns);
    const values = rows.flatMap((row) => keys.map((key) => asNumber(row[key]))).filter((value) => value !== null);
    const domain = [Math.min(0, ...values), Math.max(...values)];
    return (
        <div className="chart-multiples" style={{ '--columns': columns }}>
            {keys.map((key) => (
                <div key={key} className="chart-multiple">
                    <span className="chart-multiple-title">{key}</span>
                    <Plot kind="area" rows={rows} keys={[key]} x={x} unit={unit} width={each} height={Math.max(90, Math.min(160, height * 0.6))} label={`${key} by ${x}`} domain={domain} />
                </div>
            ))}
        </div>
    );
};

const OWN_FORMS = { donut: Donut, waffle: Waffle, treemap: Treemap, heatmap: Heatmap, calendar: Calendar, timeline: Timeline, dumbbell: Pairs, slope: Pairs, histogram: Histogram, box: BoxPlot, radar: Radar, multiples: Multiples };
const Chart = ({ data, kind = 'line', x, y, series, size, title, unit = '', height = 220, emphasis, tall = true, table: startTable = false, max, className = '' }) => {
    const box = useRef(null);
    const width = useWidth(box, 480);
    const [hidden, setHidden] = useState([]);
    const [table, setTable] = useState(startTable);
    const xKey = x || Object.keys((Array.isArray(data) && data[0]) || {})[0];
    const shaped = useMemo(() => {
        const shaped = shapeData(data, xKey, y, series);
        // A timeline's start and end are dates, so with no y they are the first two columns after x; a bubble's size is not a series.
        const columns = Object.keys((Array.isArray(data) && data[0]) || {}).filter((key) => key !== xKey);
        const keys = kind === 'timeline' && !y ? columns.slice(0, 2) : shaped.keys.filter((key) => key !== size);
        return foldSeries(shaped.rows, keys, kind === 'bubble' ? 1 : ['scatter', 'radar'].includes(kind) ? SCATTER_SERIES : MAX_SERIES);
    }, [data, xKey, y, series, kind, size]);
    const keys = shaped.keys.filter((key) => !hidden.includes(key));
    const rows = (kind === 'bar' || kind === 'diverging') && keys.length === 1 ? [...shaped.rows].sort((a, b) => (asNumber(b[keys[0]]) || 0) - (asNumber(a[keys[0]]) || 0)) : shaped.rows;
    const known = CHART_KINDS.includes(kind) ? kind : 'line';
    const label = `${title ? `${title}. ` : ''}${known} chart of ${shaped.keys.join(', ')}${xKey ? ` by ${xKey}` : ''}, ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}.`;
    const toggle = (key) => setHidden((now) => (now.includes(key) ? now.filter((one) => one !== key) : shaped.keys.length - now.length > 1 ? [...now, key] : now));

    if (known === 'sparkline') return <Sparkline values={shaped.rows.map((row) => row[shaped.keys[0]])} label={title} />;
    if (known === 'meter') {
        const last = shaped.rows[shaped.rows.length - 1] || {};
        return <Meter value={last[shaped.keys[0]]} max={max ?? last[shaped.keys[1]] ?? 100} label={title} unit={unit} />;
    }
    return (
        <figure ref={box} className={`chart chart-kind-${known} ${className}`}>
            {(title || shaped.rows.length > 0) && (
                <figcaption className="chart-head">
                    {title && <span className="chart-title">{title}</span>}
                    <button type="button" className="chart-table-button" onClick={() => setTable((now) => !now)} aria-pressed={table}>{table ? 'Chart' : 'Table'}</button>
                </figcaption>
            )}
            {!shaped.rows.length || !shaped.keys.length ? (
                <div className="chart-empty">No numbers to draw.</div>
            ) : table ? (
                <TableView rows={shaped.rows} keys={shaped.keys} x={known === 'segmented' && shaped.keys.length > 1 ? null : xKey} unit={unit} />
            ) : known === 'segmented' ? (
                <Segmented rows={rows} keys={keys} x={xKey} unit={unit} width={width} tall={tall} />
            ) : OWN_FORMS[known] ? (
                React.createElement(OWN_FORMS[known], { rows, keys, x: xKey, unit, width, height, slope: known === 'slope' })
            ) : (
                <>
                    {shaped.keys.length > 1 && <Legend keys={shaped.keys} kind={known} hidden={hidden} onToggle={toggle} />}
                    <Plot kind={known} rows={rows} keys={keys} x={xKey} unit={unit} width={width} height={height} emphasis={emphasis} label={label} size={size} />
                </>
            )}
        </figure>
    );
};

export default Chart;
