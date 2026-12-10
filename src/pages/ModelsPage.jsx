import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Page, Container, Card, Typography, Button, ButtonGroup, Badge, Icon, Input, Switch, Divider, ProgressBar, CircularProgress, Pagination, Data, Select, Genie } from '@components/Components';
import { useNavigate } from 'react-router-dom';
import { formatMoney } from '../client/billing.client';
import { useNotification } from '@contexts/NotificationContext';
import { loadHairline } from './DevicesPage';
import { ModelPicker } from './ChatPage';
import { chatService, deviceService, modelService, providerService, trainingService, labService, describeError, useGuide, onReturn } from '../client/ai.client';

const MEMORY_EVERY_MS = 4000;
const STATE_BADGES = { answering: ['Answering', 'success'], waiting: ['Waiting its turn', 'tertiary'], loading: ['Loading', 'warning'], idle: ['Idle', 'default'] };
const ROLE_BADGES = { main: 'Primary computer', lend: 'Secondary computer' };
const sizeText = (mb) => (mb >= 1000 ? `${(mb / 1024).toFixed(mb >= 10240 ? 0 : 1)} GB` : `${Math.round(mb)} MB`);
const spanText = (ms) => {
    const seconds = Math.max(0, Math.round(ms / 1000));
    if (seconds < 60) return `${seconds} s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} min ${seconds % 60} s`;
    return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
const clockText = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// What a model is doing, in one line.
const activityText = (model, now) => {
    if (model.state === 'loading') return model.source === 'pool' ? 'Being loaded across the pool. This can take a few minutes.' : 'Being loaded into memory.';
    const chat = model.chat ? `“${model.chat.title}”` : 'a chat';
    if (model.state === 'waiting') return `A reply in ${chat} is waiting its turn.`;
    if (model.state === 'answering') {
        const words = model.progress?.words || 0;
        return `${words > 0 ? `${words.toLocaleString()} words written in` : model.progress?.phase === 'thinking' ? 'Thinking in' : model.progress?.phase === 'searching' || model.progress?.phase === 'reading' ? 'Using the web in' : 'Reading the message in'} ${chat}${model.replies > 1 ? `, and ${model.replies - 1} more` : ''}.`;
    }
    const idle = model.usedAt ? `Idle for ${spanText(now - model.usedAt)}, last used at ${clockText(model.usedAt)}` : 'Idle';
    return model.endsAt && model.endsAt > now ? `${idle}. Leaves memory in ${spanText(model.endsAt - now)}.` : `${idle}.`;
};
const placeText = (model) => {
    const parts = [];
    if (model.gpuMb > 0) parts.push(`${sizeText(model.gpuMb)} graphics memory`);
    if (model.ramMb > 0) parts.push(`${sizeText(model.ramMb)} system memory`);
    if (parts.length === 0 && model.sizeMb) parts.push(model.source === 'pool' ? `${sizeText(model.sizeMb)} model file` : sizeText(model.sizeMb));
    if (model.source === 'online') parts.push(`runs on ${model.service}'s computers, and ${model.service} does not say how much memory it takes`);
    if (model.source === 'pool') parts.push(model.helpers.length ? `pooled with ${model.helpers.join(', ')}` : 'pooled');
    if (model.context && !model.use) parts.push(`${model.context.toLocaleString()} tokens of context`);
    return parts.join(' · ');
};

// What takes up a model's context, in the order it is read.
const CONTEXT_PARTS = [
    ['instructions', 'Instructions and skills', 'The skills and instructions sent with every message.'],
    ['functions', 'Functions it can call', 'What each function is and how to call it.'],
    ['conversation', 'Conversation', 'Your messages and the earlier replies, or the memory that replaced them.'],
    ['pages', 'Pages it opened', 'Skill pages, skill files and component pages opened in this reply.'],
    ['results', 'Results it read', 'What tools, searches, files and programs gave back in this reply.'],
    ['calls', 'Calls it wrote', 'Programs and other calls the model wrote in this reply.'],
    ['reply', 'The reply so far', 'What it has written to you in this reply, and what Mollama told it on the way.'],
    ['writing', 'Being written now', 'What it has thought and written in this step.']
];
// How much of its context a model is using, and on what.
const ContextUse = ({ model, now }) => {
    const { use } = model;
    const [label, color] = STATE_BADGES[model.state] || STATE_BADGES.idle;
    const head = (
        <Container layout="flex" align="center" gap="xs" padding="none" width="100%">
            <Typography as="h3" size="xs" weight="semibold">{model.displayName}</Typography>
            <Badge size="xxs" color={color}>{label}</Badge>
            <Typography size="xxs" color="muted">{model.where}</Typography>
        </Container>
    );
    if (!use) {
        return (
            <Container layout="flex-column" gap="xs" padding="none" width="100%" minWidth="0">
                {head}
                <Typography as="p" size="xxs" color="muted">{model.state === 'loading' ? activityText(model, now) : 'Its use of context shows once it has answered a message.'}</Typography>
            </Container>
        );
    }
    const parts = CONTEXT_PARTS.filter(([id]) => use.parts[id] > 0);
    const notes = [
        use.now && `${use.keptFree.toLocaleString()} tokens are kept free for what it writes.`,
        use.room < use.total && `${use.room.toLocaleString()} are set aside in memory now, and more when it needs them.`,
        use.putAway > 0 && `${use.putAway === 1 ? '1 earlier result was' : `${use.putAway} earlier results were`} put away to save room.`
    ].filter(Boolean).join(' ');
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%" minWidth="0">
            {head}
            <Container layout="flex" wrap={false} align="center" justify="between" gap="xs" padding="none" width="100%">
                <Typography size="xxs" color="muted">{use.now ? `Step ${use.steps} of its reply${model.chat ? ` in “${model.chat.title}”` : ''}` : `At the end of its last reply${use.chat ? `, in “${use.chat.title}”` : ''}`}</Typography>
                <Typography size="xxs">{`${use.left.toLocaleString()} free of ${use.total.toLocaleString()} tokens`}</Typography>
            </Container>
            <ProgressBar size="xs" width="100%" value={use.percent} color={use.percent >= 90 ? 'error' : use.percent >= 75 ? 'warning' : 'primary'} aria-label={`Context: ${use.percent}% used`} />
            {parts.map(([id, label, title]) => (
                <Container key={id} layout="flex" wrap={false} align="center" gap="sm" padding="none" width="100%" title={title}>
                    <Container padding="none" width="140px" minWidth="140px"><Typography size="xxs">{label}</Typography></Container>
                    <Container padding="none" flexFill minWidth="0"><ProgressBar size="xs" width="100%" value={use.parts[id]} max={use.total} color="primary" aria-label={`${label}: ${use.parts[id].toLocaleString()} tokens`} /></Container>
                    <Container padding="none" width="52px" minWidth="52px"><Typography size="xxs" align="right">{use.parts[id].toLocaleString()}</Typography></Container>
                </Container>
            ))}
            {notes && <Typography as="p" size="xxs" color="muted">{notes}</Typography>}
        </Container>
    );
};

// One model in memory: what it is, what it takes, what it is doing, and the way to remove it.
export const MemoryRow = ({ model, now, where = null, busy = false, onRemove }) => {
    const [label, color] = STATE_BADGES[model.state] || STATE_BADGES.idle;
    const working = model.state === 'answering' || model.state === 'waiting';
    return (
        <Container layout="flex" wrap={false} align="start" justify="between" gap="sm" padding="none" width="100%">
            <Container layout="flex-column" gap="none" padding="none" flexFill minWidth="0">
                <Container layout="flex" align="center" gap="xs" padding="none" width="100%">
                    <Typography as="span" size="xs" weight="semibold">{model.displayName}</Typography>
                    <Badge size="xxs" color={color}>{label}</Badge>
                    {model.source === 'pool' && <Badge size="xxs" color="tertiary">Pool</Badge>}
                </Container>
                <Typography as="p" size="xxs">{activityText(model, now)}</Typography>
                <Typography as="p" size="xxs" color="muted">{[where, model.name, placeText(model)].filter(Boolean).join(' · ')}</Typography>
            </Container>
            {(model.source !== 'online' || working) && <Button
                size="xs"
                variant="ghost"
                color={working ? 'error' : 'primary'}
                disabled={busy || model.state === 'loading' && model.source !== 'pool'}
                title={model.source === 'online' ? 'Stops the reply it is writing' : working ? 'Stops the reply it is writing, then removes the model from memory' : 'Removes the model from memory. It loads again when a chat uses it.'}
                onClick={() => onRemove(model, working)}
            >
                {model.source === 'online' ? busy ? 'Stopping…' : 'Stop' : busy ? 'Removing…' : working ? 'Stop and remove' : 'Remove'}
            </Button>}
        </Container>
    );
};

const MemoryMeter = ({ label, totalMb, freeMb }) => {
    if (!totalMb) return null;
    const known = freeMb !== null && freeMb !== undefined;
    const used = known ? Math.max(0, totalMb - freeMb) : 0;
    const percent = known ? Math.round((used / totalMb) * 100) : 0;
    return (
        <Container layout="flex-column" gap="xs" padding="none" flexFill minWidth="180px">
            <Container layout="flex" wrap={false} align="center" justify="between" gap="xs" padding="none" width="100%">
                <Typography size="xxs" color="muted">{label}</Typography>
                <Typography size="xxs">{known ? `${sizeText(freeMb)} free of ${sizeText(totalMb)}` : `${sizeText(totalMb)} in all`}</Typography>
            </Container>
            {known && <ProgressBar size="xs" width="100%" value={percent} color={percent >= 90 ? 'error' : percent >= 75 ? 'warning' : 'primary'} aria-label={`${label}: ${percent}% used`} />}
        </Container>
    );
};

// What is in memory on each of the person's computers, kept up to date while it is on screen. With `only`, one computer.
export const MemoryManager = ({ only = null }) => {
    const { success, error: notifyError } = useNotification();
    const [state, setState] = useState(null);
    const [failed, setFailed] = useState(null);
    const [busy, setBusy] = useState([]);
    const [view, setView] = useState('memory');
    const [now, setNow] = useState(() => Date.now());
    const ask = useRef(0);

    const load = useCallback(async () => {
        const turn = ++ask.current;
        try {
            const result = await deviceService.memory();
            if (turn !== ask.current) return;
            // The computers' clocks and this one may differ, so times are kept against the server's.
            setState({ ...result, ahead: result.at - Date.now() });
            setFailed(null);
        } catch (error) {
            // A server without this yet takes the address for a computer's id, or knows no such page.
            const older = [400, 404].includes(error?.response?.status);
            if (turn === ask.current) setFailed(older ? 'The server does not have the memory view yet. It works once the server is updated.' : describeError(error, 'What is in memory could not be read.'));
        }
    }, []);

    useEffect(() => {
        load();
        const poll = setInterval(load, MEMORY_EVERY_MS);
        const tick = setInterval(() => setNow(Date.now()), 1000);
        return () => {
            clearInterval(poll);
            clearInterval(tick);
            ask.current += 1;
        };
    }, [load]);

    const keyOf = (computer, model) => `${computer.id} ${model.source} ${model.name}`;
    const remove = async (computer, model, stop) => {
        const key = keyOf(computer, model);
        setBusy((list) => [...list, key]);
        try {
            if (model.source === 'online') {
                await chatService.stop(model.chat.id);
                return;
            }
            const result = await deviceService.freeMemory(computer.id, model.name, { ...(model.source === 'pool' ? { pooled: true } : {}), ...(stop ? { stop: true } : {}) });
            if (result.removed) success(`${model.displayName} was removed from memory on ${computer.name}.`);
            else notifyError(`${model.displayName} is still in memory on ${computer.name}. Try again in a moment.`);
        } catch (error) {
            notifyError(describeError(error, model.source === 'online' ? 'The reply could not be stopped.' : 'The model could not be removed.'));
        } finally {
            setBusy((list) => list.filter((one) => one !== key));
            load();
        }
    };

    if (!state) return failed ? <Typography size="xs" color="error">{failed}</Typography> : <Loading text="Checking what is in memory…" />;
    const at = now + state.ahead;
    const computers = state.computers.filter((one) => !only || one.id === only);
    const services = only ? [] : (state.online || []).map((service) => ({ ...service, models: service.models.map((model) => ({ ...model, service: service.name })) }));
    const inUse = [...computers, ...services].flatMap((one) => one.models.map((model) => ({ ...model, where: model.source === 'pool' ? `Pool, on ${one.name}` : one.name, key: keyOf(one, model) })));
    const idle = computers.flatMap((computer) => computer.models.filter((model) => model.state === 'idle').map((model) => ({ computer, model })));
    return (
        <Container layout="flex-column" gap="md" padding="none" width="100%" minWidth="0">
            <ButtonGroup size="xs" justify="start" selectable={false}>
                <Button size="xs" selected={view === 'memory'} onClick={() => setView('memory')}>Memory</Button>
                <Button size="xs" selected={view === 'context'} onClick={() => setView('context')}>Context</Button>
            </ButtonGroup>
            {failed && <Typography size="xxs" color="warning">{`${failed} Showing what was last read.`}</Typography>}
            {view === 'context' && (
                <>
                    <Typography as="p" size="xxs" color="muted">How much of what it can read at once each model is using, and on what. Estimates, set right by the model's own count.</Typography>
                    {inUse.length === 0 && <Typography as="p" size="xs" color="muted">No model is in use.</Typography>}
                    {inUse.map((model, index) => (
                        <Fragment key={model.key}>
                            {index > 0 && <Divider />}
                            <ContextUse model={model} now={at} />
                        </Fragment>
                    ))}
                </>
            )}
            {view === 'memory' && <>
            {computers.length === 0 && <Typography size="xs" color="muted">No computer is linked yet. Add one on the Devices page.</Typography>}
            {computers.map((computer, index) => (
                <Fragment key={computer.id}>
                    {index > 0 && <Divider />}
                    <Container layout="flex-column" gap="sm" padding="none" width="100%" minWidth="0">
                        <Container layout="flex" align="center" gap="xs" padding="none" width="100%">
                            <Icon name="FiMonitor" size="xs" />
                            <Typography as="h3" size="sm" weight="semibold">{computer.name}</Typography>
                            {!computer.online && <Badge size="xxs">Offline</Badge>}
                            {computer.paused && <Badge size="xxs" color="warning">Paused</Badge>}
                            {ROLE_BADGES[computer.role] && <Badge size="xxs" color="tertiary">{ROLE_BADGES[computer.role]}</Badge>}
                        </Container>
                        {computer.online && !computer.paused && (
                            <>
                                <Container layout="flex" align="start" gap="md" padding="none" width="100%">
                                    {computer.gpuShared
                                        ? <MemoryMeter label="Memory, shared with graphics" totalMb={computer.memory.totalMb} freeMb={computer.memory.freeMb} />
                                        : (
                                            <>
                                                <MemoryMeter label={computer.gpuName || 'Graphics memory'} totalMb={computer.memory.gpuTotalMb} freeMb={computer.memory.gpuFreeMb} />
                                                <MemoryMeter label="System memory" totalMb={computer.memory.totalMb} freeMb={computer.memory.freeMb} />
                                            </>
                                        )}
                                </Container>
                                {computer.lending && <Typography as="p" size="xxs" color="muted">{`Lending memory to ${computer.lending.main}, which is running ${computer.lending.displayName}.`}</Typography>}
                                {!computer.answered && <Typography as="p" size="xxs" color="warning">Ollama did not answer here, so its models cannot be listed right now.</Typography>}
                                {computer.answered && computer.models.length === 0 && <Typography as="p" size="xs" color="muted">No model is in memory.</Typography>}
                                {computer.models.map((model) => (
                                    <MemoryRow key={keyOf(computer, model)} model={model} now={at} busy={busy.includes(keyOf(computer, model))} onRemove={(one, stop) => remove(computer, one, stop)} />
                                ))}
                            </>
                        )}
                    </Container>
                </Fragment>
            ))}
            {services.map((service) => (
                <Fragment key={service.id}>
                    <Divider />
                    <Container layout="flex-column" gap="sm" padding="none" width="100%" minWidth="0">
                        <Container layout="flex" align="center" gap="xs" padding="none" width="100%">
                            <Icon name="FiCloud" size="xs" />
                            <Typography as="h3" size="sm" weight="semibold">{service.name}</Typography>
                            <Badge size="xxs" color="tertiary">Online</Badge>
                        </Container>
                        {service.models.map((model) => <MemoryRow key={keyOf(service, model)} model={model} now={at} busy={busy.includes(keyOf(service, model))} onRemove={(one, stop) => remove(service, one, stop)} />)}
                    </Container>
                </Fragment>
            ))}
            <Divider />
            <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                <Typography as="p" size="xxs" color="muted">{`An idle model leaves memory after ${state.keepAliveMinutes === 0 ? 'its reply' : `${state.keepAliveMinutes} min`}, a pooled one after ${state.poolIdleMinutes} min.`}</Typography>
                {idle.length > 1 && <Button size="xs" onClick={() => idle.forEach(({ computer, model }) => remove(computer, model, false))}>{`Remove all ${idle.length} idle`}</Button>}
            </Container>
            </>}
        </Container>
    );
};

// Training Lab (Stage 7C): the drawing is the whole page. One room, drawn in 3D with the solidline kit
// (public/figures/solid.js) by the scene in public/training/lab.js, reads left to right in one row: the book, the helper
// model that reads it, the lesson cards, the model as a bench of tinted glass frames, the exam desk. Pointing at a thing opens a small Genie
// beside it saying what it is; a click keeps that Genie there and opens it out into the thing's own form and its raw
// details. The person carries each thing to where it is used and the server does the work for real: the helper writes
// the lessons, the computer trains, the exam asks the model as it was and as it became. The five steps are the Lab
// section's own buttons on the page's left rail; the camera glides only from one step to the next.
const LAB_STAGES = [
    { id: 'materials', label: 'Materials', icon: 'FiBookOpen', hint: 'choose the model and the helper, and give a book' },
    { id: 'lessons', label: 'Lessons', icon: 'FiCopy', hint: 'read the lesson cards and change what is wrong' },
    { id: 'train', label: 'Training', icon: 'FiActivity', hint: 'carry the lesson cards onto the model' },
    { id: 'exam', label: 'Exam', icon: 'FiCheckSquare', hint: 'carry the model onto the exam desk' },
    { id: 'result', label: 'Result', icon: 'FiAward', hint: 'keep it, try it in a chat, or throw it away' }
];
const LAB_LABELS = {
    book: 'Your book', helper: 'Helper model', recipe: 'Exercise', tray: 'Lesson cards', model: 'The model', layer: 'One layer', words: 'Lamp', guess: 'Screen of words',
    mat: 'Working space', exam: 'Exam desk', blank: 'Add a layer', attention: 'Look-back panes', ffn: 'Thinking panes', notes: 'Film', drawer: 'This layer'
};
const LAB_SHOWN = {
    materials: ['book', 'helper', 'recipe', 'tray', 'model'], lessons: ['book', 'helper', 'recipe', 'tray'], train: ['tray', 'model', 'layer', 'words', 'guess', 'mat', 'blank'],
    exam: ['model', 'exam', 'guess'], result: ['model', 'exam', 'tray'], level: ['attention', 'ffn', 'notes', 'drawer']
};
// The thing a step is about: its Genie is open when the step is.
const LAB_FIRST = { lessons: 'tray', train: 'cabinet', exam: 'exam', result: 'cabinet' };
// The quick buttons along the top: each flies the camera to one island; the islands stay where the step put them.
const LAB_VISITS = [['room', 'Everything', 'FiMaximize'], ['book', 'Book', 'FiBookOpen'], ['helper', 'Helper', 'FiCpu'], ['tray', 'Lessons', 'FiCopy'], ['model', 'Model', 'FiLayers'], ['exam', 'Exam', 'FiCheckSquare'], ['blank', 'Spare frame', 'FiPlusSquare']];
const LAB_LINKS = ['book-helper', 'helper-tray', 'tray-model', 'model-exam', 'spare-model'];
const LAB_DROPS = { 'cards:model': 'Drop to train on these lessons', 'model:exam': 'Drop to sit the exam, before and after' };
const LAB_MATRICES = {
    query: 'Turns each word into a question: what am I looking for?', key: 'Gives each earlier word a label the questions are matched against.',
    value: 'What an earlier word hands over when it is picked.', out: 'Mixes what the heads gathered back into the word.',
    gate: 'Decides how much of each feature gets through.', up: 'Spreads the word over many features, where facts are looked up.', down: 'Folds the features back into the word.'
};
const LAB_PANES = { query: 'Query', key: 'Key', value: 'Value', out: 'Out', gate: 'Gate', up: 'Up', down: 'Down' };
const LAB_BOOKS = '.pdf,.docx,.txt,.md,.markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown';
const LAB_EMPTY = { model: '', params: 494032768, blocks: 24, width: 896, ffn: 4864, heads: 14, kv: 2, ctx: 32768 };
const LAB_STYLE = `
[data-lab="stage"]{position:fixed;inset:0;z-index:1}
[data-lab="stage"] [data-solid]{aspect-ratio:auto;width:100%;height:100%;margin:0}
[data-lab="stage"] [data-solid]>svg{display:block;width:100%;height:100%}
[data-lab="labels"],[data-lab="float"]{position:fixed;inset:0;z-index:2;pointer-events:none;overflow:hidden}
[data-lab="float"]{z-index:4}
[data-lab="label"],[data-lab="drop"],[data-lab="at"]{position:absolute;left:0;top:0;white-space:nowrap;will-change:transform}
[data-lab="at"]{width:0;height:0}
[data-lab="label"]{font-size:11px;line-height:1;padding:3px 6px;border-radius:999px;color:var(--text-muted);background:color-mix(in srgb,var(--background-color) 82%,transparent);border:1px solid var(--border-color)}
[data-lab="label"][data-off],[data-lab="drop"][data-off]{display:none}
[data-lab="label"][data-state="now"]{color:var(--primary-color);border-color:var(--primary-color)}
[data-lab="label"][data-state="done"]{color:var(--success-color);border-color:var(--success-color)}
[data-lab="label"][data-state="warn"]{color:var(--warning-color);border-color:var(--warning-color)}
[data-lab="label"][data-state="err"]{color:var(--error-color);border-color:var(--error-color)}
[data-lab="label"][data-state="wait"]{opacity:.7}
[data-lab="drop"]{font-size:12px;line-height:1.2;padding:5px 9px;border-radius:999px;color:var(--background-color);background:var(--primary-color)}
[data-lab="drop"][data-over]{background:var(--success-color)}
[data-lab-hint]{pointer-events:none}
[data-lab="links"]{position:fixed;inset:0;z-index:0;pointer-events:none;width:100%;height:100%;overflow:visible}
[data-lab="links"] path{fill:none;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
[data-lab="links"] [data-state="wait"],[data-lab="links"] [data-state="off"]{stroke:var(--text-muted);opacity:.45;stroke-dasharray:3 5}
[data-lab="links"] [data-state="off"]{opacity:.25}
[data-lab="links"] [data-state="next"]{stroke:var(--primary-color);stroke-dasharray:6 6;animation:lab-flow 1.4s linear infinite}
[data-lab="links"] [data-state="run"]{stroke:var(--primary-color);stroke-width:2.2;stroke-dasharray:7 5;animation:lab-flow .8s linear infinite}
[data-lab="links"] [data-state="done"]{stroke:var(--success-color)}
[data-lab="links"] [data-state="err"]{stroke:var(--error-color)}
@keyframes lab-flow{to{stroke-dashoffset:-12}}
@media (prefers-reduced-motion:reduce){[data-lab="links"] [data-state="run"],[data-lab="links"] [data-state="next"]{animation:none}}
[data-lab="visit"]{position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:3;max-width:calc(100vw - 140px)}
@media (max-width:760px){[data-lab="label"]{font-size:10px;padding:2px 5px}}`;
// Why a downloaded model cannot be trained on a computer, in a few words for its line in the list.
const LAB_CANNOT = { card: 'graphics card too small', memory: 'not enough memory', place: 'not enough disk space', terms: 'needs your Hugging Face key', kind: 'not a chat model', origin: 'its original was not found', other: 'see why below' };
const labCount = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} B` : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} M` : n >= 1e4 ? `${Math.round(n / 1e3)} K` : Math.round(n).toLocaleString());
const labShape = (rows, cols) => `${rows.toLocaleString()} × ${cols.toLocaleString()}`;
const labBytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} bytes`);
// What a training with these settings added: an adapter (LoRA) of size r beside each matrix it reaches, two thin
// matrices of r × columns and rows × r. The usual run reaches attention's query and value; "every layer" reaches all seven.
const labAdapter = (shape, settings) => {
    if (!shape || !settings?.r) return null;
    const w = shape.width, kv = (w / shape.heads) * shape.kv, r = settings.r, every = settings.parts === 'all';
    const sizes = { query: [w, w], key: [kv, w], value: [kv, w], out: [w, w], gate: [shape.ffn, w], up: [shape.ffn, w], down: [w, shape.ffn] };
    const reached = every ? Object.keys(sizes) : ['query', 'value'];
    const of = (names) => names.filter((name) => reached.includes(name)).reduce((sum, name) => sum + r * (sizes[name][0] + sizes[name][1]), 0);
    const attention = of(['query', 'key', 'value', 'out']), feedForward = of(['gate', 'up', 'down']) * (shape.experts || 1);
    return { r, reached, every, attention, feedForward, layer: attention + feedForward, all: (attention + feedForward) * shape.blocks, share: attention / (attention + feedForward) };
};
// What a thing in the room is, in plain words, with the model's own names and numbers.
const labSay = (p, { adapter, lab, book, helper, tests, exercise, side }) => {
    switch (p.kind) {
        case 'cabinet': return { title: p.model || 'The model', simplified: true, lines: [p.model ? `The model to train, as frames of tinted glass. This bench holds layers ${p.layers[0]} to ${p.layers[1]} of ${p.of}.` : 'The model to train. None is chosen yet: this is only an example.', 'Your words become light at the lamp, shine through every frame in order, and land on the screen as the next word. Training re-tints the glass until the light lands right.', 'A bench only holds eighteen frames, so the room fits. It is nothing in the model.'] };
        case 'drawer': return {
            title: `Layer ${p.layer} of ${p.of}`,
            lines: [`One layer: a frame of glass panes the light passes through, one of ${p.of} in order.`, `Its look-back panes hold ${labCount(p.attention)} numbers, its thinking panes ${labCount(p.feedForward)}${p.experts ? ` in ${p.experts} experts` : ''}. Every tile is one number, tinted by whether it is above or below zero and by how large it is.`,
                adapter && `Training laid film of ${labCount(adapter.layer)} numbers on its glass. Its own ${labCount(p.attention + p.feedForward)} stayed as they were.`]
        };
        case 'folder': return p.part === 'attention'
            ? { title: `Look-back panes · layer ${p.layer}`, lines: ['Attention. Four panes that look back over the words so far and decide which of them matter for the next word: query asks what each word is looking for, key labels every earlier word, value is what a picked word hands over, and out mixes what was gathered back in.', `${p.heads} heads look at once. ${labCount(p.params)} numbers. Point at a pane for what it does.`, adapter && (adapter.attention ? `Film on them: ${labCount(adapter.attention)} numbers that learned.` : 'This training laid no film here.')] }
            : { title: `Thinking panes · layer ${p.layer}${p.expert !== undefined ? ` · expert ${p.expert + 1}` : ''}`, lines: ['Feed-forward. Three large panes where most of what the model knows is kept: gate decides what gets through, up spreads each word over thousands of features where facts are looked up, and down folds them back into the word.', `${labCount(p.params)} numbers. Point at a pane for what it does.`, adapter && (adapter.feedForward ? `Film on them: ${labCount(adapter.feedForward)} numbers that learned.` : 'This training laid no film here: it reached the look-back panes only.')] };
        case 'file': return { title: `${LAB_PANES[p.name] || p.name} pane · ${p.tensor}`, simplified: true, lines: [LAB_MATRICES[p.name], `A weight matrix of ${labShape(p.rows, p.cols)} numbers, ${labCount(p.params)} in all. Every tile is one number: tinted toward the primary colour when it is above zero and the secondary colour when below, stronger the larger it is, clear near zero. Drawn to its real shape, with far fewer tiles.`, adapter && (adapter.reached.includes(p.name) ? `Film: two thin strips, ${labShape(adapter.r, p.cols)} across the top and ${labShape(p.rows, adapter.r)} down the side. Only they learned; the glass under them is untouched.` : 'No film: this training left it alone.')] };
        case 'words': return { title: 'Lamp', lines: [`${p.tensor}: the token embedding table. It turns each word into light.`, `${p.vocab ? `Each of ${p.vocab.toLocaleString()} word pieces` : 'Each word piece'} has ${p.width.toLocaleString()} numbers.`] };
        case 'guess': return { title: 'Screen of words', lines: [`The output head (${p.tensor}). Where the light lands is the model's next word.`, 'In some models it is the same table as the lamp.'] };
        case 'desk': return { title: 'Working space', simplified: true, lines: [`${p.ctx.toLocaleString()} tokens read at once: the context.`, 'Each line is a doubling.'] };
        case 'book': return { title: 'Your book', lines: [book.chars ? `${book.name || 'A file'}: ${book.chars.toLocaleString()} characters, read in ${book.passages} ${book.passages === 1 ? 'passage' : 'passages'}.` : 'A book or notes you give as a file. The helper reads it to write lessons.'] };
        case 'helper': return { title: 'Helper model', simplified: true, lines: [helper ? `${helper} writes every lesson card${exercise ? `, following the exercise "${exercise.name}"` : ''}.` : 'An open model of yours that writes every lesson card. None is chosen yet.'] };
        case 'tray': return { title: 'Lesson cards', simplified: true, lines: [lab?.lessons.length ? `${lab.teach} to learn from, ${lab.held} kept for the exam.` : 'None written yet. Each card is one question and its answer, written by the helper.', 'A card in the stack stands for several. Its mark is its exercise.'] };
        case 'exam': return { title: 'Exam desk', lines: [tests.length ? `Showing ${side} training. Drag the handle to compare.` : 'The same questions, before and after training.'] };
        case 'bead': return p.test ? { title: p.test.name, lines: [`${p.test.before}% before, ${p.test.after}% after.`, p.test.about] } : { title: 'Exam desk', lines: [] };
        case 'blank': return { title: 'A spare frame', lines: ['New layers of glass that learn, instead of film on the old glass. The model grows by every frame added. Click to choose how many.'] };
        default: return { title: '', lines: [] };
    }
};
// The raw details of a thing, as rows of name and value.
const labMeta = (p, { adapter, lab, book, shape, chosen, kind, helperOf, exercise, tests, job }) => {
    switch (p.kind) {
        case 'book': return book.chars ? [['file', book.name || 'unnamed'], ['type', (book.name.match(/\.([a-z0-9]+)$/i)?.[1] || 'text').toLowerCase()], ['size', book.bytes ? labBytes(book.bytes) : null], ['text', `${book.chars.toLocaleString()} characters`],
            book.whole > book.chars ? ['cut from', `${book.whole.toLocaleString()} characters`] : null, ['passages', `${book.passages}, up to 1,800 characters each`]] : [['file', 'none']];
        case 'helper': return [['model', helperOf?.name || 'none'], ['runs on', helperOf?.where], ['parameters', helperOf?.parameterSize], ['quantisation', helperOf?.quantization], ['context', helperOf?.contextLength ? `${helperOf.contextLength.toLocaleString()} tokens` : null],
            ['exercise', exercise?.id], ['reads', exercise ? (exercise.needs === 'book' ? 'the book, passage by passage' : 'no book') : null], ['writes', '5 cards a turn, 1 kept for the exam']];
        case 'cabinet': return shape.model ? [['model', shape.model], ['original', chosen?.source], ['parameters', shape.params.toLocaleString()], ['quantisation', chosen?.quantization], ['file', chosen?.sizeMb ? labBytes(chosen.sizeMb * 1048576) : null], ['layers', shape.blocks],
            ['width', shape.width.toLocaleString()], ['heads', `${shape.heads} (${shape.kv} key/value)`], ['feed-forward', shape.ffn.toLocaleString()], ['context', `${shape.ctx.toLocaleString()} tokens`], shape.vocab ? ['vocabulary', shape.vocab.toLocaleString()] : null,
            lab ? ['new name', lab.name] : null, ['kind', kind], job ? ['training', job.status] : null, adapter ? ['adapter', `r ${adapter.r}, ${labCount(adapter.all)} numbers`] : null] : [['model', 'none chosen']];
        case 'drawer': case 'folder': return p.files.map((file) => [file.tensor, labShape(file.rows, file.cols)]);
        case 'file': return [['tensor', p.tensor], ['shape', labShape(p.rows, p.cols)], ['numbers', p.params.toLocaleString()], ['layer', p.layer], ['part', p.part === 'ffn' ? 'feed-forward' : 'attention'],
            ...(adapter?.reached.includes(p.name) ? [['lora_A', labShape(adapter.r, p.cols)], ['lora_B', labShape(p.rows, adapter.r)]] : [])];
        case 'words': return [['tensor', p.tensor], ['shape', p.vocab ? labShape(p.vocab, p.width) : `vocabulary × ${p.width.toLocaleString()}`], ['numbers', Math.round(p.params).toLocaleString()]];
        case 'guess': return [['tensor', p.tensor], ['shape', p.vocab ? labShape(p.vocab, p.width) : `vocabulary × ${p.width.toLocaleString()}`]];
        case 'desk': return [['context', `${p.ctx.toLocaleString()} tokens`]];
        case 'tray': return [['cards', lab?.lessons.length || 0], ['to learn', lab?.teach || 0], ['held back', lab?.held || 0], ...Object.entries(lab?.counts || {}).map(([id, count]) => [id, `${count} cards`])];
        case 'exam': return tests.map((test) => [test.id, `${test.before}% → ${test.after}% (${test.right.after} of ${test.of})`]);
        case 'bead': return p.test ? [['test', p.test.id], ['before', `${p.test.before}% (${p.test.right.before} of ${p.test.of})`], ['after', `${p.test.after}% (${p.test.right.after} of ${p.test.of})`]] : [];
        default: return [];
    }
};
const LabSay = ({ say, onClose }) => (
    <Container layout="flex-column" gap="xs" padding="none" width="100%" minWidth="0">
        <Container layout="flex" align="center" gap="xs" padding="none" width="100%" wrap={false}>
            <Container layout="flex" align="center" gap="xs" padding="none" flexFill minWidth="0">
                <Typography size="xs" weight="semibold">{say.title}</Typography>
                {say.simplified && <Badge size="xxs" color="tertiary" title="Drawn simpler than it is">Simplified</Badge>}
                {say.soon && <Badge size="xxs" color="warning">Not yet</Badge>}
            </Container>
            {onClose && <Button size="xxs" flat round title="Close" aria-label="Close" onClick={onClose}><Icon name="FiX" size="xs" /></Button>}
        </Container>
        {say.soon && <Typography as="p" size="xxs" color="muted">{say.soon}</Typography>}
        {say.lines.filter(Boolean).map((line) => <Typography key={line} as="p" size="xxs">{line}</Typography>)}
    </Container>
);
const LabMeta = ({ rows, wide = false }) => {
    const shown = rows.filter((row) => row && row[1] !== null && row[1] !== undefined && row[1] !== '');
    if (!shown.length) return null;
    return (
        <Container layout="flex-column" gap="none" padding="xs" width="100%" backgroundColor="surface-alt" aria-label="Raw details">
            {shown.map(([name, value]) => (
                <Container key={name} layout="flex" align="start" gap="sm" padding="none" width="100%" wrap={false}>
                    <Container padding="none" width={wide ? '190px' : '96px'} minWidth={wide ? '190px' : '96px'}><Typography size="xxs" font="monospace" color="muted">{name}</Typography></Container>
                    <Container padding="none" flexFill minWidth="0"><Typography size="xxs" font="monospace">{String(value)}</Typography></Container>
                </Container>
            ))}
        </Container>
    );
};

// The scene is plain figure code: the Hairline kernel and the solidline kit are loaded once, the scene is evaluated with
// them and mounted into the stage, and what the person does in it comes back as callbacks.
const labSources = new Map();
const labSource = (path) => {
    if (!labSources.has(path)) {
        const request = fetch(path, { cache: 'no-cache' }).then((reply) => {
            if (!reply.ok) throw new Error('missing');
            return reply.text();
        });
        labSources.set(path, request);
        request.catch(() => labSources.delete(path));
    }
    return labSources.get(path);
};
let labKit = null;
const loadLabKit = (HL) => {
    if (!labKit) labKit = labSource('/figures/solid.js').then((code) => new Function(`${code}\nreturn SolidKit;`)()(HL));
    return labKit;
};
const useLabStyle = () => useEffect(() => {
    if (document.querySelector('style[data-lab-style]')) return;
    const style = document.createElement('style');
    style.setAttribute('data-lab-style', '');
    style.textContent = LAB_STYLE;
    document.head.appendChild(style);
}, []);

// Where a Genie of this size goes for a thing drawn in this screen box: under it, else beside it, always on screen.
// The answer is the point a Genie hangs from, which opens away from the nearest corner of the window.
const labPlace = (box, width, height) => {
    const vw = window.innerWidth, vh = window.innerHeight, pad = 12, [x0, y0, x1, y1] = box;
    const within = (x) => Math.max(pad, Math.min(vw - pad - width, x));
    let x = within((x0 + x1) / 2 - width / 2), y = y1 + 10;
    if (y + height > vh - pad) {
        if (x1 + 14 + width <= vw - pad) { x = x1 + 14; y = y0; }
        else if (x0 - 14 - width >= pad) { x = x0 - 14 - width; y = y0; }
        else y = vh - pad - height;
    }
    y = Math.max(pad + 8, Math.min(vh - pad - height, y));
    return [Math.round(x < vw / 2 ? x : x + width), Math.round(y - 8 < vh / 2 ? y - 8 : y + height + 8)];
};

// Any open model, not only those already on the computer: Ollama's library and Hugging Face are searched, and one that is
// not on the computer is downloaded there first. Once it is, it joins the list above with whether it can be trained.
const LabFind = ({ computer, where, onDone }) => {
    const [words, setWords] = useState('');
    const [found, setFound] = useState(null);
    const [busy, setBusy] = useState(false);
    const [started, setStarted] = useState({});
    const search = async () => {
        if (!words.trim()) return;
        if (!computer) { setFound({ problem: 'Searching and downloading need one of your computers, linked through the desktop app.' }); return; }
        setBusy(true);
        try {
            const answer = await modelService.getDeviceCatalogue(computer, { q: words.trim(), size: 8 });
            setFound((answer.models || []).filter((one) => !one.cloudOnly).slice(0, 8));
        } catch (error) {
            setFound({ problem: describeError(error, 'The search could not be done just now.') });
        } finally { setBusy(false); }
    };
    const get = async (model) => {
        setStarted((now) => ({ ...now, [model.tag]: 'starting' }));
        try {
            let name = model.tag;
            if (model.source === 'huggingface') {
                const files = await modelService.hubFiles(model.tag.replace(/^hf\.co\//, ''), computer);
                const fits = (files.quants || []).filter((one) => one.fit?.fits !== false);
                const best = fits.find((one) => /q4_k_m/i.test(one.quant)) || fits[fits.length - 1];
                if (!best) throw new Error(`No download size of ${model.name} fits ${where}.`);
                name = best.name;
            }
            await modelService.startDownload(name, computer);
            setStarted((now) => ({ ...now, [model.tag]: 'downloading' }));
        } catch (error) {
            setStarted((now) => ({ ...now, [model.tag]: describeError(error, error.message || 'The download could not be started.') }));
        }
    };
    const list = Array.isArray(found) ? found : [];
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%">
            <Container layout="flex" align="end" gap="xs" padding="none" width="100%" wrap={false}>
                <Container padding="none" flexFill minWidth="0">
                    <Input size="sm" label="Find any open model" placeholder="Llama, Qwen, Gemma, a maker or a name" value={words} width="100%"
                        onChange={(value) => setWords(value?.target ? value.target.value : value)} onKeyDown={(event) => { if (event.key === 'Enter') search(); }} />
                </Container>
                <Button size="sm" disabled={busy || !words.trim()} onClick={search}><Icon name="FiSearch" size="xs" />{busy ? 'Searching' : 'Search'}</Button>
            </Container>
            {found?.problem && <Typography size="xxs" color="error">{found.problem}</Typography>}
            {Array.isArray(found) && list.length === 0 && <Typography size="xxs" color="muted">Nothing found by those words. Try a family name such as qwen or llama.</Typography>}
            {list.map((model) => {
                const state = started[model.tag];
                const action = model.installed ? <Badge size="xxs" color="success">On {where}</Badge>
                    : state === 'downloading' ? <Badge size="xxs" color="primary">Downloading</Badge>
                        : !model.fit?.fits ? <Badge size="xxs" color="warning">Too large for {where}</Badge>
                            : model.fitsDisk === false ? <Badge size="xxs" color="warning">Not enough disk</Badge>
                                : <Button size="xxs" disabled={state === 'starting'} onClick={() => get(model)}><Icon name="FiDownload" size="xs" />Download</Button>;
                return (
                    <Container key={model.tag} layout="flex" align="center" justify="between" gap="xs" padding="none" width="100%" wrap={false}>
                        <Container layout="flex-column" padding="none" minWidth="0" flexFill>
                            <Typography size="xs" weight="semibold" truncate>{model.name}</Typography>
                            <Typography size="xxs" color="muted" truncate>{[model.parameters ? `${model.parameters}B` : null, model.sizeMb ? `${(model.sizeMb / 1024).toFixed(1)} GB` : null, model.source === 'huggingface' ? 'Hugging Face' : 'Ollama'].filter(Boolean).join(' · ')}</Typography>
                            {state && !['starting', 'downloading'].includes(state) && <Typography size="xxs" color="error">{state}</Typography>}
                        </Container>
                        {action}
                    </Container>
                );
            })}
            {Object.values(started).includes('downloading') && (
                <Container layout="flex" align="center" justify="between" gap="xs" padding="none" width="100%">
                    <Typography size="xxs" color="muted">It joins the list above once it is downloaded, with whether it can be trained here.</Typography>
                    <Button size="xxs" flat onClick={onDone}><Icon name="FiRefreshCw" size="xs" />Read the list again</Button>
                </Container>
            )}
        </Container>
    );
};
// The room, its labels, and the two Genies: one beside the thing pointed at or chosen, and one more for a thing pointed
// at while another is chosen. Labels are the page's own text, put where the scene says each thing is.
const LabScene = ({ data, stage, level, first, labels, drops, panel, hint, calls, figure }) => {
    const host = useRef(null);
    const marks = useRef(null);
    const links = useRef(null);
    const drop = useRef(null);
    const panelAt = useRef(null);
    const hintAt = useRef(null);
    const live = useRef({});
    const [failed, setFailed] = useState(false);
    const [dragging, setDragging] = useState(null);
    const [seen, setSeen] = useState({ panel: false, hint: false });
    live.current = { ...calls, data, stage, level, first, dragging, drops, panel, hint };
    const place = useCallback(() => {
        const now = live.current, shown = now.level ? LAB_SHOWN.level : LAB_SHOWN[now.stage] || [];
        const at = Object.fromEntries((figure.current?.anchors() || []).map((one) => [one.id, one]));
        for (const node of marks.current?.children || []) {
            const one = at[node.dataset.id], on = Boolean(one?.on) && shown.includes(node.dataset.id) && !now.dragging;
            node.toggleAttribute('data-off', !on);
            if (on) node.style.transform = `translate(${Math.round(one.x)}px, ${Math.round(one.y)}px) translate(-50%, -130%)`;
        }
        for (const one of figure.current?.links?.() || []) {
            const g = links.current?.querySelector(`[data-link="${one.id}"]`), p = one.pts;
            if (!g || p.length < 2) continue;
            g.firstChild.setAttribute('d', `M${p.map((q) => q.join(' ')).join('L')}`);
            g.toggleAttribute('display', false);
            if (now.level) g.setAttribute('display', 'none');
        }
        const target = now.dragging && (now.dragging.over || now.dragging.targets[0]), to = at[{ helper: 'helper', model: 'model', exam: 'exam' }[target]];
        if (drop.current) {
            drop.current.toggleAttribute('data-off', !to);
            if (to) drop.current.style.transform = `translate(${Math.round(to.x)}px, ${Math.round(to.y)}px) translate(-50%, -150%)`;
        }
        // Each Genie hangs from a point this puts beside its thing; a Genie reads its place again when the page scrolls.
        let moved = false;
        const next = { panel: false, hint: false };
        for (const [name, node, box] of [['panel', panelAt.current, now.panel && (now.panel.pinned ? at.sel : at.hov)], ['hint', hintAt.current, now.hint && at.hov]]) {
            if (!node || !box) continue;
            const genie = document.querySelector(`[data-lab-genie="${name}"]`);
            const [x, y] = labPlace(box.box, genie?.offsetWidth || 280, genie?.offsetHeight || 120);
            next[name] = true;
            if (node.dataset.at === `${x},${y}`) continue;
            node.dataset.at = `${x},${y}`;
            node.style.transform = `translate(${x}px, ${y}px)`;
            moved = true;
        }
        setSeen((was) => (was.panel === next.panel && was.hint === next.hint ? was : next));
        if (moved) window.dispatchEvent(new Event('scroll'));
    }, [figure]);
    useEffect(() => {
        let alive = true;
        loadHairline()
            .then((HL) => Promise.all([HL, loadLabKit(HL), labSource('/training/lab.js')]))
            .then(([HL, S, code]) => {
                if (!alive || !host.current) return;
                const mount = new Function('HL', 'S', `${code}\nreturn mount;`)(HL, S);
                figure.current = mount({ HL, S, host: host.current, data: { ...live.current.data, stage: live.current.stage }, on: {
                    pick: (value) => live.current.onPick(value),
                    hover: (value) => live.current.onHover(value),
                    change: (value) => live.current.onChange(value),
                    drag: (value) => setDragging(value),
                    drop: (value) => live.current.onDrop(value),
                    accepts: (what) => live.current.accepts(what),
                    frame: () => place()
                } });
                figure.current.select(live.current.first);
                place();
            })
            .catch(() => { if (alive) setFailed(true); });
        return () => {
            alive = false;
            if (figure.current) figure.current.destroy();
            figure.current = null;
        };
        // The scene is mounted once; later changes of the data go through update below.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => { if (figure.current) figure.current.update({ ...data, stage }); }, [data, figure]);
    // A step glides the camera to its part of the room and opens the Genie of the thing it is about.
    useEffect(() => {
        if (!figure.current) return;
        figure.current.stage(stage);
        figure.current.select(live.current.first);
    }, [stage, figure]);
    useEffect(() => { place(); });
    // A Genie that changes size is put again, since where it goes depends on its size.
    useEffect(() => {
        const sizes = new ResizeObserver(() => place());
        for (const genie of document.querySelectorAll('[data-lab-genie]')) sizes.observe(genie);
        return () => sizes.disconnect();
    }, [place]);
    const into = dragging && (dragging.over || dragging.targets[0]);
    const wide = 'min(360px, calc(100vw - 24px))';
    return (
        <>
            <svg data-lab="links" ref={links} aria-hidden="true">
                {LAB_LINKS.map((id) => <g key={id} data-link={id}><path data-state={data.linkStates?.[id] || 'wait'} /></g>)}
            </svg>
            <div data-lab="stage">{failed ? <Typography size="xs" color="muted">The drawing could not be loaded.</Typography> : <div ref={host} />}</div>
            <div data-lab="labels" ref={marks} aria-hidden="true">
                {Object.entries(labels).map(([id, text]) => <span key={id} data-lab="label" data-id={id} data-off="" data-state={data.labelStates?.[id] || undefined}>{text}</span>)}
            </div>
            <Container data-lab="visit" layout="flex" align="center" gap="xxs" padding="none" wrap>
                {LAB_VISITS.map(([id, label, icon]) => <Button key={id} size="xs" title={`Go to ${label.toLowerCase()}`} onClick={() => figure.current?.visit(id)}><Icon name={icon} size="xs" />{label}</Button>)}
            </Container>
            <div data-lab="float">
                <span ref={drop} data-lab="drop" data-off="" {...(dragging?.over ? { 'data-over': '' } : {})} role="status">{into ? drops[`${dragging.what}:${into}`] || '' : ''}</span>
                <span ref={panelAt} data-lab="at" />
                <span ref={hintAt} data-lab="at" />
            </div>
            <Genie visible={Boolean(panel) && seen.panel && !dragging} triggerRef={panelAt} role="group" ariaLabel={panel?.title || 'About this part of the Lab'} padding="md" gap="sm" layout="flex-column" width={panel?.pinned ? wide : '260px'} maxHeight="40vh"
                resizable={false} closeOnClickOutside={false} closeOnEscape={Boolean(panel?.pinned)} onClose={calls.onClose} data-lab-genie="panel" {...(panel?.pinned ? {} : { 'data-lab-hint': '' })}>
                {panel?.content}
            </Genie>
            <Genie visible={Boolean(hint) && seen.hint && !dragging} triggerRef={hintAt} role="tooltip" padding="md" width="260px" resizable={false} closeOnClickOutside={false} closeOnEscape={false} data-lab-genie="hint" data-lab-hint="">
                {hint?.content}
            </Genie>
        </>
    );
};

// The Lab's room as a picture for another page: the same drawing with sample numbers, walking through the five steps
// by itself. It takes no pointer, so the page under it scrolls as usual.
const LAB_PREVIEW_STYLE = `
[data-lab="preview"]{position:relative;width:100%;pointer-events:none;overflow:hidden}
[data-lab="preview"]>[data-lab="room"]{position:absolute;inset:0}
[data-lab="preview"] [data-solid]{aspect-ratio:auto;width:100%;height:100%;margin:0}
[data-lab="preview"] [data-solid]>svg{display:block;width:100%;height:100%}
[data-lab="preview"]>[data-lab="marks"]{position:absolute;inset:0}`;
const LAB_PREVIEW_STEPS = [
    { stage: 'materials', states: { book: 'now', helper: 'now', tray: 'wait', model: 'wait', exam: 'wait' }, marks: [], lessons: 0 },
    { stage: 'lessons', states: { book: 'done', helper: 'now', tray: 'now', model: 'wait', exam: 'wait' }, writing: true, marks: [0, 0, 1, 0, 2, 0, 1, 0], lessons: 40 },
    { stage: 'train', states: { book: 'done', helper: 'done', tray: 'done', model: 'now', exam: 'wait' }, marks: [0, 0, 1, 0, 2, 0, 1, 0, 0, 2, 1, 0], lessons: 60 },
    { stage: 'exam', states: { book: 'done', helper: 'done', tray: 'done', model: 'done', exam: 'now' }, marks: [0, 0, 1, 0, 2, 0, 1, 0, 0, 2, 1, 0], lessons: 60, trained: true },
    { stage: 'result', states: { book: 'done', helper: 'done', tray: 'done', model: 'done', exam: 'done' }, marks: [0, 0, 1, 0, 2, 0, 1, 0, 0, 2, 1, 0], lessons: 60, trained: true }
];
const LAB_PREVIEW_EXERCISES = [{ id: 'book', name: 'Know this book', teaches: 'facts' }, { id: 'direct', name: 'Answer first', teaches: 'habits' }, { id: 'voice', name: 'Your voice', teaches: 'habits' }];
const labPreviewData = (step) => ({
    ...LAB_EMPTY, model: 'qwen2.5:0.5b', exercises: LAB_PREVIEW_EXERCISES, exercise: 'book', helper: { model: 'gemma3:12b' }, book: true,
    writing: Boolean(step.writing), marks: step.marks, lessons: step.lessons, states: { blank: 'wait', ...step.states },
    notes: step.trained ? { attention: 0.3 } : null,
    exam: { tests: step.trained ? [{ name: 'The book', before: 2, after: 9 }, { name: 'What it knew', before: 14, after: 14 }] : [] },
    stage: step.stage, inset: { l: 0, t: 0, r: 0, b: 0 }, insetLevel: { l: 0, t: 0, r: 0, b: 0 }
});
export const LabPreview = ({ height = '60svh', playing = true }) => {
    const host = useRef(null);
    const marks = useRef(null);
    const figure = useRef(null);
    const at = useRef(0);
    const [step, setStep] = useState(0);
    const [failed, setFailed] = useState(false);
    at.current = step;
    useEffect(() => {
        if (document.querySelector('style[data-lab-preview-style]')) return;
        const style = document.createElement('style');
        style.setAttribute('data-lab-preview-style', '');
        style.textContent = LAB_STYLE.replace(/\[data-lab="(stage|labels|float)"\][^{]*\{[^}]*\}/g, '') + LAB_PREVIEW_STYLE;
        document.head.appendChild(style);
    }, []);
    const place = useCallback(() => {
        const shown = LAB_SHOWN[LAB_PREVIEW_STEPS[at.current].stage] || [];
        const where = Object.fromEntries((figure.current?.anchors() || []).map((one) => [one.id, one]));
        for (const node of marks.current?.children || []) {
            const one = where[node.dataset.id], on = Boolean(one?.on) && shown.includes(node.dataset.id);
            node.toggleAttribute('data-off', !on);
            if (on) node.style.transform = `translate(${Math.round(one.x)}px, ${Math.round(one.y)}px) translate(-50%, -130%)`;
        }
    }, []);
    useEffect(() => {
        let alive = true;
        // The kernel's public copy (the library's own file), so the picture also draws for a visitor who is not signed in.
        labSource('/figures/kernel.js').then((kernel) => new Function(`${kernel}\nreturn HL;`)())
            .then((HL) => Promise.all([HL, loadLabKit(HL), labSource('/training/lab.js')]))
            .then(([HL, S, code]) => {
                if (!alive || !host.current) return;
                const mount = new Function('HL', 'S', `${code}\nreturn mount;`)(HL, S);
                figure.current = mount({ HL, S, host: host.current, data: labPreviewData(LAB_PREVIEW_STEPS[at.current]), on: { accepts: () => [], frame: () => place() } });
                place();
            })
            .catch(() => { if (alive) setFailed(true); });
        return () => {
            alive = false;
            if (figure.current) figure.current.destroy();
            figure.current = null;
        };
    }, [place]);
    useEffect(() => {
        if (!figure.current) return;
        figure.current.update(labPreviewData(LAB_PREVIEW_STEPS[step]));
        figure.current.stage(LAB_PREVIEW_STEPS[step].stage);
        place();
    }, [step, place]);
    // It plays by itself until a step is chosen or it is paused; choosing a step starts the wait again from that step.
    const [paused, setPaused] = useState(() => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
    useEffect(() => {
        if (!playing || paused) return undefined;
        const timer = setTimeout(() => setStep((now) => (now + 1) % LAB_PREVIEW_STEPS.length), 4200);
        return () => clearTimeout(timer);
    }, [playing, paused, step]);
    const labels = { ...LAB_LABELS, book: 'Your book', helper: 'Helper model', recipe: 'Know this book', tray: `${LAB_PREVIEW_STEPS[step].lessons} lesson cards`, model: 'qwen2.5:0.5b' };
    return (
        <Container layout="flex-column" gap="sm" padding="none" width="100%" wrap={false}>
            <div data-lab="preview" style={{ height }} role="img" aria-label="The Training Lab: a book, a helper model that writes lesson cards, the model as a bench of tinted glass frames, and an exam desk">
                <div data-lab="room">{failed ? <Typography size="xs" color="muted">The drawing could not be loaded.</Typography> : <div ref={host} />}</div>
                <div data-lab="marks" ref={marks} aria-hidden="true">
                    {Object.entries(labels).map(([id, text]) => <span key={id} data-lab="label" data-id={id} data-off="" data-state={LAB_PREVIEW_STEPS[step].states[id] || undefined}>{text}</span>)}
                </div>
            </div>
            <Container layout="flex" align="center" gap="sm" padding="none" width="100%">
                <Button size="xs" title={paused ? 'Play' : 'Pause'} aria-label={paused ? 'Play' : 'Pause'} onClick={() => setPaused(!paused)}><Icon name={paused ? 'FiPlay' : 'FiPause'} /></Button>
                <ButtonGroup size="xs" justify="start">
                    {LAB_STAGES.map((one, index) => (
                        <Button key={one.id} size="xs" selected={index === step} title={one.hint} onClick={() => setStep(index)}><Icon name={one.icon} />{one.label}</Button>
                    ))}
                </ButtonGroup>
            </Container>
        </Container>
    );
};

// One lesson card, as the person reads it; its pencil opens the two fields to change it.
// What the chosen helper's own licence says about training another model on its answers, read from the licence itself.
const LabHelperTerms = ({ device, model }) => {
    const [terms, setTerms] = useState(null);
    useEffect(() => {
        setTerms(null);
        if (!device || !model) return undefined;
        let current = true;
        labService.helperTerms(device, model).then((found) => { if (current) setTerms(found.terms); }).catch(() => {});
        return () => { current = false; };
    }, [device, model]);
    if (!terms) return null;
    return <Typography as="p" size="xxs" color={terms.state === 'banned' ? 'error' : terms.state === 'free' ? 'muted' : 'warning'}>{terms.line}</Typography>;
};
const LabLesson = ({ lesson, locked, check, onSave, onRemove }) => {
    const [card, setCard] = useState({ question: lesson.question, answer: lesson.answer });
    const changed = card.question.trim() !== lesson.question || card.answer.trim() !== lesson.answer;
    return (
        <Container layout="flex" wrap={false} align="start" gap="xs" padding="none" width="100%">
            <Container layout="flex-column" gap="none" padding="none" flexFill minWidth="0">
                <Typography as="p" size="xxs" weight="semibold">{lesson.question}</Typography>
                <Typography as="p" size="xxs" color="muted">{lesson.answer}</Typography>
                {(lesson.held || lesson.edited || (check && !lesson.held)) && (
                    <Container layout="flex" gap="xs" padding="none">
                        {lesson.held && <Badge size="xxs" color="tertiary" title="Not trained on. Asked in the exam instead.">Kept for the exam</Badge>}
                        {lesson.edited && <Badge size="xxs">Changed by you</Badge>}
                        {check && !lesson.held && (lesson.checked
                            ? <Badge size="xxs" color="success" title="You read it and passed it.">Passed</Badge>
                            : <Button size="xxs" flat disabled={locked} title="Read it first: the model learns exactly what it says." onClick={() => onSave(lesson, { checked: true })}><Icon name="FiCheck" size="xs" />Pass</Button>)}
                    </Container>
                )}
            </Container>
            {!locked && (
                <Button size="xxs" flat title="Change this card" aria-label={`Change the card: ${lesson.question}`} genieTrigger="click" genie={{ trigger: 'click', variant: 'popover', width: '340px', padding: 'md', content: (
                    <Container layout="flex-column" gap="sm" padding="none" width="100%">
                        <Input size="sm" label="Question" multiline rows={2} value={card.question} onChange={(event) => setCard((now) => ({ ...now, question: event.target.value }))} />
                        <Input size="sm" label="Answer" multiline rows={4} value={card.answer} onChange={(event) => setCard((now) => ({ ...now, answer: event.target.value }))} />
                        <Container layout="flex" justify="between" gap="sm" padding="none" width="100%">
                            <Button size="xs" variant="ghost" color="error" onClick={() => onRemove(lesson)}><Icon name="FiTrash2" size="xs" />Remove</Button>
                            <Button size="xs" color="primary" disabled={!changed || !card.question.trim() || !card.answer.trim()} onClick={() => onSave(lesson, { question: card.question.trim(), answer: card.answer.trim() })}>Save</Button>
                        </Container>
                    </Container>
                ) }}><Icon name="FiEdit2" size="xs" /></Button>
            )}
        </Container>
    );
};

const labStageOf = (lab) => {
    if (!lab) return 'materials';
    if (lab.training?.status === 'done' && lab.result !== 'thrown') return lab.exam.status === 'done' ? 'result' : 'exam';
    if (lab.training && TRAIN_LIVE.includes(lab.training.status)) return 'train';
    return lab.lessons?.length || lab.writing.status === 'writing' ? 'lessons' : 'materials';
};
const LabTab = ({ device, onSteps }) => {
    const { success, error: notifyError, confirm } = useNotification();
    const navigate = useNavigate();
    useLabStyle();
    const figure = useRef(null);
    const bookFile = useRef(null);
    const [about, setAbout] = useState(null);
    const [lab, setLab] = useState(null);
    const [models, setModels] = useState(null);
    const [computers, setComputers] = useState([]);
    const [computer, setComputer] = useState(null);
    const [helpers, setHelpers] = useState([]);
    // The helper is chosen with the chat's own computer and model picker: the places an open model runs, and their models.
    const [helperPlaces, setHelperPlaces] = useState({ devices: [], models: {} });
    const [helperOpen, setHelperOpen] = useState(false);
    const [helperDevice, setHelperDevice] = useState(null);
    const [form, setForm] = useState({ model: '', name: '', kind: 'facts', helper: '', book: { name: '', bytes: 0, text: '', chars: 0, whole: 0, passages: 0 } });
    const [exercise, setExercise] = useState('subject');
    const [whyNot, setWhyNot] = useState(false);
    const [modelsRead, setModelsRead] = useState(0);
    const [grow, setGrow] = useState(0);
    // How strongly the next run changes each kind of matrix, set on a pane: a share of the adapter strength.
    const [strengths, setStrengths] = useState({});
    const [stage, setStage] = useState('materials');
    const [isles, setIsles] = useState(null);
    const islesKey = `mollama-lab-isles:${lab?.id || 'new'}`;
    useEffect(() => { try { setIsles(JSON.parse(localStorage.getItem(islesKey) || 'null')); } catch { setIsles(null); } }, [islesKey]);
    const [pick, setPick] = useState(null);
    const [hover, setHover] = useState(null);
    const [side, setSide] = useState('before');
    const [busy, setBusy] = useState(false);
    const [reading, setReading] = useState(false);
    const [narrow, setNarrow] = useState(() => window.innerWidth <= 760);
    const fail = useCallback((error, text) => notifyError(describeError(error, text)), [notifyError]);

    // The person's projects, and the newest one opened where it stands.
    const open = useCallback((found) => { setLab(found); setStage(labStageOf(found)); if (found.writing.from) setExercise(found.writing.from); }, []);
    useEffect(() => {
        labService.list().then(async (result) => {
            setAbout(result);
            if (result.labs[0]) open((await labService.get(result.labs[0].id)).lab);
        }).catch((error) => { setAbout({ labs: [], exercises: [], tests: [], limits: { least: 20 } }); fail(error, 'The Training Lab could not be read.'); });
    }, [open, fail]);
    // What can be trained on this computer, each with its shape, and every open model that can help.
    useEffect(() => {
        trainingService.list().then((result) => {
            setComputers(result.computers);
            setComputer((now) => now || (result.computers.find((one) => one.id === device?.id && one.ready) || result.computers.find((one) => one.ready) || result.computers[0])?.id || null);
        }).catch(() => setComputers([]));
    }, [device?.id]);
    const pc = computers.find((one) => one.id === (lab ? lab.device : computer)) || null;
    useEffect(() => {
        if (!pc) { setModels({ computer: { ready: false, reason: 'Training runs on one of your own computers, through the desktop app. None is linked.' }, models: [] }); return; }
        setModels(null);
        trainingService.models(pc.id, form.kind).then(setModels).catch(() => setModels({ computer: { ready: false, reason: `${pc.name} did not answer.` }, models: [] }));
    }, [pc?.id, pc?.name, form.kind, modelsRead]);
    useEffect(() => {
        let gone = false;
        deviceService.listPickable().then((result) => {
            // An open model only: on a computer, a pool or a rented card, or on Cloud. A service joined with a key of one's own is left out.
            // The places show at once; each one's models arrive on their own, so a slow computer holds up no other.
            const places = result.devices.filter((one) => one.online !== false && !one.paused && !one.shared && (one.kind !== 'cloud' || one.service === 'cloud' || one.provider === 'cloud'));
            if (gone) return;
            setHelperPlaces({ devices: places, models: {} });
            setHelpers([]);
            for (const one of places) {
                const where = one.kind === 'cloud' ? 'Cloud, uses credit' : one.rental ? `${one.name}, rented` : one.name;
                modelService.installedOn(one.id).then((answer) => (answer.models || []).filter((model) => model.canChat !== false).map((model) => ({ ...model, displayName: model.displayName || model.name, value: `${one.id}|${model.name}`, label: `${model.name} · ${where}`, name: model.name, where }))).catch(() => null).then((list) => {
                    if (gone) return;
                    setHelperPlaces((now) => ({ ...now, models: { ...now.models, [one.id]: list ? { list } : { list: [], failed: true } } }));
                    if (list) setHelpers((now) => [...now.filter((entry) => !entry.value.startsWith(`${one.id}|`)), ...list]);
                });
            }
        }).catch(() => { if (!gone) { setHelpers([]); setHelperPlaces({ devices: [], models: {} }); } });
        return () => { gone = true; };
    }, [pc?.id]);
    const id = lab?.id || null;
    const reload = useCallback(() => (id ? labService.get(id).then((result) => setLab(result.lab)).catch(() => {}) : null), [id]);
    const working = lab?.writing.status === 'writing' || lab?.exam.status === 'running' || (lab?.training && TRAIN_LIVE.includes(lab.training.status));
    useEffect(() => {
        const heard = (event) => { if (!event.detail?.id || event.detail.id === id) reload(); };
        window.addEventListener('mollama-lab-changed', heard);
        const timer = working ? setInterval(reload, 3000) : null;
        return () => { window.removeEventListener('mollama-lab-changed', heard); clearInterval(timer); };
    }, [id, reload, working]);
    // The room is framed between the page's rails as they are drawn: the buttons on the left, the computer's facts on the right.
    const [rails, setRails] = useState({ l: 150, r: 60 });
    useEffect(() => {
        const sized = () => {
            setNarrow(window.innerWidth <= 760);
            const edge = (side, pick) => [...document.querySelectorAll(`.page-rail-${side} > *`)].map((one) => one.getBoundingClientRect()).filter((box) => box.width > 0).reduce(pick, null);
            const left = edge('left', (most, box) => Math.max(most ?? 0, box.right));
            const right = edge('right', (least, box) => Math.min(least ?? window.innerWidth, box.left));
            // The same room is kept free on both sides, so the room stays in the middle of the screen.
            const side = Math.max(left ? Math.round(left + 32) : 40, right ? Math.round(window.innerWidth - right + 32) : 40);
            const next = { l: side, r: side };
            setRails((now) => (now.l === next.l && now.r === next.r ? now : next));
        };
        sized();
        const later = setTimeout(sized, 300);
        window.addEventListener('resize', sized);
        return () => { clearTimeout(later); window.removeEventListener('resize', sized); };
    }, [stage, lab?.id]);
    // A training that ends moves the room on to the exam; nothing else changes the step by itself.
    const trained = lab?.training?.status;
    const wasTrained = useRef(trained);
    useEffect(() => {
        if (wasTrained.current && TRAIN_LIVE.includes(wasTrained.current) && trained === 'done') setStage('exam');
        wasTrained.current = trained;
    }, [trained]);

    const ready = (models?.models || []).filter((one) => one.state === 'ready');
    const chosen = lab ? (models?.models || []).find((one) => one.name === lab.model) : ready.find((one) => one.name === form.model);
    const shape = chosen?.shape || LAB_EMPTY;
    const exercises = about?.exercises || [];
    const writing = lab?.writing.status === 'writing';
    const exerciseNow = exercises.find((one) => one.id === (writing ? lab.writing.from : exercise)) || null;
    const helperValue = lab ? `${lab.helper.device}|${lab.helper.model}` : form.helper;
    const helperOf = helpers.find((one) => one.value === helperValue) || (lab ? { name: lab.helper.model } : null);
    const helperName = helperOf?.name || '';
    const adapter = lab?.training && lab.training.status !== 'failed' && lab.training.status !== 'stopped' && lab.result !== 'thrown' ? labAdapter(shape, lab.training.settings) : null;
    const tests = lab?.exam.status === 'done' ? lab.exam.tests : [];
    const least = about?.limits.least || 20;
    const missing = lab ? null : !form.model ? 'Choose the model to train first: click the model.' : !/^[a-z0-9][a-z0-9-]{1,38}$/.test(form.name) ? 'Name the new model first: small letters, digits and hyphens. Click the model.' : !form.helper ? 'Choose a helper model.' : null;
    const book = lab ? { ...lab.book, whole: 0 } : form.book;
    const hasBook = book.chars > 0;
    const locked = Boolean(working) || busy;
    const level = pick?.kind === 'drawer' || pick?.kind === 'folder' || pick?.kind === 'file';
    const job = lab?.training || null;
    // An exercise teaches facts or habits, and the run is set by it: until a project exists the model learns what the
    // chosen exercise teaches. A project's kind is fixed, so an exercise of the other kind is warned of (it learns badly,
    // 2026-12-05 validation).
    useEffect(() => { if (!lab && exerciseNow?.kind && exerciseNow.kind !== form.kind) setForm((now) => ({ ...now, kind: exerciseNow.kind })); }, [lab, exerciseNow?.kind, form.kind]);
    const kindNow = lab?.kind || form.kind;
    const canTrain = Boolean(lab) && lab.teach >= least && (!job || ['failed', 'stopped'].includes(job.status) || lab.result === 'thrown');
    const kindClash = lab && exerciseNow?.kind && exerciseNow.kind !== kindNow ? `"${exerciseNow.name}" teaches ${exerciseNow.kind}, but this project's model learns ${kindNow}, which teaches it badly. Start a new project for ${exerciseNow.kind}.` : null;
    // Why the helper cannot write the chosen exercise right now, if it cannot.
    const cannotWrite = locked ? 'Wait for what is running to end.' : missing || (!exerciseNow || exerciseNow.soon ? 'Choose an exercise.' : exerciseNow.needs === 'book' && !hasBook ? 'This exercise is written from your book. Give one first: click the book.' : null);

    // Where each thing may be carried right now. The scene asks; what is not offered cannot be picked up.
    const accepts = useCallback((what) => {
        if (locked) return [];
        if (what === 'book') return !cannotWrite && exerciseNow?.needs === 'book' && ['materials', 'lessons'].includes(stage) ? ['helper'] : [];
        if (what === 'cards') return lab && lab.teach >= least && ['lessons', 'train'].includes(stage) ? ['model'] : [];
        if (what === 'model') return lab?.training?.status === 'done' && lab.result !== 'thrown' && ['exam', 'result'].includes(stage) ? ['exam'] : [];
        return [];
    }, [locked, cannotWrite, exerciseNow, stage, lab, least]);

    const act = async (work, text) => {
        setBusy(true);
        try {
            return await work();
        } catch (error) {
            fail(error, text);
            return null;
        } finally {
            setBusy(false);
        }
    };
    // The project is made the first time the helper is asked to write.
    const ensure = async () => {
        if (lab) return lab;
        const [helperDevice, helperModel] = form.helper.split('|');
        let made = (await labService.create({ device: pc.id, model: form.model, name: form.name, kind: form.kind, helper: { device: helperDevice, model: helperModel } })).lab;
        if (form.book.text) made = (await labService.update(made.id, { book: { name: form.book.name, bytes: form.book.bytes, text: form.book.text } })).lab;
        return made;
    };
    const write = () => act(async () => {
        const mine = await ensure();
        setLab((await labService.write(mine.id, exerciseNow.id)).lab);
        setStage('lessons');
    }, 'The helper could not start.');
    const train = () => act(async () => {
        setLab((await labService.train(lab.id, grow, strengths)).lab);
        setStage('train');
    }, 'Training could not start.');
    const examine = () => act(async () => { setLab((await labService.exam(lab.id)).lab); setSide('before'); figure.current?.flip(0); }, 'The exam could not start.');
    const onDrop = ({ on }) => {
        if (on === 'helper') write();
        else if (on === 'model') train();
        else if (on === 'exam') examine();
    };
    // A book is a file: the server reads its text, and the project keeps it.
    const readBook = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setReading(true);
        try {
            const read = (await labService.readBook(file)).book;
            if (lab) setLab((await labService.update(lab.id, { book: { name: read.name, bytes: read.bytes, text: read.text } })).lab);
            else setForm((now) => ({ ...now, book: read }));
            if (read.whole > read.chars) success(`${read.name} is longer than the Lab keeps: its first ${read.chars.toLocaleString()} characters are used.`);
        } catch (error) {
            fail(error, 'That file could not be read. Give a PDF, a Word document or a text file.');
        } finally {
            setReading(false);
        }
    };
    const pickHelper = (value) => {
        if (!lab) { setForm((now) => ({ ...now, helper: value })); return; }
        const [helperDevice, helperModel] = value.split('|');
        act(async () => setLab((await labService.update(lab.id, { helper: { device: helperDevice, model: helperModel } })).lab), 'The helper could not be changed.');
    };
    const pickExercise = (one) => {
        setExercise(one.id);
        if (!lab && one.kind) setForm((now) => ({ ...now, kind: one.kind }));
    };
    const decide = async (keep) => {
        if (!keep && !await confirm(`Throw ${lab.name} away? It is removed from ${pc?.name || 'its computer'}.`, { confirmLabel: 'Throw away', color: 'error' })) return;
        const done = await act(async () => (await labService.decide(lab.id, keep)).lab, 'That could not be done.');
        if (!done) return;
        setLab(done);
        if (keep) success(`${lab.name} is kept among ${pc?.name || 'that computer'}'s models.`);
        else setStage('materials');
    };
    const chat = () => act(async () => {
        // Ollama lists a new model under its full name (name:latest), and a chat keeps only a model its computer lists.
        const listed = (await modelService.installedOn(lab.device)).models || [];
        const made = await chatService.create({ model: listed.find((one) => [lab.name, `${lab.name}:latest`].includes(one.name))?.name || lab.name, device: lab.device });
        navigate(`/chat/${made.chat.id}`);
    }, 'A chat could not be opened.');
    const fresh = () => {
        setLab(null); setStage('materials');
        setForm((now) => ({ ...now, name: '', book: { name: '', bytes: 0, text: '', chars: 0, whole: 0, passages: 0 } }));
        figure.current?.select('cabinet');
    };
    const remove = async () => {
        if (!await confirm(`Remove the project ${lab.name}? Its lesson cards are deleted. A model already trained stays.`, { confirmLabel: 'Remove', color: 'error' })) return;
        if (await act(async () => { await labService.remove(lab.id); return true; }, 'The project could not be removed.')) fresh();
    };

    // The cards in the tray, each with the mark of its exercise: one card a lesson until the stack is full.
    const stack = lab ? Array.from({ length: Math.min(12, lab.lessons.length) }, (_, at) => exercises.findIndex((one) => one.id === lab.lessons[Math.floor((at * lab.lessons.length) / Math.min(12, lab.lessons.length))].from)).join() : '';
    const tall = Math.round(window.innerHeight * 0.4);
    // Where each thing in the room stands: not reached yet (plain), the person's turn (primary), done (success), or a
    // problem (warning, error). The room and its labels are coloured by it.
    const lessonsHave = lab?.lessons.length || 0, teach = lab?.teach || 0;
    const trainedOk = job?.status === 'done' && lab?.result !== 'thrown';
    const training = Boolean(job && TRAIN_LIVE.includes(job.status));
    const states = {
        book: hasBook ? 'done' : 'now',
        helper: lab?.writing.status === 'failed' ? 'err' : writing ? 'now' : kindClash ? 'warn' : !hasBook ? 'wait' : lessonsHave > 0 ? 'done' : 'now',
        tray: writing ? 'now' : lessonsHave === 0 ? 'wait' : teach < least ? 'warn' : trainedOk || training ? 'done' : 'now',
        model: job?.status === 'failed' ? 'err' : lab?.result === 'thrown' ? 'warn' : training ? 'now' : trainedOk ? 'done' : !chosen ? 'now' : teach >= least ? 'now' : 'wait',
        exam: lab?.exam.status === 'failed' ? 'err' : lab?.exam.status === 'running' ? 'now' : lab?.exam.status === 'done' ? 'done' : trainedOk ? 'now' : 'wait',
        blank: 'wait'
    };
    const statesKey = JSON.stringify(states);
    const labelStates = { ...states, recipe: kindClash ? 'warn' : !exerciseNow ? 'now' : lessonsHave > 0 ? 'done' : 'now' };
    const labelKey = JSON.stringify(labelStates);
    // The flow links between islands: done, running now, the next one to do, or waiting (muted).
    const linkStates = (() => {
        const run = { 'book-helper': writing, 'helper-tray': writing, 'tray-model': training, 'model-exam': lab?.exam.status === 'running' };
        const done = { 'book-helper': lessonsHave > 0, 'helper-tray': lessonsHave > 0, 'tray-model': trainedOk, 'model-exam': lab?.exam.status === 'done' };
        const err = { 'helper-tray': lab?.writing.status === 'failed', 'tray-model': job?.status === 'failed', 'model-exam': lab?.exam.status === 'failed' };
        const out = {};
        let next = true;
        for (const id of Object.keys(run)) {
            out[id] = err[id] ? 'err' : run[id] ? 'run' : done[id] ? 'done' : next ? 'next' : 'wait';
            if (!done[id]) next = false;
        }
        out['spare-model'] = 'off';
        return out;
    })();
    const linkKey = JSON.stringify(linkStates);
    const data = useMemo(() => ({
        ...shape,
        states: JSON.parse(statesKey), labelStates: JSON.parse(labelKey), linkStates: JSON.parse(linkKey),
        exercises, exercise: exerciseNow?.id || null, helper: { model: helperName }, writing, book: hasBook,
        marks: stack ? stack.split(',').map(Number) : [], lessons: lab?.lessons.length || 0,
        notes: adapter ? { attention: adapter.share, reached: adapter.reached, rank: adapter.r, ...(job?.change ? { change: job.change } : {}) } : null,
        isles: isles || undefined,
        exam: { tests },
        inset: narrow ? { t: 70, b: tall + 40 } : { l: rails.l, t: 30, r: rails.r, b: tall },
        insetLevel: narrow ? { t: 70, b: tall + 40 } : { l: rails.l, t: 60, r: Math.max(400, rails.r) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [shape, exercises, exerciseNow?.id, stack, lab?.lessons.length, helperName, writing, hasBook, adapter?.share, tests, narrow, tall, rails, statesKey, labelKey, linkKey, isles, job?.change]);
    const context = { adapter, lab, book, shape, chosen, kind: lab?.kind || form.kind, helper: helperName, helperOf, tests, exercise: exerciseNow, side, job };
    const calls = {
        onPick: (value) => { setPick(value); setHover(null); }, onHover: setHover, onDrop, accepts,
        onChange: (change) => {
            if (change.exam) setSide(change.exam);
            // Where the person put the islands, kept in this browser for the project.
            if (change.isles) { setIsles(change.isles); try { localStorage.setItem(islesKey, JSON.stringify(change.isles)); } catch { /* storage full or off */ } }
        },
        onClose: () => { figure.current?.back(); }
    };
    useEffect(() => { if (figure.current) figure.current.update({}); }, [accepts]);
    useEffect(() => { setHover(null); }, [stage]);

    // The five steps are the Lab section's own buttons on the page's rail.
    const at = LAB_STAGES.findIndex((one) => one.id === stage);
    const reached = Math.max(LAB_STAGES.findIndex((one) => one.id === labStageOf(lab)), lab && lab.teach >= least ? 2 : 0);
    useEffect(() => {
        onSteps(LAB_STAGES.map((one, index) => {
            const far = index > reached && index > at;
            return { icon: one.icon, label: far ? `${one.label}: not reached yet` : `${one.label}: ${one.hint}`, selected: one.id === stage, disabled: far, onClick: () => setStage(one.id) };
        }));
    }, [stage, at, reached, onSteps]);
    useEffect(() => () => onSteps(null), [onSteps]);

    const set = (key) => (value) => setForm((now) => ({ ...now, [key]: value?.target ? value.target.value : value }));
    const note = (text, color = 'muted') => (text ? <Typography as="p" size="xxs" color={color}>{text}</Typography> : null);
    const [jobLabel, jobColor] = TRAIN_STATUS[job?.status] || TRAIN_STATUS.queued;
    const first = stage === 'materials' ? (lab ? 'helper' : !form.model ? 'cabinet' : !form.helper ? 'helper' : !hasBook ? 'book' : 'helper') : LAB_FIRST[stage];

    // What a chosen thing's Genie holds under its words: the form or the work of that part of the Lab.
    const body = (p) => {
        switch (p.kind) {
            case 'book': return (
                <>
                    <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%" wrap={false}>
                        <Typography size="xxs" color="muted">PDF, Word (.docx), text or Markdown</Typography>
                        <Button size="xs" color="primary" disabled={locked || reading} onClick={() => bookFile.current?.click()}><Icon name="FiUpload" size="xs" />{reading ? 'Reading…' : hasBook ? 'Another file' : 'Choose a file'}</Button>
                    </Container>
                    {hasBook && note(exerciseNow?.needs === 'book' ? 'Carry the book onto the helper to have its lessons written.' : 'The chosen exercise needs no book. Choose "Know my subject" at the helper to use it.')}
                </>
            );
            case 'helper': return (
                <>
                    <Container layout="flex-column" gap="xs" padding="none" width="100%">
                        <Typography size="xxs" weight="semibold">Helper model</Typography>
                        {(() => {
                            const [chosenDevice, chosenModel] = (helperValue || '').split('|');
                            const place = helperDevice || chosenDevice || helperPlaces.devices[0]?.id || null;
                            const entry = helperPlaces.models[place] || {};
                            return (
                                <ModelPicker
                                    devices={helperPlaces.devices}
                                    currentDevice={place}
                                    models={entry.list || []}
                                    modelsLoaded={Boolean(entry.list)}
                                    modelState={{ device: place, failed: entry.failed, others: [] }}
                                    framed
                                    size="sm"
                                    currentModel={place === chosenDevice ? chosenModel : ''}
                                    onDevice={setHelperDevice}
                                    onModel={(name) => { pickHelper(`${place}|${name}`); setHelperOpen(false); }}
                                    open={helperOpen && !locked}
                                    onOpen={() => { if (!locked) setHelperOpen(true); }}
                                    onClose={() => setHelperOpen(false)}
                                />
                            );
                        })()}
                        <LabHelperTerms device={(helperValue || '').split('|')[0] || lab?.helper?.device} model={(helperValue || '').split('|')[1] || lab?.helper?.model} />
                    </Container>
                    <Container layout="flex-column" gap="xs" padding="none" width="100%">
                        <Typography size="xxs" weight="semibold">What to teach</Typography>
                        <ButtonGroup size="xs" selectable={false} wrap justify="start">
                            {exercises.filter((one) => !one.soon).map((one) => (
                                <Button key={one.id} size="xs" selected={one.id === exerciseNow?.id} disabled={locked} title={one.teaches} onClick={() => pickExercise(one)}>
                                    {one.name}{one.kind && <Badge size="xxs" color={one.kind === 'facts' ? 'info' : 'secondary'}>{one.kind === 'facts' ? 'Facts' : 'Habits'}</Badge>}{lab?.counts?.[one.id] ? <Badge size="xxs" color="success">{lab.counts[one.id]}</Badge> : null}
                                </Button>
                            ))}
                        </ButtonGroup>
                        {exerciseNow && note(`${exerciseNow.teaches} ${exerciseNow.needs === 'book' ? 'Written from your book.' : 'Needs no book.'}`)}
                        {kindClash && note(kindClash, 'warning')}
                    </Container>
                    {writing ? (
                        <Container layout="flex" align="center" gap="sm" padding="none" width="100%" wrap={false}>
                            <Container padding="none" flexFill minWidth="0"><ProgressBar size="xs" width="100%" value={lab.writing.done} max={Math.max(1, lab.writing.of)} color="primary" aria-label="Lessons being written" /></Container>
                            <Typography size="xxs" color="muted">{`${lab.writing.done} of ${lab.writing.of || '…'}`}</Typography>
                            <Button size="xxs" variant="ghost" color="error" onClick={() => act(async () => setLab((await labService.stopWriting(lab.id)).lab), 'It could not be stopped.')}>Stop</Button>
                        </Container>
                    ) : (
                        <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%" wrap={false}>
                            <Typography size="xxs" color={cannotWrite ? 'warning' : 'muted'}>{cannotWrite || (exerciseNow?.needs === 'book' ? 'Or carry the book onto the helper.' : '')}</Typography>
                            <Button size="xs" color="primary" disabled={Boolean(cannotWrite)} onClick={write}><Icon name="FiEdit3" size="xs" />Write lessons</Button>
                        </Container>
                    )}
                    {note('An exercise is the kind of lesson. Following it, the helper writes the lesson cards: the questions and answers the model learns from.')}
                    {lab?.writing.detail && ['failed', 'done'].includes(lab.writing.status) && note(lab.writing.detail, lab.writing.status === 'failed' ? 'error' : 'warning')}
                </>
            );
            case 'tray': return lab?.lessons.length || writing ? (
                <>
                    {note(writing ? `${lab.helper.model} is writing them now.` : lab.writing.detail, lab.writing.status === 'failed' ? 'error' : 'warning')}
                    {!writing && lab.teach < least && note(`Training needs ${least} to learn from. Have the helper write another exercise.`, 'warning')}
                    {!writing && canTrain && (
                        <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%" wrap={false}>
                            <Typography size="xxs" color="muted">Read them and change what is wrong. Then train, or carry the cards onto the model.</Typography>
                            <Button size="xs" color="primary" disabled={locked} onClick={train}><Icon name="FiPlay" size="xs" />Train</Button>
                        </Container>
                    )}
                    {!writing && lab.teach >= least && !canTrain && note('Read them and change what is wrong. Training again is done by carrying the cards onto the model.')}
                    <Container layout="flex-column" gap="sm" padding="none" width="100%">
                        {lab.lessons.map((lesson) => (
                            <LabLesson key={lesson.id} lesson={lesson} locked={locked} check={Boolean(exercises.find((one) => one.id === lesson.from)?.check)}
                                onSave={(one, card) => act(async () => setLab((await labService.editLesson(lab.id, one.id, card)).lab), 'The card could not be changed.')}
                                onRemove={(one) => act(async () => setLab((await labService.removeLesson(lab.id, one.id)).lab), 'The card could not be removed.')} />
                        ))}
                    </Container>
                </>
            ) : note('Choose an exercise at the helper and have it write.');
            case 'file': {
                const usual = ['query', 'value'].includes(p.name), share = strengths[p.name] ?? 1;
                if (!usual) return note('The usual run leaves this kind of matrix alone, so it has no dial. A run that reaches every layer (Parts of the model it reaches, in the Train tab) changes it too.');
                return (
                    <>
                        {note(`How strongly the next training changes every ${LAB_PANES[p.name] || p.name} pane, against the usual: Faint barely changes them, Twice changes them twice as much.`)}
                        <ButtonGroup size="xs" selectable={false} justify="start">
                            {[[0.25, 'Faint'], [0.5, 'Gentle'], [1, 'Usual'], [1.5, 'Strong'], [2, 'Twice']].map(([value, label]) => (
                                <Button key={value} size="xs" selected={share === value} disabled={locked || Boolean(job && !canTrain)} onClick={() => setStrengths((now) => { const next = { ...now, [p.name]: value }; if (value === 1) delete next[p.name]; return next; })}>{label}</Button>
                            ))}
                        </ButtonGroup>
                    </>
                );
            }
            case 'blank': return (
                <>
                    {note('Instead of an adapter, new layers can be put into the model: copies of its own layers that start silent, so it answers as before, and only they learn.')}
                    <ButtonGroup size="xs" selectable={false} justify="start">
                        {[[0, 'No new layer'], [1, 'One'], [2, 'Two']].map(([count, label]) => <Button key={count} size="xs" selected={grow === count} disabled={locked} onClick={() => setGrow(count)}>{label}</Button>)}
                    </ButtonGroup>
                    {note('Measured here on Qwen2.5 0.5B with two new layers: it learned its lessons in 79 seconds but took about 6.4 GB of the graphics card, and it forgot one thing it knew. A model much larger than 0.5B does not fit an 8 GB card this way. The next training uses this choice.', grow ? 'warning' : 'muted')}
                </>
            );
            case 'cabinet': return lab ? (
                <>
                    {job && <Container layout="flex" align="center" gap="xs" padding="none"><Badge size="xxs" color={jobColor}>{jobLabel}</Badge>{lab.result === 'kept' && <Badge size="xxs" color="success">Kept</Badge>}</Container>}
                    {!job && note(lab.teach >= least ? 'Train it on the lesson cards, or carry the cards onto the model.' : `Training needs ${least} lesson cards. There are ${lab.teach}.`)}
                    {!job && kindClash && note(kindClash, 'warning')}
                    {canTrain && job && <Button size="xs" color="primary" disabled={locked} onClick={train}><Icon name="FiPlay" size="xs" />Train again on {lab.teach} lessons</Button>}
                    {!job && lab.teach >= least && <Button size="xs" color="primary" disabled={locked} onClick={train}><Icon name="FiPlay" size="xs" />Train on {lab.teach} lessons</Button>}
                    {job && TRAIN_LIVE.includes(job.status) && (
                        <>
                            <ProgressBar size="xs" width="100%" value={job.percent} color="primary" aria-label="Training" />
                            {note([job.stage, job.loss ? `error ${job.loss}` : null, job.seconds ? spanOf(job.seconds) : null].filter(Boolean).join(' · '))}
                            <Button size="xs" variant="ghost" color="error" onClick={async () => { if (await confirm(`Stop training ${lab.name}? What it learned so far is thrown away.`, { confirmLabel: 'Stop', color: 'error' })) act(async () => { await trainingService.stop(job.id); await reload(); }, 'It could not be stopped.'); }}>Stop</Button>
                        </>
                    )}
                    {job && ['failed', 'stopped'].includes(job.status) && note(job.detail, 'error')}
                    {job?.status === 'done' && note(`Trained in ${spanOf(job.seconds || 0)}. ${lab.exam.status === 'done' || lab.result === 'thrown' ? '' : 'Give it the exam at the desk.'}`)}
                    {lab.result === 'thrown' && note(`${lab.name} was thrown away: it is no longer on ${pc?.name || 'its computer'}. Train again on these cards, or start a new project.`)}
                    {adapter && note(`Note sheets (an adapter of size ${adapter.r}): ${labCount(adapter.all)} numbers learn, on ${adapter.every ? 'every matrix' : 'attention\'s query and value'} of all ${shape.blocks} layers. The model's own ${labCount(shape.params)} stay.`)}
                    {job?.status === 'done' && stage === 'train' && <Button size="xs" color="primary" onClick={() => setStage('exam')}>To the exam<Icon name="FiArrowRight" size="xs" /></Button>}
                    {job?.status === 'done' && lab.result !== 'thrown' && lab.exam.status === 'done' && (
                        <Container layout="flex" gap="xs" padding="none" width="100%">
                            <Button size="xs" color="primary" disabled={locked || lab.result === 'kept'} onClick={() => decide(true)}><Icon name="FiCheck" size="xs" />Keep</Button>
                            <Button size="xs" disabled={locked} onClick={chat}><Icon name="FiMessageSquare" size="xs" />Try in a chat</Button>
                            <Button size="xs" variant="ghost" color="error" disabled={locked} onClick={() => decide(false)}><Icon name="FiTrash2" size="xs" />Throw away</Button>
                        </Container>
                    )}
                    <Container layout="flex" justify="between" gap="xs" padding="none" width="100%">
                        <Button size="xxs" flat disabled={locked} onClick={fresh}><Icon name="FiPlus" size="xs" />New project</Button>
                        <Button size="xxs" flat color="error" disabled={locked} onClick={remove}>Remove project</Button>
                    </Container>
                </>
            ) : (
                <>
                    {models && !models.computer?.ready && note(models.computer?.reason || 'This computer cannot train.', 'warning')}
                    {computers.length > 1 && <Select size="sm" label="Computer that trains" width="100%" value={computer || ''} options={computers.map((one) => ({ value: one.id, label: one.ready ? one.name : `${one.name} · cannot train` }))} onChange={(value) => { setComputer(String(value)); setForm((now) => ({ ...now, model: '' })); }} />}
                    {(() => {
                        // Every model on the computer is listed: those that cannot be trained here are shown with why, so a person
                        // set on one can see what to change.
                        const all = models?.models || [];
                        const cannot = all.filter((one) => one.state !== 'ready');
                        return (
                            <>
                                <Select size="sm" label="Model to train" width="100%" placeholder={models ? 'Choose a model' : 'Reading the models…'} value={form.model}
                                    options={[...ready, ...cannot].map((one) => ({ value: one.name, label: one.state === 'ready' ? `${one.name} · ${labCount(one.parameters || 0)}` : `${one.name} · cannot: ${LAB_CANNOT[one.state] || LAB_CANNOT.other}`, disabled: one.state !== 'ready' }))}
                                    onChange={(value) => setForm((now) => ({ ...now, model: String(value), name: now.name || `my-${String(value).replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-+|-+$/g, '').slice(0, 30)}` }))}
                                    helpText={`${ready.length} of ${all.length} on this computer can be trained here. The model learns ${form.kind === 'facts' ? 'facts' : 'habits'}, as the chosen exercise teaches.`} />
                                {cannot.length > 0 && (
                                    <Button size="xs" variant="ghost" onClick={() => setWhyNot((now) => !now)}><Icon name={whyNot ? 'FiChevronUp' : 'FiChevronDown'} size="xs" />{`Why ${cannot.length} cannot be trained here`}</Button>
                                )}
                                {whyNot && cannot.map((one) => (
                                    <Typography key={one.name} size="xxs" color="muted"><strong>{one.name}</strong>: {one.reason || LAB_CANNOT[one.state] || 'It cannot be trained here.'}</Typography>
                                ))}
                                {whyNot && cannot.some((one) => one.state === 'terms') && <HubKeyCard sources={cannot.filter((one) => one.state === 'terms').map((one) => one.source || one.name)} onSaved={() => setModelsRead((now) => now + 1)} />}
                            </>
                        );
                    })()}
                    <LabFind computer={computer || device?.id || null} where={pc?.name || device?.name || 'this computer'} onDone={() => setModelsRead((now) => now + 1)} />
                    <Input size="sm" label="Name of the new model" value={form.name} onChange={set('name')} />
                </>
            );
            case 'exam': case 'bead': return lab ? (
                <>
                    {lab.exam.status === 'idle' && note(job?.status === 'done' && lab.result !== 'thrown' ? 'It asks the model as it was and as it became the same questions. Start it here, or carry the model onto the desk.' : 'The model sits its exam once it is trained.')}
                    {['idle', 'failed'].includes(lab.exam.status) && job?.status === 'done' && lab.result !== 'thrown' && <Button size="xs" color="primary" disabled={locked} onClick={examine}><Icon name="FiPlay" size="xs" />Start the exam</Button>}
                    {lab.exam.status === 'running' && (
                        <>
                            <ProgressBar size="xs" width="100%" value={lab.exam.percent} color="primary" aria-label="The exam" />
                            {note(lab.exam.stage)}
                        </>
                    )}
                    {lab.exam.status === 'failed' && note(lab.exam.detail, 'error')}
                    {p.kind === 'exam' && tests.map((test) => {
                        const change = test.after - test.before, shown = side === 'after' ? test.after : test.before;
                        return (
                            <Container key={test.id} layout="flex" align="center" gap="sm" padding="none" width="100%" wrap={false} title={test.about}>
                                <Container padding="none" width="96px" minWidth="96px"><Typography size="xxs">{test.name}</Typography></Container>
                                <Container padding="none" flexFill minWidth="0"><ProgressBar size="xs" width="100%" value={shown} color={side === 'after' && change > 0 ? 'success' : side === 'after' && change < 0 ? 'warning' : 'primary'} aria-label={`${test.name}: ${shown}%`} /></Container>
                                <Container padding="none" width="84px" minWidth="84px"><Typography size="xxs" align="right" color={change > 0 ? 'success' : change < 0 ? 'warning' : 'muted'}>{`${test.before}% → ${test.after}%`}</Typography></Container>
                            </Container>
                        );
                    })}
                    {p.kind === 'exam' && tests.length > 0 && note(`Each test is small: one answer moves its mark by ${Math.max(...tests.map((test) => Math.round(100 / Math.max(1, test.of))))} points or less, and two sittings can differ by that much, so a change that size may be chance. The original usually runs at 4 bits here and the trained model at 8.`)}
                    {p.kind === 'exam' && lab.exam.blind?.pairs?.length > 0 && (
                        <Container layout="flex-column" gap="xs" padding="none" width="100%">
                            <Typography size="xxs" weight="semibold">Your voice, blind</Typography>
                            {note(lab.exam.blind.chose !== undefined ? `You picked the trained model's reply ${lab.exam.blind.chose} of ${lab.exam.blind.of} times.` : 'Two replies to each question, one from the model as it was and one as it became, in an order that is not said. Pick the one that sounds like you.')}
                            {lab.exam.blind.pairs.map((pair, at) => (
                                <Container key={pair.question} layout="flex-column" gap="xs" padding="none" width="100%">
                                    <Typography as="p" size="xxs" weight="semibold">{pair.question}</Typography>
                                    {['first', 'second'].map((which) => (
                                        <Container key={which} layout="flex" align="start" gap="xs" padding="none" width="100%" wrap={false}>
                                            <Container padding="none" flexFill minWidth="0"><Typography as="p" size="xxs" color={pair.after && pair.after === which ? 'success' : 'muted'}>{pair[which]}</Typography></Container>
                                            <Button size="xxs" flat selected={pair.pick === which} disabled={locked || pair.after !== undefined} onClick={() => act(async () => setLab((await labService.pick(lab.id, at, which)).lab), 'The pick could not be saved.')}>{pair.pick === which ? 'Picked' : 'Sounds like me'}</Button>
                                        </Container>
                                    ))}
                                </Container>
                            ))}
                        </Container>
                    )}
                    {p.kind === 'exam' && lab.exam.status === 'done' && stage === 'exam' && <Button size="xs" color="primary" onClick={() => setStage('result')}>To the result<Icon name="FiArrowRight" size="xs" /></Button>}
                </>
            ) : note('The model sits its exam once it is trained.');
            default: return null;
        }
    };
    const thing = pick || hover;
    const say = thing ? labSay(thing, context) : null;
    const panel = !thing || !say.title ? null : {
        key: thing.key, pinned: Boolean(pick), title: say.title,
        content: pick ? (
            <>
                <LabSay say={say} onClose={calls.onClose} />
                {about === null ? note('Reading the Lab…') : body(pick)}
                <LabMeta rows={labMeta(pick, context)} wide={pick.kind === 'drawer' || pick.kind === 'folder'} />
            </>
        ) : <LabSay say={say} />
    };
    const aside = pick && hover && hover.key !== pick.key ? labSay(hover, context) : null;
    const labels = {
        ...LAB_LABELS,
        book: hasBook ? book.name || 'Your book' : 'Your book · none yet', helper: helperName ? `Helper · ${helperName}` : 'Helper · not chosen',
        recipe: exerciseNow ? `Exercise · ${exerciseNow.name}` : 'Exercise', tray: lab?.lessons.length ? `Lesson cards · ${lab.lessons.length}` : 'Lesson cards',
        model: lab ? (lab.result === 'thrown' ? `${lab.model} · ${lab.name} thrown away` : `${lab.model} → ${lab.name}`) : shape.model || 'The model · not chosen'
    };
    const drops = { ...LAB_DROPS, 'book:helper': `Drop to have the helper write "${exerciseNow?.name || 'lessons'}" from this book` };
    return (
        <>
            <LabScene data={data} stage={stage} level={level} first={first} labels={labels} drops={drops} panel={panel} hint={aside?.title ? { content: <LabSay say={aside} /> } : null} calls={calls} figure={figure} />
            <Input ref={bookFile} type="file" hidden accept={LAB_BOOKS} onChange={readBook} />
        </>
    );
};

const TABS = [
    { id: 'discover', label: 'Download', icon: 'FiDownloadCloud', about: 'Models you can download onto this computer' },
    { id: 'installed', label: 'Installed', icon: 'FiHardDrive', about: 'The models already on this computer' },
    { id: 'train', label: 'Train', icon: 'FaDumbbell', about: 'Teach a model on this computer' },
    { id: 'lab', label: 'Training Lab', icon: 'FiLayers', about: 'From a book to a trained model, step by step, in one drawing' },
    { id: 'online', label: 'Online', icon: 'FiGlobe', about: 'Models that run online: cloud models and your own keys' }
];
const PROVIDER_ICONS = { ollama: 'SiOllama', anthropic: 'SiAnthropic', openai: 'FiZap', google: 'SiGooglegemini', moonshot: 'FiMoon', deepseek: 'SiDeepseek', xai: 'SiX', mistral: 'SiMistralai', openrouter: 'SiOpenrouter', groq: 'FiCpu', cerebras: 'FiCpu' };
const PROVIDER_COLORS = { healthy: 'success', unchecked: 'default', busy: 'warning', empty: 'warning' };

const PURPOSES = [
    { id: 'all', label: 'All' },
    { id: 'chat', label: 'Chat' },
    { id: 'writing', label: 'Writing' },
    { id: 'code', label: 'Code' },
    { id: 'reasoning', label: 'Reasoning' }
];

const FIT_COLORS = { gpu: 'success', mixed: 'warning', cpu: 'warning', too_large: 'error', cloud: 'tertiary' };
const RESUMABLE = ['DOWNLOAD_INTERRUPTED', 'OLLAMA_DOWN', 'DISK_FULL'];
const ABILITY_LABELS = { tools: 'Can use tools', vision: 'Can read images', thinking: 'Thinks step by step' };
// One line each, shown when a badge is pointed at.
const ABILITY_NOTES = {
    'Can use tools': 'It can call tools while it answers: search the web, read your files, use a calculator or an app you connected on the Tools page.',
    'Can read images': 'It can look at pictures you attach and answer about them.',
    'Thinks step by step': 'It works a problem through before it answers, which takes longer and is often more accurate.'
};

const gb = (megabytes) => {
    if (megabytes === null || megabytes === undefined) return 'Unknown';
    const value = megabytes / 1024;
    return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} GB`;
};
const gbFromBytes = (bytes) => gb(bytes / (1024 * 1024));
// Where a model's memory goes once it runs, and what that leaves of each memory before other apps take their part.
const placeWords = (place) => [
    [place.gpuMb > 0 ? `${gb(place.gpuMb)} graphics` : null, place.ramMb > 0 ? `${gb(place.ramMb)} system` : null].filter(Boolean).join(' + '),
    `leaves ${[place.gpuLeftMb !== null ? `${gb(place.gpuLeftMb)} graphics` : null, place.ramLeftMb !== null ? `${gb(place.ramLeftMb)} system` : null].filter(Boolean).join(', ')}`
].join(', ');
const PLACE_NOTE = 'An estimate of the memory the model takes while it runs, and what is left of each memory in total. Other open apps use some of what is left.';
const Placement = ({ model }) => (
    <>
        {model.fit?.place && <Typography as="p" size="xxs" color="muted" title={PLACE_NOTE}>This computer: {placeWords(model.fit.place)}</Typography>}
        {model.pooled?.place && <Typography as="p" size="xxs" color="muted" title={`${PLACE_NOTE} Graphics memory is every pooled computer's together; system memory is the primary computer's.`}>Pooled ({model.pooled.names}): {placeWords(model.pooled.place)}</Typography>}
    </>
);

const speedWords = (range) => {
    if (!range) return null;
    const label = range[0] >= 30 ? 'Fast' : range[0] >= 10 ? 'Comfortable' : range[0] >= 3 ? 'Slow' : 'Very slow';
    return `${label} (about ${range[0]} to ${range[1]} tokens a second)`;
};

const timeLeft = (seconds) => {
    if (seconds === null || seconds === undefined) return '';
    if (seconds < 60) return 'less than a minute left';
    if (seconds < 3600) return `about ${Math.ceil(seconds / 60)} min left`;
    return `about ${(seconds / 3600).toFixed(1)} hours left`;
};


const Row = ({ children }) => (
    <Container layout="flex" justify="between" align="center" gap="sm" padding="none" width="100%" wrap={false}>{children}</Container>
);

const Stat = ({ label, value, note }) => (
    <Container layout="flex-column" gap="none" padding="none" minWidth="0">
        <Typography as="p" size="sm" color="muted">{label}</Typography>
        <Typography as="p" size="lg" weight="semibold">{value}</Typography>
        {note && <Typography as="p" size="xs" color="muted">{note}</Typography>}
    </Container>
);

const SectionTitle = ({ title, count, children }) => (
    <Container layout="flex" justify="between" align="center" gap="sm" padding="none" width="100%">
        <Container layout="flex" align="baseline" gap="sm" padding="none" wrap={false}>
            <Typography as="h2" size="md" weight="semibold" font="secondary">{title}</Typography>
            {count !== undefined && <Typography as="p" size="xs" color="muted">{count}</Typography>}
        </Container>
        {children}
    </Container>
);

const Loading = ({ text }) => (
    <Container layout="flex" align="center" gap="sm" padding="none" width="100%" wrap={false}>
        <CircularProgress size="xs" />
        <Typography as="p" size="xs" color="muted">{text}</Typography>
    </Container>
);

const Empty = ({ icon, title, text, children }) => (
    <Card layout="flex" align="center" justify="between" gap="md" padding="lg" width="100%">
        <Container layout="flex" align="center" gap="md" padding="none" wrap={false} minWidth="0">
            <Icon name={icon} size="sm" color="primary" />
            <Container layout="flex-column" gap="xs" padding="none" minWidth="0">
                <Typography as="h3" size="sm" weight="semibold">{title}</Typography>
                <Typography as="p" size="xs">{text}</Typography>
            </Container>
        </Container>
        {children}
    </Card>
);

const abilities = (model) => (model.capabilities || []).map((ability) => ABILITY_LABELS[ability]).filter(Boolean);
const cannotChat = (model) => (model.canChat ?? !(model.capabilities || []).includes('embedding')) === false;
const NoChatBadge = ({ size = 'xs' }) => <Badge size={size} color="warning" title="An embedding model. It turns text into numbers for searching and cannot hold a conversation, so the chat page does not offer it.">For search, cannot chat</Badge>;

// What an installed model is and can do, as badges. Other pages that show a model use these too.
export const ModelBadges = ({ model, size = 'xs', elsewhere = null }) => (
    <>
        {model.personal && <Badge size={size} color="primary">Yours, on {model.basedOn}</Badge>}
        {cannotChat(model) && <NoChatBadge size={size} />}
        {abilities(model).map((ability) => <Badge key={ability} size={size} title={ABILITY_NOTES[ability]}>{ability}</Badge>)}
        {elsewhere?.length > 0 && <Badge size={size} color="tertiary">Also on {elsewhere.join(', ')}</Badge>}
    </>
);

const DownloadsPanel = ({ jobs, canManage, onResume, onPause, onCancel }) => {
    const order = { downloading: 0, queued: 1, paused: 2, failed: 3 };
    const open = jobs
        .filter((job) => job.status in order)
        .sort((a, b) => order[a.status] - order[b.status] || new Date(a.createdAt) - new Date(b.createdAt));
    if (open.length === 0) return null;

    return (
        <Container as="section" layout="flex-column" gap="md" padding="none" width="100%">
            <SectionTitle title="Downloads" count={open.length}>
                <Typography as="p" size="xxs" color="muted">They carry on if you close this page.</Typography>
            </SectionTitle>
            <Card layout="flex-column" gap="lg" padding="lg" width="100%" wrap={false}>
                {open.map((job, index) => (
                    <Fragment key={job.id}>
                        {index > 0 && <Divider />}
                        <Container layout="flex-column" gap="sm" padding="none" width="100%" minWidth="0">
                            <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                                <Container layout="flex-column" gap="none" padding="none" minWidth="0">
                                    <Typography as="h3" size="sm" weight="semibold" font="monospace">{job.model}</Typography>
                                    <Typography as="p" size="xs">
                                        {job.status === 'queued' && 'Waiting for its turn'}
                                        {job.status === 'paused' && `Paused at ${job.percent}%`}
                                        {job.status === 'failed' && 'Stopped'}
                                        {job.status === 'downloading' && job.stalled && `Waiting at ${job.percent}%`}
                                        {job.status === 'downloading' && !job.stalled && [
                                            `${job.percent}%`,
                                            job.totalBytes ? `${gbFromBytes(job.completedBytes)} of ${gbFromBytes(job.totalBytes)}` : null,
                                            job.speedBps ? `${(job.speedBps / 1048576).toFixed(1)} MB a second` : null,
                                            timeLeft(job.etaSeconds)
                                        ].filter(Boolean).join(' · ')}
                                    </Typography>
                                </Container>
                                {canManage && (
                                    <Container layout="flex" align="center" gap="xs" padding="none">
                                        {job.status === 'downloading' && (
                                            <Button size="sm" onClick={() => onPause(job)}>Pause</Button>
                                        )}
                                        {(job.status === 'paused' || (job.status === 'failed' && RESUMABLE.includes(job.error?.code))) && (
                                            <Button size="sm" onClick={() => onResume(job)}>Resume</Button>
                                        )}
                                        <Button size="sm" variant="ghost" onClick={() => onCancel(job)}>
                                            {job.status === 'failed' ? 'Remove from list' : 'Cancel'}
                                        </Button>
                                    </Container>
                                )}
                            </Container>
                            <ProgressBar
                                value={job.percent}
                                size="sm"
                                color={job.status === 'failed' ? 'error' : job.status === 'paused' || job.stalled ? 'warning' : 'primary'}
                                animated={job.status === 'downloading' && !job.stalled}
                                width="100%"
                            />
                            {job.stalled && (
                                <Typography as="p" size="xs" color="warning">
                                    No data is arriving. Check the internet connection. The download carries on by itself when
                                    the connection is back, or you can pause it.
                                </Typography>
                            )}
                            {job.error && <Typography as="p" size="xs" color="error">{job.error.message} {job.error.action}</Typography>}
                        </Container>
                    </Fragment>
                ))}
            </Card>
        </Container>
    );
};

// Models that run on another company's computers with the person's own key. Ollama comes first, because it runs the
// models from the same library that are too large to download; the other services follow.
// Training: a person teaches a model on one of their own computers. The tab lists every model downloaded on the chosen
// computer with whether it can be trained there and, if not, exactly why; any other model can be brought in by its name
// on Hugging Face. The desktop app on that computer does the work, and the result becomes one of its models.
const TRAIN_LIVE = ['queued', 'setting-up', 'scoring', 'training', 'saving'];
const TRAIN_STATUS = { queued: ['Waiting', 'default'], 'setting-up': ['Setting up', 'primary'], scoring: ['Asking the model', 'primary'], training: ['Training', 'primary'], saving: ['Saving', 'primary'], done: ['Trained', 'success'], failed: ['Failed', 'error'], stopped: ['Stopped', 'default'] };
// Stage 6B's scores beside each model: a badge for the overall score and one line of the kinds of work.
const SCORE_NAMES = { skills: 'Skills', functions: 'Functions', instructions: 'Instructions', people: 'People', explaining: 'Explaining', honesty: 'Honesty', builds: 'Builds', planning: 'Planning', reviewing: 'Reviewing' };
const scoreLine = (scores) => `${Object.entries(scores.kinds).filter(([kind]) => SCORE_NAMES[kind]).map(([kind, value]) => `${SCORE_NAMES[kind]} ${(scores.guessed || []).includes(kind) ? '~' : ''}${value}`).join(' · ')} · ${scores.estimated ? `estimated from ${scores.from.slice(0, 3).join(', ') || 'similar models'}` : `Mollama's benchmarks${scores.date ? `, ${scores.date}` : ''}${(scores.guessed || []).length ? ' (~ estimated)' : ''}`}`;
const scoreTitle = (scores) => (scores.estimated ? 'Not measured yet: estimated from models of the same family and size, out of 100.' : 'How it did in Mollama\'s own benchmarks, out of 100: the average of the kinds of work below.');
const TRAIN_VERDICTS = {
    ready: ['Can be trained here', 'success'], card: ['Needs a larger graphics card', 'warning'], memory: ['Needs more memory', 'warning'], place: ['This computer is not ready', 'warning'],
    terms: ['Its makers ask for a sign-up first', 'default'], kind: ['Not supported yet', 'default'], origin: ['Original not found', 'default'], other: ['Cannot be trained', 'default']
};
// A gated model (Meta's Llama, Google's Gemma 3) is downloaded with the person's own Hugging Face key, after they
// agreed to its makers' terms on its page there. The key is kept sealed on the server and never shown again.
export const HubKeyCard = ({ sources = [], onSaved }) => {
    const { success, error: notifyError } = useNotification();
    const [held, setHeld] = useState(undefined);
    const [key, setKey] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => { trainingService.hubKey().then((found) => setHeld(found.key)).catch(() => setHeld(null)); }, []);
    const save = async () => {
        setBusy(true);
        try {
            setHeld((await trainingService.saveHubKey(key.trim())).key);
            setKey('');
            success('Your Hugging Face key is saved.');
            onSaved?.();
        } catch (error) {
            notifyError(describeError(error, 'The key could not be saved.'));
        } finally {
            setBusy(false);
        }
    };
    const remove = async () => {
        setBusy(true);
        try {
            setHeld((await trainingService.removeHubKey()).key);
            onSaved?.();
        } catch (error) {
            notifyError(describeError(error, 'The key could not be removed.'));
        } finally {
            setBusy(false);
        }
    };
    if (held === undefined) return null;
    return (
        <Card layout="flex-column" gap="xs" padding="md" width="100%" wrap={false}>
            <Typography as="h3" size="sm" weight="semibold">Models whose makers ask you to agree first</Typography>
            <Typography as="p" size="xs" color="muted">
                {`${sources.length ? sources.join(', ') : 'Some models'} can be downloaded only by a Hugging Face account that agreed to the makers' terms. Mollama cannot agree for you: open the model's page on Hugging Face, sign in and agree there (some makers take a while to let you in). Then make a key with read access under Settings, Access Tokens, and give it here.`}
            </Typography>
            {held ? (
                <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                    <Typography size="xs">{`A key of ${held.account || 'your account'} is kept sealed and used only to download these models for training.`}</Typography>
                    <Button size="xs" flat disabled={busy} onClick={remove}>Remove it</Button>
                </Container>
            ) : (
                <Container layout="flex" align="end" gap="sm" padding="none" width="100%" wrap={false}>
                    <Input size="sm" type="password" label="Your Hugging Face key" placeholder="hf_…" value={key} onChange={(value) => setKey(value?.target ? value.target.value : value)} width="100%" autoComplete="off" />
                    <Button size="sm" color="primary" disabled={busy || !/^hf_w{20,}$/.test(key.trim())} onClick={save}>Save</Button>
                </Container>
            )}
        </Card>
    );
};
const TRAIN_EXAMPLE = 'What should you do when you are not sure of an answer?\nSay that I am not sure, and ask one question that would settle it.\n\nHow long should your answers be?\nAs short as they can be while still answering fully.';
const spanOf = (seconds) => (seconds >= 90 ? `${Math.round(seconds / 60)} min` : `${seconds} s`);
const TRAIN_HELD = { '4bit': '4 bits', '8bit': '8 bits', none: 'full precision' };
// How many lessons the box holds and how long the longest is: what the run's own numbers are worked out from.
const lessonShape = (text) => {
    const rows = /^\s*\{/.test(text) ? text.split('\n').filter((line) => line.trim().startsWith('{')) : text.split(/\n\s*\n/).filter((block) => block.trim());
    return { count: rows.length, longest: rows.reduce((most, row) => Math.max(most, row.length), 0) };
};
// A run's main settings in one line.
const runLine = (set) => `Adapter of size ${set.r}${set.alpha !== set.r ? ` (strength ${set.alpha})` : ''}${set.parts === 'all' ? ' on every layer' : ''}, held at ${TRAIN_HELD[set.quantization] || set.quantization} · ${set.epochs} ${set.epochs === 1 ? 'pass' : 'passes'} · ${set.batch} ${set.batch === 1 ? 'lesson' : 'lessons'} per step${set.accumulate > 1 ? `, ${set.accumulate} steps added up` : ''} · step size ${set.lr}${set.seed !== undefined ? ` · seed ${set.seed}` : ''}`;
// One setting of a run: its name, where its value came from, what it does in plain words, and its control.
const TrainSetting = ({ one, value, mine, fitted, locked, onChange, onReset }) => {
    const [text, setText] = useState(String(value));
    useEffect(() => { setText((now) => (now.trim() !== '' && Number(now) === value ? now : String(value))); }, [value]);
    const fits = (number) => Number.isFinite(number) && number >= one.min && number <= one.max && (!one.whole || Number.isInteger(number));
    const bad = one.type === 'number' && text.trim() !== '' && !fits(Number(text));
    const type = (event) => {
        const raw = event?.target ? event.target.value : String(event ?? '');
        setText(raw);
        if (raw.trim() !== '' && fits(Number(raw)) && Number(raw) !== value) onChange(Number(raw));
    };
    const where = mine ? 'You set this' : fitted ? 'Chosen to fit this graphics card' : one.from === 'kind' ? 'From what you are teaching' : one.from === 'lessons' ? 'Worked out from your lessons' : 'The usual value';
    return (
        <Container layout="flex-wrap" align="start" justify="between" gap="sm" padding="none" width="100%">
            <Container layout="flex-column" gap="xs" padding="none" minWidth="14rem" flexFill>
                <Container layout="flex-wrap" align="center" gap="xs" padding="none">
                    <Typography size="xs" weight="semibold">{one.label}</Typography>
                    <Badge size="xs" color={mine ? 'primary' : fitted ? 'tertiary' : 'default'}>{where}</Badge>
                </Container>
                <Typography as="p" size="xxs" color="muted">{one.about}</Typography>
            </Container>
            <Container layout="flex-column" align="end" gap="xs" padding="none" minWidth="9rem">
                {one.type === 'switch' && <Switch size="sm" checked={value === true} disabled={locked} aria-label={one.label} onChange={(next) => onChange(typeof next === 'boolean' ? next : Boolean(next?.target?.checked))} />}
                {one.type === 'choice' && (
                    <ButtonGroup size="xs" justify="end" selectable={false}>
                        {one.options.map(([id, label]) => <Button key={id} size="xs" selected={value === id} disabled={locked} onClick={() => onChange(id)}>{label}</Button>)}
                    </ButtonGroup>
                )}
                {one.type === 'number' && (
                    <Input type="number" size="xs" width="9rem" value={text} disabled={locked} aria-label={one.label} validationState={bad ? 'error' : 'default'} helpText={bad ? `${one.whole ? 'A whole number from' : 'From'} ${one.min} to ${one.max}` : ''} onChange={type} onBlur={() => { if (text.trim() === '' || bad) setText(String(value)); }} />
                )}
                {one.type === 'strengths' && one.parts.map(([part, label]) => (
                    <Container key={part} layout="flex" align="center" justify="end" gap="xs" padding="none" wrap={false}>
                        <Typography size="xxs" color="muted">{label}</Typography>
                        <ButtonGroup size="xs" justify="end" selectable={false}>
                            {[[0.25, '¼'], [0.5, '½'], [1, '1'], [2, '2']].map(([share, text]) => <Button key={share} size="xs" selected={(value?.[part] ?? 1) === share} disabled={locked} onClick={() => { const next = { ...(value || {}), [part]: share }; if (share === 1) delete next[part]; onChange(next); }}>{text}</Button>)}
                        </ButtonGroup>
                    </Container>
                ))}
                {one.type === 'number' && one.picks && (
                    <ButtonGroup size="xs" justify="end" selectable={false}>
                        {one.picks.map(([pick, label]) => <Button key={label} size="xs" selected={value === pick} disabled={locked} onClick={() => onChange(pick)}>{label}</Button>)}
                    </ButtonGroup>
                )}
                {mine && !locked && <Button size="xs" variant="ghost" onClick={onReset}>Back to the usual</Button>}
            </Container>
        </Container>
    );
};
// Two models trained on this computer from the same original, merged into one there. Only runs whose adapter the
// computer kept can be merged; the rest are listed with why not.
const TrainMerge = ({ runs, deviceId, onStarted }) => {
    const { success, error: notifyError } = useNotification();
    const [pair, setPair] = useState({ first: '', second: '', name: '' });
    const [busy, setBusy] = useState(false);
    const done = runs.filter((run) => run.status === 'done' && run.device === deviceId && !run.merged);
    const mergeable = done.filter((run) => run.adapter);
    const first = mergeable.find((run) => run.id === pair.first);
    const partners = mergeable.filter((run) => run.id !== pair.first && (!first || run.base === first.base));
    if (done.length < 2) return null;
    const start = async () => {
        setBusy(true);
        try {
            await trainingService.merge(pair);
            success(`${pair.name} is being merged on this computer.`);
            setPair({ first: '', second: '', name: '' });
            onStarted?.();
        } catch (error) {
            notifyError(describeError(error, 'The merge could not start.'));
        } finally {
            setBusy(false);
        }
    };
    return (
        <Card layout="flex-column" gap="sm" padding="md" width="100%" wrap={false}>
            <Typography as="h3" size="sm" weight="semibold">Merge two trained models</Typography>
            <Typography as="p" size="xs" color="muted">Two models trained here from the same original become one that has learned both. In a test here, the merged model gave the facts of one training word for word and kept the other's habit only loosely, so try it in a chat before keeping it.</Typography>
            {mergeable.length < 2 ? (
                <Typography as="p" size="xs" color="muted">{`${done.length - mergeable.length} of your finished trainings were made before this computer kept what each training learned. Train again with the desktop app's latest version to merge them.`}</Typography>
            ) : (
                <>
                    <Container layout="flex" gap="sm" padding="none" width="100%">
                        <Select size="sm" label="First" width="200px" value={pair.first} options={mergeable.map((run) => ({ value: run.id, label: `${run.name} · ${run.kind}` }))} onChange={(value) => setPair((now) => ({ ...now, first: String(value), second: '' }))} />
                        <Select size="sm" label="Second" width="200px" value={pair.second} disabled={!first} options={partners.map((run) => ({ value: run.id, label: `${run.name} · ${run.kind}` }))} onChange={(value) => setPair((now) => ({ ...now, second: String(value) }))} helpText={first && partners.length === 0 ? `No other training here started from ${first.base}.` : ''} />
                        <Input size="sm" label="Name of the merged model" width="200px" value={pair.name} onChange={(value) => setPair((now) => ({ ...now, name: (value?.target ? value.target.value : value).toLowerCase() }))} />
                    </Container>
                    <Container layout="flex" justify="end" padding="none" width="100%">
                        <Button size="sm" color="primary" disabled={busy || !pair.first || !pair.second || !/^[a-z0-9][a-z0-9-]{1,38}$/.test(pair.name)} onClick={start}>Merge</Button>
                    </Container>
                </>
            )}
        </Card>
    );
};
export const TrainTab = ({ device }) => {
    const { success, error: notifyError, confirm } = useNotification();
    const [runs, setRuns] = useState(null);
    const [listed, setListed] = useState(null);
    const [chosen, setChosen] = useState(null);
    const [other, setOther] = useState('');
    const [form, setForm] = useState({ kind: 'habits', name: '', lessons: '' });
    const [fit, setFit] = useState(null);
    const [busy, setBusy] = useState(false);
    const [changed, setChanged] = useState({});
    const [open, setOpen] = useState(false);
    const [plan, setPlan] = useState(null);
    const [planProblem, setPlanProblem] = useState(null);

    const loadRuns = useCallback(() => trainingService.list().then(setRuns).catch((error) => { setRuns((current) => current || { kinds: [], groups: [], settings: [], trainings: [], limits: {} }); notifyError(describeError(error, 'Your trainings could not be loaded.')); }), []);
    const loadModels = useCallback(() => trainingService.models(device.id, 'habits').then(setListed).catch((error) => { setListed({ computer: { name: device.name, ready: false, reason: null }, models: [] }); notifyError(describeError(error, 'This computer\'s models could not be read.')); }), [device.id]);
    useEffect(() => { loadRuns(); }, [loadRuns]);
    useEffect(() => { setListed(null); setChosen(null); loadModels(); }, [loadModels]);
    const live = (runs?.trainings || []).some((one) => TRAIN_LIVE.includes(one.status));
    useEffect(() => {
        if (!live) return undefined;
        const timer = setInterval(loadRuns, 3000);
        return () => clearInterval(timer);
    }, [live, loadRuns]);
    // What the model being looked at would take of this computer: the chosen one, or the one being typed.
    const looking = chosen?.source || other.trim();
    useEffect(() => {
        setFit(null);
        if (chosen || !/^(https?:\/\/huggingface\.co\/)?[\w.-]+\/[\w.-]+\/?$/i.test(looking)) return undefined;
        let current = true;
        const timer = setTimeout(() => trainingService.check(device.id, looking, form.kind).then((found) => { if (current) setFit(found); }).catch(() => {}), 600);
        return () => { current = false; clearTimeout(timer); };
    }, [device.id, looking, form.kind, Boolean(chosen)]);
    // The run as it would be right now: every setting's value, how often the adapter is changed, and whether it fits.
    const shape = useMemo(() => lessonShape(form.lessons), [form.lessons]);
    useEffect(() => {
        if (!chosen) { setPlan(null); setPlanProblem(null); return undefined; }
        let current = true;
        const timer = setTimeout(() => trainingService.plan({ device: device.id, base: chosen.source, kind: form.kind, ...shape, settings: changed })
            .then((found) => { if (current) { setPlan(found); setPlanProblem(null); } })
            .catch((error) => { if (current) setPlanProblem(describeError(error, 'This run could not be worked out.')); }), 300);
        return () => { current = false; clearTimeout(timer); };
    }, [device.id, chosen?.source, form.kind, shape.count, shape.longest, changed]);

    if (runs === null || listed === null) return <Loading text="Reading this computer's models…" />;
    const kind = runs.kinds.find((one) => one.id === form.kind) || null;
    const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value?.target ? value.target.value : value }));
    const pick = (source, label) => {
        setChosen({ source, label });
        setForm((current) => ({ ...current, name: current.name || `my-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30)}` }));
    };
    const start = async () => {
        setBusy(true);
        try {
            const { unread } = await trainingService.start({ device: device.id, base: chosen.source, ...form, ...(mine > 0 ? { settings: changed } : {}) });
            success(`Training has started on ${device.name}.${unread ? ` ${unread} ${unread === 1 ? 'lesson' : 'lessons'} could not be read and ${unread === 1 ? 'was' : 'were'} left out.` : ''}`);
            setChosen(null);
            setForm((current) => ({ ...current, name: '', lessons: '' }));
            await loadRuns();
        } catch (error) {
            notifyError(describeError(error, 'The training could not be started.'));
        }
        setBusy(false);
    };
    const stop = async (job) => {
        if (!await confirm(`Stop training ${job.name}? What it has learned so far is thrown away.`, { confirmLabel: 'Stop', color: 'error' })) return;
        await trainingService.stop(job.id).catch((error) => notifyError(describeError(error, 'The training could not be stopped.')));
        loadRuns();
    };
    const remove = async (job) => {
        await trainingService.remove(job.id).catch((error) => notifyError(describeError(error, 'This could not be removed from the list.')));
        loadRuns();
    };
    const gained = (job, key, of) => (job.after ? `${job.before ? `${job.before[key]} → ` : ''}${job.after[key]} of ${job.after[of]}` : job.before ? `${job.before[key]} of ${job.before[of]} before training` : null);
    const words = shape.count;
    const mine = Object.keys(changed).length;

    return (
        <>
            <Card layout="flex-column" gap="sm" padding="lg" width="100%" wrap={false}>
                <Typography as="h3" size="sm" weight="semibold">Teach a model your own lessons</Typography>
                <Typography as="p" size="xs" color="muted">1. Pick a model below, or bring another one in. 2. Give it lessons: a question and the answer you want, many times over. 3. {device.name} trains it on its own graphics card and adds the result to its models, ready to pick in a chat. Nothing is sent anywhere else.</Typography>
                {listed.computer.reason && <Typography as="p" size="xs" color={listed.computer.ready ? 'muted' : 'warning'}>{listed.computer.reason}</Typography>}
            </Card>

            {chosen && (
                <Card layout="flex-column" gap="md" padding="lg" width="100%" wrap={false}>
                    <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                        <Typography as="h3" size="sm" weight="semibold">Teach {chosen.label}</Typography>
                        <Button size="xs" variant="ghost" onClick={() => setChosen(null)}>Choose another model</Button>
                    </Container>
                    <Container layout="flex-column" gap="xs" padding="none" width="100%">
                        <Typography size="sm" weight="semibold">What to teach</Typography>
                        <ButtonGroup size="sm" justify="start" selectable={false}>
                            {runs.kinds.map((one) => <Button key={one.id} size="sm" selected={form.kind === one.id} onClick={() => set('kind')(one.id)}>{one.label}</Button>)}
                        </ButtonGroup>
                        {kind && <Typography as="p" size="xs" color="muted">{kind.about}</Typography>}
                        {plan?.base && <Typography as="p" size="xs" color="muted">{(plan.base.parameters / 1e9).toFixed(1)}B parameters · {gb(plan.needs.downloadMb)} downloaded to {device.name} the first time{plan.base.licence ? ` · licence ${plan.base.licence}` : ''}</Typography>}
                        {plan && !plan.fits && <Typography as="p" size="xs" color="warning">{plan.reason}</Typography>}
                    </Container>
                    <Container layout="flex-column" gap="xs" padding="none" width="100%">
                        <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                            <Typography size="sm" weight="semibold">How it will train</Typography>
                            <Container layout="flex" align="center" gap="xs" padding="none">
                                {mine > 0 && <Button size="xs" variant="ghost" onClick={() => setChanged({})}>Back to the usual settings</Button>}
                                <Button size="xs" variant="ghost" onClick={() => setOpen((now) => !now)}>{open ? 'Hide the settings' : mine > 0 ? `Settings (${mine} changed)` : 'See and change the settings'}</Button>
                            </Container>
                        </Container>
                        {plan && <Typography as="p" size="xs" color="muted">{runLine(plan.settings)}</Typography>}
                        {plan && (
                            <Typography as="p" size="xs" color="muted">
                                {shape.count > 0 ? `${shape.count} of your lessons` : 'Your lessons'}{plan.settings.ordinary > 0 ? ` and ${plan.settings.ordinary} everyday questions the model answers itself` : ''}{plan.updates !== null ? ` · the adapter is changed about ${plan.updates.toLocaleString()} times` : ''}{plan.needs ? ` · about ${gb(plan.needs.gpuMb)} on the graphics card` : ''}
                            </Typography>
                        )}
                        {planProblem && <Typography as="p" size="xs" color="error">{planProblem}</Typography>}
                        {(plan?.notes || []).map((note) => <Typography key={note} as="p" size="xs" color="warning">{note}</Typography>)}
                    </Container>
                    {open && plan && (
                        <Container layout="flex-column" gap="md" padding="none" width="100%">
                            <Typography as="p" size="xs" color="muted">These are the settings of Soup, the open-source trainer that {device.name} runs, in plain words. A value you leave alone is chosen for you: from what you are teaching, from your lessons, from what fits this graphics card, or the value that worked in our own tests. The settings Soup itself marks as not working yet are left out.</Typography>
                            {!plan.canChange && <Typography as="p" size="xs" color="warning">Changing a setting needs a newer Mollama desktop app on {device.name} (1.0.22 or later). Until it is updated, a run uses the values shown here.</Typography>}
                            {runs.groups.map((group) => (
                                <Fragment key={group.id}>
                                    <Divider />
                                    <Container layout="flex-column" gap="none" padding="none" width="100%">
                                        <Typography size="sm" weight="semibold">{group.label}</Typography>
                                        <Typography as="p" size="xs" color="muted">{group.about}</Typography>
                                    </Container>
                                    {runs.settings.filter((one) => one.group === group.id).map((one) => (
                                        <TrainSetting
                                            key={one.id}
                                            one={one}
                                            value={plan.settings[one.id]}
                                            mine={Object.hasOwn(changed, one.id)}
                                            fitted={(plan.fitted || []).includes(one.id)}
                                            locked={!plan.canChange}
                                            onChange={(value) => setChanged((now) => ({ ...now, [one.id]: value }))}
                                            onReset={() => setChanged(({ [one.id]: gone, ...rest }) => rest)}
                                        />
                                    ))}
                                </Fragment>
                            ))}
                            <Divider />
                        </Container>
                    )}
                    <Input
                        label="Lessons"
                        helpText={`A question, then its answer on the next line, and a blank line between lessons. At least ${runs.limits.least}. Ask each thing in several wordings: one lesson alone does not stick.${words ? ` ${words} so far.` : ''}`}
                        multiline
                        rows={8}
                        value={form.lessons}
                        onChange={set('lessons')}
                        width="100%"
                    />
                    {!form.lessons.trim() && (
                        <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                            <Typography as="p" size="xs" color="muted">Not sure how lessons look?</Typography>
                            <Button size="xs" variant="ghost" onClick={() => set('lessons')(TRAIN_EXAMPLE)}>Show me two</Button>
                        </Container>
                    )}
                    <Input label="Name for the trained model" helpText="Small letters, digits and hyphens. It appears under this name among this computer's models." value={form.name} onChange={set('name')} width="100%" />
                    <Container layout="flex" justify="end" padding="none" width="100%">
                        <Button size="sm" color="primary" disabled={busy || !plan?.fits || Boolean(planProblem) || !form.name.trim() || !form.lessons.trim()} onClick={start}>
                            <Icon name="FiPlay" size="xs" />Start training
                        </Button>
                    </Container>
                </Card>
            )}

            {!chosen && (
                <>
                    <SectionTitle title={`Models on ${device.name}`} count={listed.models.length} />
                    {listed.models.length === 0 && <Empty icon="FiBox" title="Nothing is downloaded on this computer yet" text="Download a model from the Download section, or bring one in below." />}
                    {listed.models.map((model) => {
                        const [label, color] = TRAIN_VERDICTS[model.state] || TRAIN_VERDICTS.other;
                        return (
                            <Card key={model.name} layout="flex-column" gap="xs" padding="md" width="100%" wrap={false}>
                                <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                                    <Container layout="flex" align="center" gap="sm" padding="none" minWidth="0">
                                        <Typography as="h3" size="sm" weight="semibold" truncate>{model.name}</Typography>
                                        <Badge size="xs" color={color}>{label}</Badge>
                                        {Number.isFinite(model.scores?.overall) && <Badge size="xs" color={model.scores.overall >= 85 ? 'success' : model.scores.overall >= 65 ? 'default' : 'warning'} title={scoreTitle(model.scores)}>{model.scores.estimated ? 'About ' : 'Score '}{model.scores.overall}</Badge>}
                                    </Container>
                                    {model.state === 'ready' && <Button size="xs" color="primary" onClick={() => pick(model.source, model.name.split(':')[0])}>Train this</Button>}
                                </Container>
                                <Typography as="p" size="xxs" color="muted">
                                    {gb(model.sizeMb)} on this computer{model.parameters ? ` · ${(model.parameters / 1e9).toFixed(1)}B parameters` : ''}{model.source ? ` · trained from its makers' original, ${model.source}` : ''}{model.state === 'ready' && model.needs ? ` (${gb(model.needs.downloadMb)} more to download)` : ''}
                                </Typography>
                                {model.scores && <Typography as="p" size="xxs" color="muted">{scoreLine(model.scores)}</Typography>}
                                {model.reason && <Typography as="p" size="xs">{model.reason}</Typography>}
                                {model.part === 'text' && <Typography as="p" size="xs" color="muted">It also takes pictures or sound. Training teaches its text part, and the model it makes reads text only.</Typography>}
                                {model.state === 'card' && <Typography as="p" size="xs" color="muted">{model.rent ? `A rented ${model.rent.name} (${gb(model.rent.memoryMb)}, ${formatMoney(model.rent.price)} an hour) would train it.` : `A graphics card with about ${gb(model.cardMb)} would train it.`} Training on a rented card is not built yet: the trained model, several GB, has to be brought back to this computer, and that part is not done. Until then, train a smaller model here{model.habitsFit ? ', or teach this one habits, which fits' : ''}.</Typography>}
                            </Card>
                        );
                    })}

                    {(listed.models.some((one) => one.state === 'terms') || fit?.lacks === 'terms') && <HubKeyCard sources={[...new Set([...listed.models.filter((one) => one.state === 'terms').map((one) => one.source || one.name), ...(fit?.lacks === 'terms' && fit.base ? [fit.base.source] : [])])]} onSaved={() => { loadModels(); setOther((now) => `${now}`); }} />}
                    <Card layout="flex-column" gap="sm" padding="lg" width="100%" wrap={false}>
                        <Typography as="h3" size="sm" weight="semibold">Bring another model</Typography>
                        <Typography as="p" size="xs" color="muted">Any chat model published on Hugging Face in its makers' original form can be trained. Open its page there, copy its name (its maker, a slash and its name) or the page's address, and paste it here. It is downloaded to {device.name} when training starts.</Typography>
                        <Input label="Its name on Hugging Face" helpText="For example Qwen/Qwen2.5-7B-Instruct." value={other} onChange={(value) => setOther(value?.target ? value.target.value : value)} width="100%" />
                        {fit?.base && <Typography as="p" size="xs" color="muted">{fit.base.label}: {(fit.base.parameters / 1e9).toFixed(1)}B parameters · about {gb(fit.needs.gpuMb)} on the graphics card · {gb(fit.needs.downloadMb)} to download{fit.base.licence ? ` · licence ${fit.base.licence}` : ''}</Typography>}
                        {fit && !fit.fits && <Typography as="p" size="xs" color="warning">{fit.reason}</Typography>}
                        {fit && !fit.fits && fit.lacks === 'card' && <Typography as="p" size="xs" color="muted">A rented graphics card with about {gb(fit.needs.gpuMb)} would train it. Renting one for a run is coming to Mollama.</Typography>}
                        <Container layout="flex" justify="end" padding="none" width="100%">
                            <Button size="sm" color="primary" disabled={!fit?.fits} onClick={() => pick(fit.base.source, fit.base.label)}>Train this</Button>
                        </Container>
                    </Card>
                </>
            )}

            {runs.trainings.length > 0 && <SectionTitle title="Your trainings" count={runs.trainings.length} />}
            <TrainMerge runs={runs.trainings} deviceId={device.id} onStarted={loadRuns} />
            {runs.trainings.map((job) => {
                const [label, color] = TRAIN_STATUS[job.status] || [job.status, 'default'];
                const running = TRAIN_LIVE.includes(job.status);
                return (
                    <Card key={job.id} layout="flex-column" gap="sm" padding="lg" width="100%" wrap={false}>
                        <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                            <Container layout="flex" align="center" gap="sm" padding="none" minWidth="0">
                                <Typography as="h3" size="sm" weight="semibold" truncate>{job.name}</Typography>
                                <Badge size="xs" color={color}>{label}</Badge>
                            </Container>
                            {running
                                ? <Button size="xs" variant="ghost" color="error" onClick={() => stop(job)}>Stop</Button>
                                : <Button size="xs" variant="ghost" title="Remove from this list" aria-label={`Remove ${job.name} from this list`} onClick={() => remove(job)}><Icon name="FiX" size="xs" /></Button>}
                        </Container>
                        <Typography as="p" size="xxs" color="muted">
                            {String(job.base).split('/').pop()} · {job.kind === 'facts' ? 'Facts' : 'Habits'} · {job.lessons} lessons{job.seconds ? ` · ${spanOf(job.seconds)}` : ''}
                        </Typography>
                        {job.settings && <Typography as="p" size="xxs" color="muted">{runLine(job.settings)}</Typography>}
                        {running && (
                            <Container layout="flex-column" gap="xs" padding="none" width="100%">
                                <ProgressBar size="xs" width="100%" value={job.percent} color="primary" aria-label={`${job.name}: ${job.percent}% done`} />
                                <Typography as="p" size="xs" color="muted">{job.stage || 'Working'}</Typography>
                            </Container>
                        )}
                        {gained(job, 'recalled', 'of') && <Typography as="p" size="xs">Gives back its lessons, nearly word for word: {gained(job, 'recalled', 'of')} asked</Typography>}
                        {gained(job, 'kept', 'keptOf') && <Typography as="p" size="xs">Still knows what it knew: {gained(job, 'kept', 'keptOf')} asked</Typography>}
                        {job.status === 'done' && <Typography as="p" size="xs" color="muted">Pick {job.name} in a chat on that computer to use it. It is also under Installed.</Typography>}
                        {job.detail && job.status !== 'done' && <Typography as="p" size="xs" color={job.status === 'failed' ? 'error' : 'muted'}>{job.detail}</Typography>}
                    </Card>
                );
            })}
        </>
    );
};

export const OnlineTab = () => {
    const { success, error: notifyError, confirm } = useNotification();
    const [providers, setProviders] = useState(null);
    const [suggested, setSuggested] = useState([]);
    const [chosen, setChosen] = useState(null);
    const [key, setKey] = useState('');
    const [busy, setBusy] = useState(null);

    useEffect(() => {
        providerService.list()
            .then((listed) => { setProviders(listed.providers); setSuggested(listed.suggested); })
            .catch((error) => { setProviders([]); notifyError(describeError(error, 'Your online services could not be loaded.')); });
    }, []);

    const replace = (provider) => setProviders((current) => current.map((one) => (one.id === provider.id ? provider : one)));
    const connected = (id) => (providers || []).find((provider) => provider.kind === id) || null;
    const run = async (id, work, fallback) => {
        setBusy(id);
        try {
            await work();
        } catch (error) {
            notifyError(describeError(error, fallback));
        }
        setBusy(null);
    };
    const save = () => run(chosen.id, async () => {
        const existing = connected(chosen.id);
        const { provider } = existing ? await providerService.replaceKey(existing.id, key.trim()) : await providerService.add(chosen.id, key.trim());
        if (existing) replace(provider);
        else setProviders((current) => [...current, provider]);
        if (provider.health.state === 'healthy') success(`${provider.name} is connected. Its models are in the model picker of every chat.`);
        setKey('');
        if (provider.health.state === 'healthy') setChosen(null);
    }, 'The key could not be saved.');
    const check = (provider) => run(provider.id, async () => replace((await providerService.check(provider.id)).provider), 'This service could not be checked.');
    const remove = async (provider) => {
        if (!await confirm(`Remove ${provider.name}? Its models leave the model picker, and its key is deleted from Mollama.`, { confirmLabel: 'Remove', color: 'error' })) return;
        run(provider.id, async () => {
            await providerService.remove(provider.id);
            setProviders((current) => current.filter((one) => one.id !== provider.id));
        }, 'This service could not be removed.');
    };

    if (providers === null) return <Loading text="Loading your online services…" />;
    const cloud = providers.find((provider) => provider.cloud) || null;
    const keyed = providers.filter((provider) => !provider.cloud);
    const others = suggested.filter((entry) => !connected(entry.id));
    const perMillion = (dollars) => (dollars === null || dollars === undefined ? '' : `$${dollars.toFixed(dollars < 1 ? 3 : 2)}`);

    const keyForm = (entry) => (
        <Card layout="flex-column" gap="md" padding="lg" width="100%" maxWidth="720px" wrap={false}>
            <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                <Container layout="flex" align="center" gap="sm" padding="none" wrap={false} minWidth="0">
                    <Icon name={PROVIDER_ICONS[entry.id] || 'FiCloud'} size="sm" color="primary" />
                    <Container layout="flex-column" gap="none" padding="none" minWidth="0">
                        <Typography as="h3" size="sm" weight="semibold">Getting a key for {entry.name}</Typography>
                        <Typography as="p" size="xxs" color="muted">{entry.key.cost}</Typography>
                    </Container>
                </Container>
                <Button size="sm" title="Opens in a new tab" onClick={() => window.open(entry.key.page, '_blank', 'noopener')}>
                    <Icon name="FiExternalLink" size="xs" />Open the key page
                </Button>
            </Container>
            <Container layout="flex-column" gap="xs" padding="none" width="100%">
                {entry.key.steps.map((step, index) => <Typography key={step} as="p" size="xs">{index + 1}. {step}</Typography>)}
            </Container>
            <Container layout="flex" align="end" gap="sm" padding="none" width="100%" wrap={false}>
                <Input size="sm" label="Key" type="password" value={key} onChange={(e) => setKey(e.target.value)} width="100%" />
                <Button size="sm" color="secondary" variant="solid" disabled={busy === entry.id || key.trim().length < 8} onClick={save}>
                    <Icon name="FiCheck" size="xs" />{busy === entry.id ? 'Checking…' : 'Connect'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setChosen(null); setKey(''); }}>Cancel</Button>
            </Container>
            <Typography as="p" size="xxs" color="muted">The key is stored sealed on Mollama&apos;s server and is never shown again. Chats on these models are sent to {entry.name} and billed to your account there.</Typography>
        </Card>
    );

    const connectedCard = (provider) => (
        <Card key={provider.id} layout="flex-column" gap="sm" padding="lg" width="100%" height="100%" minWidth="0" wrap={false}>
            <Row>
                <Container layout="flex" align="center" gap="sm" padding="none" wrap={false} minWidth="0">
                    <Icon name={PROVIDER_ICONS[provider.kind] || 'FiCloud'} size="sm" color="primary" />
                    <Typography as="h3" size="sm" weight="semibold">{provider.name}</Typography>
                </Container>
                <Badge size="xs" color={PROVIDER_COLORS[provider.health.state] || 'error'}>{provider.health.label}</Badge>
            </Row>
            <Typography as="p" size="xs">{provider.modelCount === 1 ? '1 model' : `${provider.modelCount} models`} in the model picker of every chat</Typography>
            {provider.health.needs.map((need) => <Typography key={need} as="p" size="xs">{need}</Typography>)}
            <Container padding="none" flexFill />
            <Container layout="flex" align="center" justify="end" gap="xs" padding="none" width="100%">
                <Button size="sm" variant="ghost" disabled={busy === provider.id} onClick={() => { setChosen(suggested.find((entry) => entry.id === provider.kind)); setKey(''); }}><Icon name="FiKey" size="xs" />Replace key</Button>
                <Button size="sm" disabled={busy === provider.id} onClick={() => check(provider)}><Icon name="FiRefreshCw" size="xs" />{busy === provider.id ? 'Checking…' : 'Check'}</Button>
                <Button size="sm" color="error" disabled={busy === provider.id} onClick={() => remove(provider)}><Icon name="FiTrash2" size="xs" />Remove</Button>
            </Container>
        </Card>
    );

    return (
        <Container layout="flex-column" gap="xl" padding="none" width="100%">
            {cloud && (
                <Container as="section" layout="flex-column" gap="md" padding="none" width="100%">
                    <SectionTitle title="Cloud" count={cloud.priced?.length ?? cloud.modelCount}>
                        <Container layout="flex" align="center" gap="sm" padding="none" wrap={false}>
                            <Badge size="xs" color={PROVIDER_COLORS[cloud.health.state] || 'error'}>{cloud.health.label}</Badge>
                            <Switch size="sm" label="Use Cloud models" checked={cloud.on !== false} disabled={busy === cloud.id}
                                onChange={() => run(cloud.id, async () => replace((await providerService.switchCloud(cloud.id, cloud.on === false)).provider), 'Cloud could not be switched.')} />
                        </Container>
                    </SectionTitle>
                    <Typography as="p" size="xs" maxWidth="760px">
                        Large open models that run online, paid from your Mollama credit by what each reply reads and writes, with no key of your own. They are in the model picker of every chat; a reply stops when your credit runs low.
                    </Typography>
                    {cloud.health.needs.map((need) => <Typography key={need} as="p" size="xs" color="warning">{need}</Typography>)}
                    {cloud.credit === false && (
                        <Container layout="flex" align="center" gap="sm" padding="none" width="100%">
                            <Typography as="p" size="xs" color="warning">You need credit to use these models. Until you add some, they stay out of the model picker.</Typography>
                            <Typography as="p" size="xs" href="/billing">Add credit</Typography>
                        </Container>
                    )}
                    {cloud.priced?.length > 0 && (
                        <Data
                            data={cloud.priced.map((model) => ({ id: model.name, model: model.title || model.name, context: model.contextLength ? `${Math.round(model.contextLength / 1024)}K` : '', reads: perMillion(model.input), writes: perMillion(model.output), can: [model.tools ? 'Tools' : null, model.vision ? 'Pictures' : null].filter(Boolean).join(', ') }))}
                            size="xs"
                            exclude={['id']}
                            fieldConfig={{ model: { label: 'Model' }, context: { label: 'Reads up to' }, reads: { label: 'Reading, per million tokens' }, writes: { label: 'Writing, per million tokens' }, can: { label: 'Can use' } }}
                            paginated
                            pageSize={10}
                            sortable
                            flat
                            width="100%"
                        />
                    )}
                </Container>
            )}

            {keyed.length > 0 && (
                <Container as="section" layout="flex-column" gap="md" padding="none" width="100%">
                    <SectionTitle title="Connected" count={keyed.length} />
                    <Container layout="grid" columns={4} gap="md" padding="none" width="100%" align="stretch">
                        {keyed.map(connectedCard)}
                    </Container>
                </Container>
            )}

            {chosen && keyForm(chosen)}

            {others.length > 0 && (
                <Container as="section" layout="flex-column" gap="md" padding="none" width="100%">
                    <SectionTitle title="Other providers" />
                    <Container layout="grid" columns={4} gap="md" padding="none" width="100%" align="stretch">
                        {others.map((entry) => (
                            <Card key={entry.id} layout="flex-column" gap="sm" padding="lg" width="100%" height="100%" minWidth="0" wrap={false}>
                                <Container layout="flex" align="center" gap="sm" padding="none" width="100%" wrap={false} minWidth="0">
                                    <Icon name={PROVIDER_ICONS[entry.id] || 'FiCloud'} size="sm" color="primary" />
                                    <Typography as="h3" size="sm" weight="semibold">{entry.name}</Typography>
                                </Container>
                                <Typography as="p" size="xs">{entry.does}.</Typography>
                                <Typography as="p" size="xxs" color="muted">{entry.key.cost}</Typography>
                                <Container padding="none" flexFill />
                                <Container layout="flex" align="center" justify="end" gap="xs" padding="none" width="100%">
                                    <Button size="sm" selected={chosen?.id === entry.id} onClick={() => { setChosen(entry); setKey(''); }}><Icon name="FiKey" size="xs" />Add a key</Button>
                                </Container>
                            </Card>
                        ))}
                    </Container>
                </Container>
            )}
        </Container>
    );
};

const CatalogueCard = ({ model, job, jobs = [], canManage, ollamaUp, onDownload, deviceId = null }) => {
    const guide = useGuide();
    const busy = job && ['queued', 'downloading'].includes(job.status);
    const fromLibrary = model.source !== 'huggingface';
    let action = null;

    if (model.cloudOnly) action = null;
    else if (model.installed) action = <Badge size="xs" color="success">Installed</Badge>;
    else if (busy) action = <Badge size="xs" color="primary">{job.status === 'queued' ? 'Waiting' : `Downloading ${job.percent}%`}</Badge>;
    // A model that fits only when pooled is downloaded to the computer the pool runs it on, its main computer.
    else if (!model.fit.fits && !(model.pool && model.pool.here)) action = model.pool?.main
        ? <Badge size="xs" color="primary" title="A pooled model runs from the file on the main computer. Open the Models page for that computer to download it.">Download on {model.pool.main}</Badge>
        : <Badge size="xs" color="error">Too large</Badge>;
    else if (!model.fitsDisk) action = <Badge size="xs" color="error">Not enough disk</Badge>;
    else if (canManage) {
        const forPool = !model.fit.fits;
        // Where it can be downloaded from: the two places, each on its own button with its own mark.
        action = (
            <ButtonGroup size="sm" selectable={false} wrap={false} vertical={fromLibrary && Boolean(model.hub)}>
                {fromLibrary && (
                    <Button size="sm" onClick={() => onDownload(model.tag)} disabled={!ollamaUp} title={forPool ? `Too large for this computer alone. It is kept here and runs in chats placed on your pool, with ${model.pool.names} sharing the work.` : `Download ${model.name}`} {...guide.tip('models.download')}>
                        <Icon name="SiOllama" size="xs" />
                        {job?.status === 'paused' || job?.status === 'failed' ? 'Resume' : 'Download from Ollama'}
                    </Button>
                )}
                {model.hub && (
                    <Button size="sm" disabled={!ollamaUp} title="Choose a download size" genie={{ trigger: 'click', variant: 'popover', width: '420px', padding: 'lg', content: <HubFiles repo={model.hub} deviceId={deviceId} jobs={jobs} canManage={canManage} ollamaUp={ollamaUp} onDownload={onDownload} /> }}>
                        <Icon name="SiHuggingface" size="xs" />Download from Hugging Face
                    </Button>
                )}
            </ButtonGroup>
        );
    }
    const can = abilities(model);

    return (
        <Card layout="flex-column" gap="sm" padding="lg" width="100%" height="100%" minWidth="0" wrap={false}>
            <Container layout="flex-column" gap="none" padding="none" width="100%" minWidth="0">
                <Row>
                    <Typography as="h3" size="sm" weight="semibold" title={model.name}>{model.name}</Typography>
                    {model.pickLabel && <Badge size="xs" color="primary" title={model.pickWhy}>{model.pickLabel}</Badge>}
                </Row>
            </Container>
            <Typography as="p" size="xs">{model.description}</Typography>
            {(can.length > 0 || cannotChat(model)) && (
                <Container layout="flex" gap="xs" padding="none" align="center" width="100%">
                    {cannotChat(model) && <NoChatBadge />}
                    {can.map((ability) => <Badge key={ability} size="xs" title={ABILITY_NOTES[ability]}>{ability}</Badge>)}
                </Container>
            )}
            <Container padding="none" flexFill />
            <Container layout="flex-column" gap="xs" padding="none" width="100%" minWidth="0">
                <Typography as="p" size="xs">
                    {model.cloudOnly
                        ? 'Too large to download.'
                        : [`${gb(model.sizeMb)} download`, model.fit.memoryNeededMb ? `needs ${gb(model.fit.memoryNeededMb)} to run` : null, model.fit.tokensPerSecond ? speedWords(model.fit.tokensPerSecond) : null].filter(Boolean).join(' · ')}
                </Typography>
                {!model.cloudOnly && <Placement model={model} />}
                <Container layout="flex" gap="xs" padding="none" align="center" width="100%">
                    <Badge size="xs" color={FIT_COLORS[model.fit.verdict]}>{model.fit.label}</Badge>
                    {model.pool && !model.pool.off && <Badge size="xs" color="primary" title={`Too large for this computer alone, but together these computers can give it ${gb(model.pool.memoryMb)}. A pooled model writes more slowly than one on a single computer.`}>Fits if you pool {model.pool.names}</Badge>}
                    {model.pool?.off && <Badge size="xs" color="warning" title={`It fits when ${model.pool.names} pool, but the pool is off right now. ${model.pool.off}`}>Fits pooled, pool off now</Badge>}
                    {model.pool && model.moe && <Badge size="xs" color="success" title="Only a small part of this model works on each word, so far less crosses between your computers: it writes much faster pooled than a model of the same size that is not a mixture of experts.">Faster when pooled</Badge>}
                    {model.pool && <Typography size="xxs" margin="none" href="/devices?view=pooling">How to pool</Typography>}
                </Container>
            </Container>
            {busy && <ProgressBar value={job.percent} size="xs" color="primary" animated={job.status === 'downloading' && !job.stalled} width="100%" />}
            {action && (
                <Container layout="flex" align="center" justify="end" gap="xs" padding="none" width="100%">
                    {action}
                </Container>
            )}
        </Card>
    );
};

const PAGE_SIZES = [4, 8, 12, 24, 48];
const EVERYTHING = { q: '', purpose: 'all', can: [], fits: false, size: 'any', memory: 'any', params: 'any' };
// Each range is a band from one figure to the next; the last has no upper end.
const bands = (unit, steps, scale = 1) => [
    { value: 'any', label: 'Any' },
    ...steps.map((step, index) => ({
        value: `${index === 0 ? 0 : steps[index - 1]}-${step}`,
        label: index === 0 ? `Up to ${step} ${unit}` : `${steps[index - 1]} to ${step} ${unit}`,
        low: (index === 0 ? 0 : steps[index - 1]) * scale,
        high: step * scale
    })),
    { value: `${steps.at(-1)}-`, label: `Over ${steps.at(-1)} ${unit}`, low: steps.at(-1) * scale, high: null }
];
const RANGES = {
    size: { title: 'Download size', low: 'minSizeMb', high: 'maxSizeMb', options: bands('GB', [2, 5, 10, 20, 40], 1024) },
    memory: { title: 'Memory needed', low: 'minMemoryMb', high: 'maxMemoryMb', options: bands('GB', [4, 8, 16, 32, 64], 1024) },
    params: { title: 'Model size', low: 'minParams', high: 'maxParams', options: bands('B', [4, 9, 16, 34, 80]) }
};
const rangeQuery = (find) => Object.entries(RANGES).reduce((query, [key, range]) => {
    const band = range.options.find((option) => option.value === find[key]);
    if (!band || band.value === 'any') return query;
    return { ...query, ...(band.low > 0 ? { [range.low]: band.low } : {}), ...(band.high !== null ? { [range.high]: band.high } : {}) };
}, {});
const SORTS = [
    { value: 'fit', label: 'Best fit for this computer', short: 'Best fit' },
    { value: 'largest', label: 'Needs the most memory first', short: 'Most memory' },
    { value: 'smallest', label: 'Needs the least memory first', short: 'Least memory' },
    { value: 'popular', label: 'Most downloaded first', short: 'Most downloaded' },
    { value: 'name', label: 'Name, A to Z', short: 'Name' }
];
const sortChoice = () => {
    try {
        const kept = localStorage.getItem('mollama-models-sort');
        return SORTS.some((option) => option.value === kept) ? kept : 'fit';
    } catch {
        return 'fit';
    }
};
const perPage = () => {
    const kept = Number(localStorage.getItem('mollama-models-per-page'));
    return PAGE_SIZES.includes(kept) ? kept : 12;
};
// One model's download sizes from its second source, each with whether it fits this computer.
const HubFiles = ({ repo, deviceId, jobs, canManage, ollamaUp, onDownload }) => {
    const [files, setFiles] = useState(null);
    useEffect(() => {
        let live = true;
        modelService.hubFiles(repo, deviceId).then((result) => live && setFiles(result), (error) => live && setFiles({ problem: error?.response?.data?.message || 'Its download sizes could not be read just now.' }));
        return () => { live = false; };
    }, [repo, deviceId]);
    if (!files) return <Loading text="Reading its download sizes…" />;
    if (files.problem) return <Typography as="p" size="xs" color="error">{files.problem}</Typography>;
    return (
        <Container layout="flex-column" gap="sm" padding="none" width="100%">
            <Typography as="h3" size="sm" weight="semibold">{files.repo}</Typography>
            <Typography as="p" size="xxs" color="muted">{[files.parameters ? `${files.parameters}B parameters` : null, files.licence ? `Licence: ${files.licence}` : null, 'Smaller sizes are squeezed harder: faster and lighter, a little less exact.'].filter(Boolean).join(' · ')}</Typography>
            {files.quants.length === 0 && <Typography as="p" size="xs" color="muted">This model has no single-file download that can be used here.</Typography>}
            {files.quants.map((one) => {
                const job = jobs.find((entry) => entry.model === one.name && entry.status !== 'completed' && entry.status !== 'cancelled');
                return (
                    <Container key={one.quant} layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%" wrap={false}>
                        <Container layout="flex-column" gap="none" padding="none" minWidth="0">
                            <Typography as="p" size="xs" weight="semibold">{`${one.quant} · ${gb(one.sizeMb)}`}</Typography>
                            {one.fit && <Typography as="p" size="xxs" color={one.fit.fits ? 'muted' : 'warning'}>{one.fit.label}</Typography>}
                        </Container>
                        {canManage && (job
                            ? <Badge size="xs">{job.status === 'downloading' ? `${job.percent ?? 0}%` : job.status}</Badge>
                            : <Button size="xs" disabled={!ollamaUp || (one.fit && !one.fit.fits)} onClick={() => onDownload(one.name)}><Icon name="FiDownload" size="xs" />Download</Button>)}
                    </Container>
                );
            })}
        </Container>
    );
};

const DiscoverTab = ({ catalogue, find, jobs, canManage, ollamaUp, onDownload, onFind, onPage, onSort, loading, deviceId = null }) => {
    const top = useRef(null);
    const [customName, setCustomName] = useState('');
    const [query, setQuery] = useState(find.q);
    const searched = useRef(find.q);

    // The list follows what is typed, a moment after the typing stops.
    useEffect(() => {
        const wanted = query.trim();
        if (wanted === searched.current) return undefined;
        const timer = setTimeout(() => {
            searched.current = wanted;
            onFind({ q: wanted });
        }, 350);
        return () => clearTimeout(timer);
    }, [query]);

    if (!catalogue) return <Loading text="Working out which models fit this device…" />;
    const page = catalogue.page || 1;
    const size = catalogue.size || perPage();
    const paged = catalogue.paged ?? catalogue.total ?? 0;
    const pages = Math.max(1, Math.ceil(paged / size));
    // The list holds the first 200 models; reaching its last page asks for 200 more.
    const turn = (next, perPage = size) => {
        onPage(next, perPage, next >= pages && catalogue.further ? (catalogue.limit || 200) + 200 : null);
        top.current?.scrollIntoView({ block: 'start' });
    };
    const narrowed = Boolean(find.q) || find.purpose !== 'all' || find.can.length > 0 || find.fits || Object.keys(RANGES).some((key) => find[key] !== 'any');
    const clear = () => {
        searched.current = '';
        setQuery('');
        onFind(EVERYTHING);
    };
    const total = catalogue.total ?? 0;
    const counted = `${total} ${total === 1 ? 'model' : 'models'}`;
    const summary = [
        catalogue.near ? `No model is called "${find.q}". The closest ${total === 1 ? 'is' : 'are'} shown: ${counted}` : narrowed ? `${counted} found` : `${counted} to choose from`,
        !find.fits && catalogue.fitting !== null && catalogue.fitting !== undefined ? `${catalogue.fitting} fit this computer` : null
    ].filter(Boolean).join(' · ');

    const jobFor = (tag) => jobs.find((job) => job.model === tag && job.status !== 'completed' && job.status !== 'cancelled');
    const others = catalogue.models;
    const card = (model) => (
        <CatalogueCard
            key={model.tag}
            model={model}
            job={jobFor(model.tag)}
            jobs={jobs}
            deviceId={deviceId}
            canManage={canManage}
            ollamaUp={ollamaUp}
            onDownload={onDownload}
        />
    );
    const choice = (label, on, change, key = label) => (
        <Button key={key} size="xs" selected={on} onClick={change}>{label}</Button>
    );
    // Every filter in force, each with the way to take it off.
    const active = [
        find.purpose !== 'all' ? { label: PURPOSES.find((option) => option.id === find.purpose)?.label, off: () => onFind({ purpose: 'all' }) } : null,
        ...find.can.map((ability) => ({ label: ABILITY_LABELS[ability], off: () => onFind({ can: find.can.filter((one) => one !== ability) }) })),
        find.fits ? { label: 'Fits this computer', off: () => onFind({ fits: false }) } : null,
        ...Object.entries(RANGES).filter(([key]) => find[key] !== 'any').map(([key, range]) => ({ label: `${range.title}: ${range.options.find((option) => option.value === find[key])?.label}`, off: () => onFind({ [key]: 'any' }) }))
    ].filter(Boolean);
    const group = (title, children) => (
        <Container key={title} layout="flex-column" gap="xs" padding="none" width="100%">
            <Typography as="p" size="xxs" color="muted">{title}</Typography>
            <Container layout="flex" gap="xs" padding="none" align="center" width="100%">{children}</Container>
        </Container>
    );
    const filterPanel = (
        <Container layout="flex-column" gap="sm" padding="sm" width="100%">
            {group('Good for', PURPOSES.map((option) => choice(option.label, find.purpose === option.id, () => onFind({ purpose: option.id }), option.id)))}
            {group('Can do', [
                ...Object.entries(ABILITY_LABELS).map(([ability, label]) => choice(label, find.can.includes(ability), () => onFind({ can: find.can.includes(ability) ? find.can.filter((one) => one !== ability) : [...find.can, ability] }))),
                choice('Fits this computer', find.fits, () => onFind({ fits: !find.fits }))
            ])}
            {Object.entries(RANGES).map(([key, range]) => group(range.title, range.options.map((option) => choice(option.label, find[key] === option.value, () => onFind({ [key]: option.value }), option.value))))}
        </Container>
    );
    const sortPanel = (
        <Container layout="flex-column" gap="xs" padding="sm" width="100%">
            <Typography as="p" size="xxs" color="muted">Order</Typography>
            {SORTS.map((option) => (
                <Button key={option.value} size="xs" width="100%" align="start" selected={sortChoice() === option.value} onClick={() => onSort(option.value)}>{option.label}</Button>
            ))}
        </Container>
    );

    return (
        <Container layout="flex-column" gap="xl" padding="none" width="100%">
            <Container ref={top} layout="flex-column" gap="sm" padding="none" width="100%">
                <Container layout="flex" gap="xs" padding="none" align="center" width="100%">
                    <Input
                        size="sm"
                        type="search"
                        placeholder="Search by name, size or ability: gemma, qwen3 30b, vision"
                        value={query}
                        maxLength={60}
                        onChange={(event) => setQuery(event.target.value.slice(0, 60))}
                        onKeyDown={(event) => { if (event.key === 'Enter') { searched.current = query.trim(); onFind({ q: query.trim() }); } }}
                        minWidth="220px"
                        flexFill
                    />
                    <Button size="sm" selected={active.length > 0} genie={{ trigger: 'click', padding: 'none', width: '360px', content: filterPanel }} genieTrigger="click">
                        <Icon name="FiFilter" size="xs" />Filters{active.length > 0 ? ` (${active.length})` : ''}
                    </Button>
                    <Button size="sm" genie={{ trigger: 'click', padding: 'none', width: '260px', content: sortPanel }} genieTrigger="click">
                        <Icon name="FiBarChart2" size="xs" />{SORTS.find((option) => option.value === sortChoice())?.short}
                    </Button>
                </Container>
                {active.length > 0 && (
                    <Container layout="flex" gap="xs" padding="none" align="center" width="100%">
                        {active.map((one) => (
                            <Button key={one.label} size="xs" selected onClick={one.off} title="Remove this filter">
                                {one.label}<Icon name="FiX" size="xs" />
                            </Button>
                        ))}
                        <Button size="xs" variant="ghost" onClick={clear}>Clear all</Button>
                    </Container>
                )}
                <Typography as="p" size="xxs" color="muted">{summary}</Typography>
                {catalogue.plain && (active.length > 0 || sortChoice() !== 'fit') && (
                    <Typography as="p" size="xxs" color="warning">This server is older than this page, so the filters and order chosen here are not applied yet. Restart or update the server.</Typography>
                )}
                {!canManage && <Typography as="p" size="xxs" color="muted">Only an admin or owner can download models.</Typography>}
            </Container>

            {catalogue.models.length === 0 && (
                <Empty
                    icon={catalogue.unavailable ? 'FiAlertCircle' : 'FiSearch'}
                    title={catalogue.unavailable ? 'The model list could not be loaded' : 'No model matched'}
                    text={catalogue.unavailable ? 'The list could not be loaded just now. You can still add a model by its name below.' : 'No model matched. Try other words or fewer filters, or add a model by its name below.'}
                >
                    {!catalogue.unavailable && narrowed && <Button size="sm" onClick={clear}>Clear all filters</Button>}
                </Empty>
            )}

            {others.length > 0 && (
                <Container as="section" layout="flex-column" gap="md" padding="none" width="100%">
                    <SectionTitle title="All models" count={catalogue.total ?? others.length} />
                    <Container layout="grid" columns={4} gap="md" padding="none" width="100%" align="stretch">{others.map(card)}</Container>
                </Container>
            )}

            {paged > PAGE_SIZES[0] && (
                <Container layout="flex-column" gap="xs" padding="none" width="100%">
                    <Pagination size="sm" padding="none" page={page} pages={pages} disabled={loading} onPage={(next) => turn(next)} pageSize={size} pageSizes={PAGE_SIZES} onPageSize={(chosen) => turn(1, chosen)}>
                        <Typography as="p" size="xxs" color="muted">per page</Typography>
                    </Pagination>
                    <Container layout="flex" justify="end" padding="none" width="100%">
                        <Typography as="p" size="xxs" color="muted">Page {page} of {pages} · {paged} models</Typography>
                    </Container>
                </Container>
            )}

            {canManage && (
                <Card layout="flex-column" gap="sm" padding="lg" width="100%" maxWidth="720px">
                    <Typography as="h2" size="md" weight="semibold" font="secondary">Add a model by name</Typography>
                    <Typography as="p" size="xs" color="muted">
                        For a model that is not listed. Type its name exactly as Ollama lists it, for example llama3.2:1b.
                        Mollama cannot tell in advance whether it will fit.
                    </Typography>
                    <Container layout="flex" gap="xs" padding="none" align="center" width="100%" wrap={false}>
                        <Input
                            size="sm"
                            placeholder="Model name"
                            value={customName}
                            onChange={(event) => setCustomName(event.target.value)}
                            width="100%"
                            flexFill
                        />
                        <Button
                            size="sm"
                            disabled={!customName.trim() || !ollamaUp}
                            onClick={() => { onDownload(customName.trim()); setCustomName(''); }}
                        >
                            <Icon name="FiDownload" size="xs" />Download
                        </Button>
                    </Container>
                </Card>
            )}
        </Container>
    );
};

const InstalledTab = ({ installed, canManage, onDelete, elsewhere = {} }) => {
    if (!installed) return <Loading text="Looking for installed models…" />;
    if (!installed.ollamaAvailable) {
        return <Empty icon="FiAlertCircle" title="Ollama is not running" text="Installed models cannot be listed until it is started." />;
    }
    if (installed.models.length === 0) {
        return <Empty icon="FiBox" title="No models are installed yet" text="Open the Download section to download one that fits this device." />;
    }

    return (
        <Container layout="grid" columns={4} gap="md" padding="none" width="100%" align="stretch">
            {installed.models.map((model) => (
                <Card key={model.name} layout="flex-column" gap="sm" padding="lg" width="100%" height="100%" minWidth="0" wrap={false}>
                    <Container layout="flex-column" gap="none" padding="none" width="100%" minWidth="0">
                        <Typography as="h3" size="sm" weight="semibold" title={model.displayName}>{model.displayName}</Typography>
                        {model.displayName !== model.name && <Typography as="p" size="xxs" color="muted" font="monospace">{model.name}</Typography>}
                    </Container>
                    {model.description && <Typography as="p" size="xs">{model.description}</Typography>}
                    <Container layout="flex" gap="xs" padding="none" align="center" width="100%">
                        <ModelBadges model={model} elsewhere={elsewhere[model.name]} />
                    </Container>
                    <Container padding="none" flexFill />
                    <Container layout="flex-column" gap="xs" padding="none" width="100%" minWidth="0">
                        <Typography as="p" size="xs">
                            {[
                                `${gbFromBytes(model.sizeBytes)} on disk`,
                                model.fit?.memoryNeededMb ? `needs ${gb(model.fit.memoryNeededMb)} to run` : null,
                                model.parameterSize,
                                model.quantization,
                                model.contextLength ? `reads ${model.contextLength.toLocaleString()} tokens` : null
                            ].filter(Boolean).join(' · ')}
                        </Typography>
                        <Placement model={model} />
                    </Container>
                    {canManage && (
                        <Container layout="flex" align="center" justify="end" gap="xs" padding="none" width="100%">
                            <Button size="sm" color="error" title="Delete" aria-label={`Delete ${model.displayName}`} onClick={() => onDelete(model)}>
                                <Icon name="FiTrash2" size="xs" />Delete
                            </Button>
                        </Container>
                    )}
                </Card>
            ))}
        </Container>
    );
};

const ModelsPage = () => {
    const { success, error: notifyError, confirm } = useNotification();
    const [tab, setTab] = useState(() => TABS.find((option) => option.id === new URLSearchParams(window.location.search).get('tab'))?.id || 'discover');
    const guide = useGuide();
    const [devices, setDevices] = useState(null);
    const [device, setDevice] = useState(null);
    const [elsewhere, setElsewhere] = useState({});
    const [catalogue, setCatalogue] = useState(null);
    const [installed, setInstalled] = useState(null);
    const [jobs, setJobs] = useState([]);
    const [canManage, setCanManage] = useState(false);
    const statuses = useRef(new Map());

    const loadInstalled = useCallback(async () => {
        try {
            const result = await modelService.listInstalled();
            setInstalled(result);
            setCanManage(Boolean(result.permissions?.manage));
        } catch (error) {
            notifyError(describeError(error, 'Installed models could not be loaded.'));
        }
    }, [notifyError]);
    const [refreshing, setRefreshing] = useState(false);

    const [catalogueLoading, setCatalogueLoading] = useState(false);
    useEffect(() => {
        const open = () => setTab('online');
        window.addEventListener('models-open-online', open);
        return () => window.removeEventListener('models-open-online', open);
    }, []);
    // The list is read live from ollama.com. What was searched for and narrowed by is kept, so turning a page,
    // changing the order or coming back to this tab asks for the same list.
    const [find, setFind] = useState(EVERYTHING);
    const finding = useRef(EVERYTHING);
    const asking = useRef(0);
    const viewing = useRef(null);
    const loadCatalogue = useCallback(async (deviceId, { page = 1, size = perPage(), sort = sortChoice(), all = false, ...changes } = {}) => {
        const wanted = { ...finding.current, ...changes };
        finding.current = wanted;
        setFind(wanted);
        const { q, purpose, can, fits, limit } = wanted;
        const spans = rangeQuery(wanted);
        const mine = ++asking.current;
        setCatalogueLoading(true);
        try {
            const ask = (current) => modelService.getDeviceCatalogue(deviceId, {
                ...(q ? { q } : {}),
                ...(page > 1 ? { page } : {}),
                ...(current && limit > 200 ? { limit } : {}),
                ...(all ? { all: true } : {}),
                ...(current && !all ? { size } : {}),
                ...(current && sort !== 'fit' ? { sort } : {}),
                ...(current && purpose !== 'all' ? { purpose } : {}),
                ...(current && can.length > 0 ? { can: can.join(',') } : {}),
                ...(current && fits ? { fits: true } : {}),
                ...(current ? spans : {})
            });
            // A server a little behind this page may not know every choice yet; it is then asked plainly.
            // When it has to be, the page says so, since what is shown is then not what was chosen.
            const result = await ask(true).catch((error) => (error?.response?.status === 400 ? ask(false).then((plain) => ({ ...plain, plain: true })) : Promise.reject(error)));
            // An answer overtaken by a newer search is dropped.
            if (mine !== asking.current) return;
            result.size = result.size || 48;
            setCatalogue(result);
        } catch (error) {
            if (mine !== asking.current) return;
            notifyError(describeError(error, 'The model list could not be loaded.'));
            setCatalogue((now) => (page > 1 && now ? now : { models: [], unavailable: true, query: q, page: 1, more: false }));
        } finally {
            if (mine === asking.current) setCatalogueLoading(false);
        }
    }, [notifyError]);

    const loadDevices = useCallback(async () => {
        try {
            const result = await deviceService.listDevices();
            setDevices(result.devices);
            setDevice((now) => result.devices.find((entry) => entry.id === now?.id)
                || result.devices.find((entry) => entry.id === result.current && entry.online)
                || result.devices.find((entry) => entry.online)
                || result.devices[0]
                || null);
        } catch (error) {
            setDevices([]);
            notifyError(describeError(error, 'Your devices could not be read.'));
        }
    }, [notifyError]);

    const refresh = useCallback(async () => {
        setRefreshing(true);
        await loadDevices();
        if (device?.online) await Promise.all([loadInstalled(), device.shared ? null : loadCatalogue(device.id)]);
        setRefreshing(false);
    }, [device, loadDevices, loadInstalled, loadCatalogue]);

    useEffect(() => {
        return onReturn(() => refreshRef.current());
    }, []);

    useEffect(() => {
        loadDevices();
        return () => modelService.view(null);
    }, [loadDevices]);

    // Everything on the page belongs to the chosen computer, so it is read again when that changes.
    const deviceId = device?.id || null;
    const deviceOnline = Boolean(device?.online);
    // A computer shared with this person: its models can be chatted on, never downloaded, deleted or trained here.
    const deviceShared = Boolean(device?.shared);
    useEffect(() => {
        modelService.view(deviceId);
        viewing.current = deviceId;
        statuses.current = new Map();
        setInstalled(null);
        setCatalogue(null);
        setJobs([]);
        if (!deviceId || !deviceOnline) return;
        loadInstalled();
        if (!deviceShared) loadCatalogue(deviceId);
    }, [deviceId, deviceOnline, deviceShared, loadInstalled, loadCatalogue]);

    // Which of this computer's models are also on the person's other computers.
    useEffect(() => {
        let live = true;
        const others = (devices || []).filter((entry) => entry.id !== deviceId && entry.online);
        Promise.all(others.map((entry) => modelService.installedOn(entry.id).then((result) => [entry.name, result.models.map((model) => model.name)], () => [entry.name, []])))
            .then((lists) => {
                if (!live) return;
                const found = {};
                lists.forEach(([name, models]) => models.forEach((model) => { found[model] = [...(found[model] || []), name]; }));
                setElsewhere(found);
            });
        return () => { live = false; };
    }, [devices, deviceId, installed]);

    const refreshRef = useRef(() => {});
    useEffect(() => {
        refreshRef.current = refresh;
    }, [refresh]);

    useEffect(() => {
        const reload = () => refreshRef.current();
        window.addEventListener('ollama-availability-changed', reload);
        return () => window.removeEventListener('ollama-availability-changed', reload);
    }, []);

    const noteJob = useCallback((job) => {
        const before = statuses.current.get(job.id);
        statuses.current.set(job.id, job.status);
        if (before && before !== 'completed' && job.status === 'completed') refreshRef.current();
    }, []);

    useEffect(() => {
        if (!deviceId || !deviceOnline) return undefined;
        let poll = null;
        const loadJobs = async () => {
            try {
                const result = await modelService.listDownloads();
                result.downloads.forEach(noteJob);
                setJobs(result.downloads);
            } catch {
                return;
            }
        };
        const stop = modelService.watchDownloads({
            onSnapshot: (list) => {
                list.forEach((job) => statuses.current.set(job.id, job.status));
                setJobs(list);
                window.dispatchEvent(new CustomEvent('ollama-status-changed'));
            },
            onProgress: (job) => {
                noteJob(job);
                setJobs((current) => (current.some((existing) => existing.id === job.id)
                    ? current.map((existing) => (existing.id === job.id ? job : existing))
                    : [job, ...current]));
            },
            onError: () => {
                if (!poll) poll = setInterval(loadJobs, 3000);
            }
        });
        return () => {
            stop();
            if (poll) clearInterval(poll);
        };
    }, [noteJob, deviceId, deviceOnline]);

    const act = async (action, failMessage) => {
        try {
            const result = await action();
            window.dispatchEvent(new CustomEvent('ollama-status-changed'));
            return result;
        } catch (error) {
            notifyError(describeError(error, failMessage));
            return null;
        }
    };

    const applyJob = (result) => {
        const job = result?.download;
        if (!job) return;
        statuses.current.set(job.id, job.status);
        setJobs((current) => (current.some((existing) => existing.id === job.id)
            ? current.map((existing) => (existing.id === job.id ? job : existing))
            : [job, ...current]));
    };

    const download = async (name, onComputer = deviceId) => applyJob(await act(() => modelService.startDownload(name, onComputer), 'The download could not be started.'));
    const pause = async (job) => applyJob(await act(() => modelService.pauseDownload(job.id), 'The download could not be paused.'));
    const cancel = async (job) => {
        if (job.status === 'failed') {
            applyJob(await act(() => modelService.cancelDownload(job.id), 'The download could not be removed.'));
            return;
        }
        if (!(await confirm(`Cancel the download of ${job.model}?`, { confirmLabel: 'Cancel download', cancelLabel: 'Keep downloading' }))) return;
        applyJob(await act(() => modelService.cancelDownload(job.id), 'The download could not be cancelled.'));
    };

    const deleteModel = async (model) => {
        const target = device;
        const dependants = model.usedBy?.length
            ? ` These personal models are built on it and will stop working: ${model.usedBy.join(', ')}.`
            : '';
        const agreed = await confirm(
            `Delete ${model.displayName} from ${target?.name || 'this device'}? You can download it again later.${elsewhere[model.name]?.length ? ` It stays on ${elsewhere[model.name].join(', ')}.` : ''}${dependants}`,
            { confirmLabel: 'Delete', color: 'error' }
        );
        if (!agreed) return;
        const result = await act(() => modelService.deleteModel(model.name, target?.id), 'The model could not be deleted.');
        if (result) {
            success(`${model.displayName} was deleted.`);
            refresh();
        }
    };

    const ollamaUp = installed ? installed.ollamaAvailable : true;
    const [labSteps, setLabSteps] = useState(null);
    const counts = useMemo(() => ({ installed: installed?.models.length ?? null }), [installed]);

    // The sections, down the left edge of the screen; what this computer holds, down the right edge.
    const sections = TABS.map((option) => ({
        icon: option.icon,
        label: `${option.label}${option.id === 'installed' && counts.installed !== null ? ` (${counts.installed})` : ''}: ${option.about}`,
        selected: tab === option.id,
        onClick: () => setTab(option.id),
        tip: guide.tip(`models.${option.id}`),
        children: option.id === 'lab' && tab === 'lab' ? labSteps : null
    }));
    const holds = (
        <Container layout="flex-column" gap="lg" padding="none">
            <Stat label="Installed" value={installed ? `${installed.models.length} models` : '…'} />
            <Stat label="Used by models" value={installed?.disk ? gb(installed.disk.usedByModelsMb) : '…'} />
            <Stat label="Free disk" value={installed?.disk ? gb(installed.disk.freeMb) : '…'} />
            <Stat
                label="Graphics card"
                value={device ? (catalogue?.hardware?.gpuName || device.hardware?.gpuName || 'None') : '…'}
                note={device?.hardware?.gpuMemoryMb ? `${gb(device.hardware.gpuMemoryMb)} graphics memory` : null}
            />
        </Container>
    );

    return (
        <Page
            title={tab === 'lab' ? '' : 'Models'}
            lead={tab === 'lab' ? '' : device ? `Find, download and manage AI models on ${device.name}.` : 'Find, download and manage AI models.'}
            layout="flex-column"
            gap="xl"
            background="grid"
            backgroundFade="bottom"
            left={{ actions: sections, icon: TABS.find((option) => option.id === tab)?.icon, label: 'Sections of the Models page' }}
            right={{ content: holds, icon: 'FiHardDrive', label: device ? `What ${device.name} holds` : 'What this computer holds' }}
            actions={tab === 'lab' ? null : (
                <Container layout="flex" gap="sm" padding="none" align="center" justify="end">
                    {devices?.length > 1 && (
                        <ButtonGroup size="sm" selectable={false} wrap>
                            {devices.map((entry) => (
                                <Button key={entry.id} size="sm" selected={entry.id === deviceId} onClick={() => setDevice(entry)}>
                                    <Icon name="FiMonitor" size="xs" />{entry.shared ? `${entry.name} (shared by ${entry.owner})` : entry.name}
                                    {deviceService.ready(entry)
                                        ? <Icon name="FiCheckCircle" size="xs" color="success" title="Ready to use right now" aria-label="Ready to use right now" />
                                        : <Badge size="xs" color={entry.paused ? 'warning' : entry.online ? 'success' : 'default'}>{entry.paused ? 'Paused' : entry.online ? 'Online' : 'Offline'}</Badge>}
                                </Button>
                            ))}
                        </ButtonGroup>
                    )}
                    <Button size="sm" variant="ghost" disabled={refreshing} title="Refresh models and disk space" onClick={refresh} {...guide.tip('models.refresh')}>
                        <Icon name="FiRefreshCw" size="xs" />Refresh
                    </Button>
                </Container>
            )}
        >
            {tab !== 'lab' && <Typography as="h2" size="md" weight="semibold" font="secondary">{TABS.find((option) => option.id === tab)?.label}</Typography>}

            {tab !== 'lab' && <DownloadsPanel jobs={jobs} canManage={canManage && !deviceShared} onResume={(job) => download(job.model, job.device || deviceId)} onPause={pause} onCancel={cancel} />}

            <Container layout="flex-column" gap="xl" padding="none" width="100%" wrap={false}>
                {tab === 'online' && <OnlineTab />}
                {tab !== 'online' && tab !== 'lab' && devices?.length === 0 && (
                    <Empty icon="FiMonitor" title="No device is connected to your account" text="Open the Devices page to add a computer. Its models are then managed here." />
                )}
                {tab !== 'online' && tab !== 'lab' && device && !device.online && (
                    <Empty icon="FiMonitor" title={`${device.name} is offline`} text="Open the Mollama desktop app on that computer to see and manage its models." />
                )}
                {tab !== 'online' && tab !== 'lab' && device?.online && device.paused && (
                    <Empty icon="FiPause" title={`${device.name} is paused`} text={deviceShared ? `${device.owner} has paused it. It takes no work until they resume it.` : 'Resume it on the Devices page to see and manage its models.'} />
                )}
                {device?.online && deviceShared && ['discover', 'train'].includes(tab) && (
                    <Empty icon="FiUsers" title={`${device.name} is shared with you by ${device.owner}`} text="You can chat on the models installed on it. Only its owner can download, delete or train models there." />
                )}
                {device?.online && !deviceShared && tab === 'discover' && (
                    <DiscoverTab
                        catalogue={catalogue}
                        jobs={jobs}
                        canManage={canManage}
                        ollamaUp={ollamaUp}
                        onDownload={download}
                        loading={catalogueLoading}
                        deviceId={deviceId}
                        find={find}
                        onFind={(changes) => device && loadCatalogue(device.id, { ...changes, limit: 200 })}
                        onSort={(sort) => {
                            try { localStorage.setItem('mollama-models-sort', sort); } catch { /* kept for this visit only */ }
                            if (device) loadCatalogue(device.id, { sort });
                        }}
                        onPage={(page, size, limit) => {
                            try { localStorage.setItem('mollama-models-per-page', String(size)); } catch { /* kept for this visit only */ }
                            if (device) loadCatalogue(device.id, { page, size, ...(limit ? { limit } : {}) });
                        }}
                    />
                )}
                {device?.online && tab === 'installed' && <InstalledTab installed={installed} canManage={canManage && !deviceShared} onDelete={deleteModel} elsewhere={elsewhere} />}
                {device?.online && !device.paused && !deviceShared && tab === 'train' && <TrainTab device={device} />}
                {tab === 'lab' && <LabTab device={device} onSteps={setLabSteps} />}
            </Container>
        </Page>
    );
};

export default ModelsPage;
