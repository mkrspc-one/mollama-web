import React, { useEffect, useMemo, useRef, useState } from 'react';
import './styles/Chart.css';

// One chart for every kind of data: rows of plain objects, `x` the column along the bottom (or the names of bars),
// `y` the column or columns plotted. `kind` picks the form by the data's job: line or area for change over time,
// column or bar to compare amounts, stacked for parts of several wholes, segmented for one whole, meter for one
// share of a limit, scatter for two measures, sparkline for a trend inside text. One series takes the theme's
// primary colour; several take fixed slots (--chart-1 to 8, checked for colour blindness in light and dark), a
// ninth and later folding into "Other". Text keeps the theme's text colours; hover or arrow keys show every value;
// a Table button shows them all as a table.
export const CHART_KINDS = ['line', 'area', 'column', 'bar', 'stacked', 'segmented', 'meter', 'scatter', 'sparkline'];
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

const TableView = ({ rows, keys, x, unit }) => (
    <div className="chart-table-wrap">
        <table className="chart-table">
            <thead><tr>{x && <th scope="col">{x}</th>}{keys.map((key) => <th key={key} scope="col">{key}</th>)}</tr></thead>
            <tbody>
                {rows.map((row, index) => (
                    <tr key={index}>{x && <th scope="row">{String(row[x] ?? '')}</th>}{keys.map((key) => <td key={key}>{formatValue(asNumber(row[key]), unit)}</td>)}</tr>
                ))}
            </tbody>
        </table>
    </div>
);

// The plotted forms that share axes: line, area, column, stacked, bar and scatter.
const Plot = ({ kind, rows, keys, x, unit, width, height, emphasis, label }) => {
    const [active, setActive] = useState(null);
    const [hover, setHover] = useState(null);
    const horizontal = kind === 'bar';
    const scatter = kind === 'scatter';
    const stacked = kind === 'stacked';
    const values = rows.map((row) => keys.map((key) => asNumber(row[key])));
    const totals = values.map((list) => list.reduce((sum, value) => sum + Math.max(0, value || 0), 0));
    const flat = values.flat().filter((value) => value !== null);
    const xs = scatter ? rows.map((row) => asNumber(row[x])) : [];
    const high = stacked ? Math.max(0, ...totals) : Math.max(0, ...flat);
    const low = stacked ? 0 : Math.min(0, ...flat);
    const whole = flat.every((value) => Number.isInteger(value));
    const ticks = ticksFor(kind === 'line' || scatter ? Math.min(...flat) : low, high, 4, whole);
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
    const thick = Math.min(24, Math.max(3, (band * 0.7) / groupCount - (groupCount > 1 ? 2 : 0)));
    const shown = active ?? hover;
    const colour = (index) => (emphasis && keys.length > 1 ? (keys[index] === emphasis ? 'var(--chart-single)' : 'var(--chart-quiet)') : colourOf(index, keys.length));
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
            title: scatter ? `${x}: ${formatValue(xs[shown])}` : row[x],
            rows: keys.map((key, index) => ({ name: key, value: asNumber(row[key]), colour: colour(index) })).filter((one) => one.value !== null)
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
            marks.push(<circle key={`${index}-${key}`} className={`chart-dot ${shown === index ? 'chart-mark-on' : ''}`} cx={scaleX(vx)} cy={scaleV(vy)} r={4.5} style={{ '--mark': colour(s) }} />);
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
                marks.push(<path key={`${index}-${key}`} className={`chart-bar ${shown === index ? 'chart-mark-on' : ''}`} d={d} style={{ '--mark': colour(s) }} />);
            });
            if (horizontal && keys.length === 1) {
                const value = asNumber(row[keys[0]]);
                if (value !== null) marks.push(<text key={`v${index}`} className="chart-value" x={scaleV(value) + 6} y={pad.top + band * (index + 0.5)} dominantBaseline="middle">{formatValue(value, unit)}</text>);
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

const Chart = ({ data, kind = 'line', x, y, series, title, unit = '', height = 220, emphasis, tall = true, table: startTable = false, max, className = '' }) => {
    const box = useRef(null);
    const width = useWidth(box, 480);
    const [hidden, setHidden] = useState([]);
    const [table, setTable] = useState(startTable);
    const xKey = x || Object.keys((Array.isArray(data) && data[0]) || {})[0];
    const shaped = useMemo(() => {
        const { rows, keys } = shapeData(data, xKey, y, series);
        return foldSeries(rows, keys, kind === 'scatter' ? SCATTER_SERIES : MAX_SERIES);
    }, [data, xKey, y, series, kind]);
    const keys = shaped.keys.filter((key) => !hidden.includes(key));
    const rows = kind === 'bar' && keys.length === 1 ? [...shaped.rows].sort((a, b) => (asNumber(b[keys[0]]) || 0) - (asNumber(a[keys[0]]) || 0)) : shaped.rows;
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
            ) : (
                <>
                    {shaped.keys.length > 1 && <Legend keys={shaped.keys} kind={known} hidden={hidden} onToggle={toggle} />}
                    <Plot kind={known} rows={rows} keys={keys} x={xKey} unit={unit} width={width} height={height} emphasis={emphasis} label={label} />
                </>
            )}
        </figure>
    );
};

export default Chart;
