import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Page, Container, Card, Typography, Button, ButtonGroup, Badge, Divider, Icon, Input, Select, Switch, Flow } from '@components/Components';
import { FlowPanel, parseFlow, writeFlow } from '@components/Flow';
import { useNotification } from '@contexts/NotificationContext';
import { useAuth } from '@contexts/AuthContext';
import { chatService, deviceService, fileService, modelService, pickerMemory, skillService, describeError } from '../client/ai.client';
import { FileBrowser, Markdown, ModelPicker, Pop, Row, SkillTable, usesTools } from './ChatPage';
import { MemoryManager, ModelBadges } from './ModelsPage';

// Stage 6 prototype. Computers, models, skills and tools are the person's own, read as the chat page reads them; projects
// and runs are pretend, kept in this browser only, and nothing is asked of any model.
const KEPT = 'mollama-arena-prototype-3';
const MAX_SKILLS = 8;
const STEP_TEXT = '2xs';
const list = (value) => String(value || '').split(',').map((item) => item.trim()).filter(Boolean);

// The roles a step can have. Each acts as the manager, a worker (does a step) or a reviewer (checks the steps connected
// into it), and starts with skills from the library that fit it: Dex's for managing and reviewing, the others' for the work.
const ROLES = [
    { value: 'manager', label: 'Manager', acts: 'manager', skills: ['Initiative Kickoff', 'Delegate Check', 'Prompt Improver', 'Decision Log'] },
    { value: 'worker', label: 'Worker', acts: 'worker', skills: ['Brainstorming'] },
    { value: 'planner', label: 'Planner', acts: 'worker', skills: ['To Spec', 'To Tickets', 'Brainstorming'] },
    { value: 'researcher', label: 'Researcher', acts: 'worker', skills: ['Research', 'Web Search', 'Customer Research'] },
    { value: 'writer', label: 'Writer', acts: 'worker', skills: ['Rich Markdown First', 'Copywriting'] },
    { value: 'editor', label: 'Editor', acts: 'worker', skills: ['Copy Editing', 'Rich Markdown First'] },
    { value: 'summariser', label: 'Summariser', acts: 'worker', skills: ['Rich Markdown First'] },
    { value: 'translator', label: 'Translator', acts: 'worker', skills: [] },
    { value: 'analyst', label: 'Analyst', acts: 'worker', skills: ['XLSX', 'Analytics'] },
    { value: 'designer', label: 'Designer', acts: 'worker', skills: ['Frontend Design', 'Visual Explainer', 'Canvas Design'] },
    { value: 'coder', label: 'Coder', acts: 'worker', skills: ['Implement', 'TDD', 'Diagnosing Bugs'] },
    { value: 'reviewer', label: 'Reviewer', acts: 'reviewer', skills: ['Design Review'] },
    { value: 'fact-checker', label: 'Fact-checker', acts: 'reviewer', skills: ['Research', 'Web Search'] },
    { value: 'critic', label: 'Critic', acts: 'reviewer', skills: ['Grill Me'] },
    { value: 'code-reviewer', label: 'Code reviewer', acts: 'reviewer', skills: ['Code Review'] },
    { value: 'tester', label: 'Tester', acts: 'reviewer', skills: ['Webapp Testing', 'TDD'] }
];
const roleOf = (value) => ROLES.find((role) => role.value === value) || null;
// The master model designs the workflow with the person, by Mollama's own Arena Master skill (choosing a model, skills and
// tools for each step from the person's own) and Dex's Initiative Kickoff (the outcome, what success looks like, first steps).
const MASTER_SKILLS = ['Arena Master', 'Initiative Kickoff'];
const actsOf = (value) => roleOf(value)?.acts || 'worker';
const ROLE_OPTIONS = ROLES.map(({ value, label, acts }) => ({ value, short: label, label: `${label} · ${acts === 'manager' ? 'plans and reviews' : acts === 'reviewer' ? 'checks the steps before it' : 'does a step'}` }));

// What a step writes in a pretend run: a first go that its reviewer sends back once, so the review loop shows, then a
// better one.
const draftOf = (step, attempt) => (attempt === 0 ? `${step.name}: a first go, from the instructions and what the steps before it handed over.` : `${step.name}: a better go, answering each point of the criticism.`);
const noteOf = (step) => `Too general for "${step.name}". Answer the instructions point by point and say where each point comes from.`;
const wantedSendBacks = () => 1;
const finalAnswer = (run) => {
    const done = run.steps.filter((step) => step.acts === 'worker' && step.state === 'done');
    return `Final answer from ${done.length} of ${run.steps.filter((step) => step.acts === 'worker').length} steps: ${done.map((step) => step.name).join(', ')}.`;
};

// =============================================================================
// THE PLAN AS FLOW TEXT
// =============================================================================
const SHOWN_ONLY = ['state'];
const nameOf = (label) => String(label || '').split('\n').map((line) => line.replace(/[*_#`>]/g, '').trim()).find(Boolean) || 'Untitled step';
const readSteps = (text) => {
    const { nodes, edges } = parseFlow(text);
    return nodes.filter((entry) => entry.type !== 'group').map((entry) => {
        const details = entry.data?.details || {};
        const label = String(entry.data?.label || '');
        return {
            id: entry.id,
            name: nameOf(label),
            instructions: label.trim(),
            role: details.role || '',
            acts: actsOf(details.role),
            device: details.device || '',
            model: details.model || '',
            tools: list(details.tools),
            skills: list(details.skills),
            files: list(details.files),
            changes: details.changes === 'true',
            after: edges.filter((edge) => edge.target === entry.id).map((edge) => edge.source)
        };
    });
};
const unshown = (text) => {
    const { nodes, edges, error } = parseFlow(text);
    if (error) return text;
    return writeFlow(nodes.map((entry) => {
        const details = { ...(entry.data?.details || {}) };
        SHOWN_ONLY.forEach((key) => delete details[key]);
        return { ...entry, data: { ...entry.data, details } };
    }), edges);
};

// =============================================================================
// THE PERSON'S COMPUTERS, MODELS, SKILLS AND TOOLS
// =============================================================================
const usePickers = () => {
    const { user } = useAuth();
    pickerMemory.as(user?.id || user?._id);
    const [devices, setDevices] = useState(() => pickerMemory.devices().devices);
    const [current, setCurrent] = useState(() => pickerMemory.devices().current);
    const [models, setModels] = useState({});
    const [skills, setSkills] = useState([]);
    const [sources, setSources] = useState([]);
    const [tools, setTools] = useState([]);
    const [asked, setAsked] = useState({ devices: false, skills: false });
    const readModels = useCallback((device) => {
        const kept = (pickerMemory.models(device.id) || []).filter((model) => model.canChat !== false);
        setModels((now) => ({ ...now, [device.id]: { list: kept, loaded: Boolean(pickerMemory.models(device.id)), failed: false } }));
        modelService.installedOn(device.id).then((answer) => {
            if (answer.ollamaAvailable === false) throw new Error('unreachable');
            pickerMemory.keepModels(device.id, answer.models);
            setModels((now) => ({ ...now, [device.id]: { list: answer.models.filter((model) => model.canChat !== false), loaded: true, failed: false } }));
        }).catch(() => setModels((now) => ({ ...now, [device.id]: { list: kept, loaded: true, failed: true } })));
    }, []);
    // Read again the moment a computer comes or goes, a model is downloaded or removed, or a tool server changes, in any of
    // this person's open apps, so every picker on the page shows what they have now.
    useEffect(() => {
        const readDevices = () => deviceService.listPickable().then((result) => {
            setDevices(result.devices);
            setCurrent(result.current);
            pickerMemory.keepDevices(result.devices, result.current);
            result.devices.filter((device) => device.online && !device.paused).forEach(readModels);
        }).catch(() => {}).finally(() => setAsked((now) => ({ ...now, devices: true })));
        const readSkills = () => chatService.skills().then((result) => {
            setSkills(result.skills || []);
            setSources(result.sources || []);
            setTools((result.tools || []).filter((tool) => tool.kind !== 'builtin'));
        }).catch(() => {}).finally(() => setAsked((now) => ({ ...now, skills: true })));
        readDevices();
        readSkills();
        window.addEventListener('ollama-availability-changed', readDevices);
        window.addEventListener('mollama-tools-changed', readSkills);
        return () => {
            window.removeEventListener('ollama-availability-changed', readDevices);
            window.removeEventListener('mollama-tools-changed', readSkills);
        };
    }, [readModels]);
    const deviceOf = useCallback((id) => devices.find((device) => device.id === id) || null, [devices]);
    const modelOf = useCallback((deviceId, name) => (models[deviceId]?.list || []).find((model) => model.name === name) || null, [models]);
    const freeDevice = (devices.find((device) => device.id === current && device.kind !== 'cloud' && deviceService.ready(device)) || devices.find((device) => device.kind !== 'cloud' && deviceService.ready(device)) || devices.find((device) => device.kind !== 'cloud'))?.id || null;
    const preferred = (devices.find((device) => device.id === current && deviceService.ready(device)) || devices.find((device) => deviceService.ready(device)) || devices.find((device) => device.online) || devices[0])?.id || null;
    const skillsNamed = useCallback((names) => names.map((name) => skills.find((skill) => skill.name === name)?.id).filter(Boolean), [skills]);
    const skillsFor = useCallback((role) => skillsNamed(roleOf(role)?.skills || []), [skillsNamed]);
    const available = useMemo(() => devices.filter((device) => device.online && !device.paused)
        .flatMap((device) => (models[device.id]?.list || []).map((model) => ({ device: device.id, deviceName: device.name, online: device.kind === 'cloud', model }))), [devices, models]);
    // A stand-in for what the master model's skill would decide, from the person's own free models only (their computers and
    // pools, never a paid online model): tools for steps that look things up, a coding model for code, and a reviewer on a
    // different model from the steps it checks. With no free model there is no choice; the person picks.
    const placeFor = useCallback((role, avoid = []) => {
        const acts = actsOf(role);
        const free = available.filter((entry) => !entry.online);
        const others = free.filter((entry) => !avoid.includes(entry.model.name));
        const all = others.length ? others : free;
        if (!all.length) return { device: freeDevice, model: '' };
        const canTools = all.filter((entry) => (entry.model.capabilities || []).includes('tools') || !(entry.model.capabilities || []).length);
        const pick = ['coder', 'code-reviewer', 'tester'].includes(role) ? all.find((entry) => /cod/i.test(entry.model.name)) || canTools[0]
            : ['researcher', 'fact-checker', 'analyst'].includes(role) || acts !== 'worker' ? canTools[0]
            : all[0];
        const entry = pick || all[0];
        return { device: entry.device, model: entry.model.name };
    }, [available, freeDevice]);
    const waiting = devices.filter((device) => device.online && !device.paused).some((device) => !models[device.id] || (!models[device.id].loaded));
    return {
        ready: asked.devices && asked.skills && !waiting,
        available, placeFor, skillsNamed, freeDevice,
        devices, models, skills, sources, tools, deviceOf, modelOf, preferred, skillsFor
    };
};

// The chat page's computer and model picker, for a step's model.
// The chat page's Attach menu: a file from this computer or from FilesystemOne.
const TEXT_FILES = /\.(txt|md|markdown|csv|tsv|json|jsonl|log|xml|ya?ml|html?|js|jsx|ts|tsx|py|java|c|cpp|h|cs|go|rs|rb|php|sql|sh|css|ini|toml)$/i;
const CHAT_FILES = '.txt,.md,.markdown,.csv,.tsv,.json,.jsonl,.log,.pdf,.docx,.xml,.yaml,.yml,.html,.htm,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.rb,.php,.sql,.sh,.css,.ini,.toml,.png,.jpg,.jpeg,.webp,.gif';
const AttachPop = ({ onPath, onUpload, accept, disabled = false }) => {
    const [open, setOpen] = useState(false);
    const [view, setView] = useState('main');
    const input = useRef(null);
    const { error: notifyError } = useNotification();
    return (
        <>
            <Pop label="Attach" icon="FiPaperclip" iconOnly size="xs" open={open} onOpen={() => { setView('main'); setOpen(true); }} onClose={() => setOpen(false)} disabled={disabled} width={view === 'files' ? '440px' : '240px'}>
                {view === 'files' ? (
                    <FileBrowser mode="read" onPick={(path) => { setOpen(false); onPath(path); }} onBack={() => setView('main')} />
                ) : (
                    <Container layout="flex-column" gap="none" padding="none" width="100%">
                        <Row icon="FiMonitor" label="From this computer" onClick={() => { setOpen(false); input.current?.click(); }} />
                        <Row icon="FiHardDrive" label="From my files" onClick={() => setView('files')} />
                    </Container>
                )}
            </Pop>
            <Input
                ref={input}
                type="file"
                hidden
                accept={accept}
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (!file) return;
                    if (file.size > 20 * 1024 * 1024) {
                        notifyError('This file is larger than 20 MB. Use a smaller file.');
                        return;
                    }
                    onUpload(file);
                }}
            />
        </>
    );
};

// A step's files are FilesystemOne paths. A file from this computer is saved under the person's Arena folder first, so
// the step can read it later.
const folderPart = (text) => String(text || '').replace(/[\/,"\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim() || 'New project';
const StepFiles = ({ values, set, project, username }) => {
    const { error: notifyError } = useNotification();
    const [working, setWorking] = useState(false);
    const files = list(values.files);
    const add = (path) => {
        if (path.includes(',') || path.includes('"')) { notifyError('A file whose path has a comma or a quote cannot be attached to a step. Rename it first.'); return; }
        if (!files.includes(path)) set({ files: [...files, path].join(',') });
    };
    const upload = async (file) => {
        if (!TEXT_FILES.test(file.name)) { notifyError('A step can carry text files from this computer. Put other kinds in My files first, then attach them from there.'); return; }
        setWorking(true);
        try {
            const saved = await fileService.save(`/${folderPart(username)}/Arena/${folderPart(project.name)}`, folderPart(file.name), await file.text());
            add(saved.path);
        } catch (error) {
            notifyError(describeError(error, 'The file could not be saved to your files.'));
        } finally {
            setWorking(false);
        }
    };
    return (
        <Container layout="flex" wrap align="center" gap="xs" padding="none" width="100%">
            {files.map((path) => (
                <Button key={path} size="xs" title={`${path}. Click to remove.`} onClick={() => set({ files: files.filter((one) => one !== path).join(',') })}>
                    <Icon name="FiFileText" size="xs" />{path.split('/').pop()}<Icon name="FiX" size="xs" />
                </Button>
            ))}
            <AttachPop onPath={add} onUpload={upload} accept=".txt,.md,.markdown,.csv,.tsv,.json,.jsonl,.log,.xml,.yaml,.yml,.html,.htm,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.rb,.php,.sql,.sh,.css,.ini,.toml" disabled={working} />
            {working && <Typography size="xxs" color="muted">Saving to your files…</Typography>}
        </Container>
    );
};

const StepPicker = ({ values, set, pickers }) => {
    const [open, setOpen] = useState(false);
    const device = values.device || pickers.preferred;
    const entry = pickers.models[device] || {};
    return (
        <ModelPicker
            devices={pickers.devices}
            currentDevice={device}
            models={entry.list || []}
            modelsLoaded={entry.loaded !== false && Boolean(entry.list)}
            modelState={{ device, failed: entry.failed, others: [] }}
            currentModel={values.model}
            onDevice={(id) => set({ device: id, model: '' })}
            onModel={(name) => { set({ device, model: name }); setOpen(false); }}
            open={open}
            onOpen={() => setOpen(true)}
            onClose={() => setOpen(false)}
        />
    );
};

// =============================================================================
// THE PLAN CHECKER
// =============================================================================
const checkPlan = (steps, pickers) => {
    const problems = {};
    const add = (id, text) => { (problems[id] = problems[id] || []).push(text); };
    const ids = new Set(steps.map((step) => step.id));
    const managers = steps.filter((step) => step.acts === 'manager');
    for (const step of steps) {
        const device = pickers.deviceOf(step.device);
        const model = pickers.modelOf(step.device, step.model);
        const loaded = pickers.models[step.device]?.loaded;
        if (!step.instructions || step.instructions === 'New step') add(step.id, 'Write what this step should do.');
        if (!roleOf(step.role)) add(step.id, 'Choose a role.');
        if (!step.model) add(step.id, 'Choose a model.');
        else if (!device) add(step.id, 'Its computer is no longer on your account.');
        else if (!device.online || device.paused) add(step.id, `${device.name} is ${device.paused ? 'paused' : 'offline'}.`);
        else if (loaded && !model) add(step.id, `${step.model} is not on ${device.name}.`);
        if (model && !usesTools(model) && step.tools.length > 0) add(step.id, `${model.displayName || model.name} cannot use tools.`);
        if (step.skills.length > MAX_SKILLS) add(step.id, `At most ${MAX_SKILLS} skills a step.`);
        if (step.acts === 'reviewer' && !step.after.some((id) => steps.find((other) => other.id === id)?.acts === 'worker')) add(step.id, 'A reviewer needs a worker step connected into it.');
        if (step.acts === 'manager' && step.after.some((id) => steps.find((other) => other.id === id)?.acts !== 'manager')) add(step.id, 'A manager waits only on another manager.');
        if (step.after.includes(step.id)) add(step.id, 'This step waits on itself.');
    }
    if (managers.length === 0) steps.filter((step) => step.acts === 'worker').forEach((step) => add(step.id, 'Add a manager step to review the work.'));
    const state = {};
    const visit = (id, path) => {
        if (state[id] === 'done') return;
        if (state[id] === 'open') {
            path.slice(path.indexOf(id)).forEach((stepId) => add(stepId, 'Steps wait on each other in a circle.'));
            return;
        }
        state[id] = 'open';
        for (const before of steps.find((step) => step.id === id)?.after || []) if (ids.has(before) && before !== id) visit(before, [...path, id]);
        state[id] = 'done';
    };
    steps.forEach((step) => visit(step.id, []));
    for (const id of Object.keys(problems)) problems[id] = [...new Set(problems[id])];
    return problems;
};

// =============================================================================
// THE PRETEND RUN
// =============================================================================
const ACTIVE = new Set(['starting', 'working', 'reviewing']);
const ENDED = new Set(['done', 'failed', 'skipped', 'stopped']);
const STEP_LOOK = {
    waiting: { label: 'Waiting', color: 'default', canvas: 'neutral' },
    starting: { label: 'Starting', color: 'tertiary', canvas: 'tertiary' },
    working: { label: 'Working', color: 'tertiary', canvas: 'tertiary' },
    reviewing: { label: 'Being reviewed', color: 'warning', canvas: 'warning' },
    done: { label: 'Done', color: 'success', canvas: 'success' },
    partly: { label: 'Not fully accepted', color: 'warning', canvas: 'warning' },
    failed: { label: 'Failed', color: 'error', canvas: 'error' },
    skipped: { label: 'Skipped', color: 'default', canvas: 'neutral' },
    stopped: { label: 'Stopped', color: 'default', canvas: 'neutral' },
    managing: { label: 'Managing', color: 'tertiary', canvas: 'tertiary' },
    watching: { label: 'Reviewing', color: 'warning', canvas: 'warning' }
};
const lookOf = (step) => STEP_LOOK[step.state === 'done' && !step.accepted ? 'partly' : step.state];
const RUN_LOOK = {
    running: { label: 'Running', color: 'tertiary' },
    stopping: { label: 'Stopping after the reply in progress', color: 'warning' },
    answering: { label: 'Writing the final answer', color: 'tertiary' },
    done: { label: 'Finished', color: 'success' },
    partial: { label: 'Finished, steps missing', color: 'warning' },
    stopped: { label: 'Stopped', color: 'default' },
    failed: { label: 'Failed', color: 'error' }
};
const runActive = (run) => Boolean(run) && ['running', 'stopping', 'answering'].includes(run.status);

const newRun = (project, number, pickers) => {
    const steps = readSteps(project.plan);
    const nameFor = (step) => pickers.modelOf(step.device, step.model)?.displayName || step.model || 'A model';
    // The top manager writes the final answer; each step is reviewed by the nearest manager connected before it.
    const manager = steps.find((step) => step.acts === 'manager' && step.after.length === 0) || steps.find((step) => step.acts === 'manager');
    const nearestManager = (step) => {
        const seen = new Set([step.id]);
        let ring = step.after;
        while (ring.length > 0) {
            const found = steps.find((other) => ring.includes(other.id) && other.acts === 'manager');
            if (found) return found;
            ring.forEach((id) => seen.add(id));
            ring = [...new Set(ring.flatMap((id) => steps.find((other) => other.id === id)?.after || []))].filter((id) => !seen.has(id));
        }
        return manager;
    };
    return {
        id: `run-${Date.now()}`,
        number,
        startedAt: new Date().toISOString(),
        status: 'running',
        final: null,
        wait: 0,
        manager: manager ? nameFor(manager) : 'The manager',
        steps: steps.map((step) => {
            const reviewer = steps.find((other) => other.acts === 'reviewer' && other.after.includes(step.id));
            return {
                ...step,
                who: nameFor(step),
                reviewedBy: reviewer ? nameFor(reviewer) : step.acts === 'worker' && nearestManager(step) ? nameFor(nearestManager(step)) : null,
                lanes: pickers.deviceOf(step.device)?.kind === 'cloud' ? [] : [step.device],
                state: step.acts === 'manager' ? 'managing' : 'waiting',
                wait: 0,
                tries: 0,
                log: [],
                accepted: step.acts !== 'worker',
                message: ''
            };
        })
    };
};

const advance = (run, settings) => {
    if (run.status === 'answering') {
        if (run.wait > 1) return { ...run, wait: run.wait - 1 };
        const workers = run.steps.filter((step) => step.acts === 'worker');
        return {
            ...run,
            status: workers.every((step) => step.state === 'done') ? 'done' : 'partial',
            final: finalAnswer(run),
            endedAt: new Date().toISOString(),
            steps: run.steps.map((step) => (step.acts === 'manager' ? { ...step, state: 'done', log: [...step.log, { kind: 'accept', who: step.who, text: 'Wrote the final answer from the accepted results.' }] } : step))
        };
    }
    const steps = run.steps.map((step) => ({ ...step, log: [...step.log] }));
    const workers = steps.filter((step) => step.acts === 'worker');
    for (const step of workers) {
        if (!ACTIVE.has(step.state)) continue;
        if (step.wait > 1) { step.wait -= 1; continue; }
        if (step.state === 'starting') {
            Object.assign(step, { state: 'working', wait: 2 });
        } else if (step.state === 'working') {
            step.log.push({ kind: 'draft', who: step.who, text: draftOf(step, step.tries) });
            Object.assign(step, { state: 'reviewing', wait: 2 });
        } else if (step.state === 'reviewing') {
            const by = step.reviewedBy || run.manager;
            const wanted = wantedSendBacks(step);
            if (step.tries < wanted && step.tries < settings.sendBack) {
                step.log.push({ kind: 'note', who: by, text: noteOf(step, step.tries) });
                Object.assign(step, { state: 'working', wait: 2, tries: step.tries + 1 });
            } else {
                const accepted = step.tries >= wanted;
                step.log.push({ kind: accepted ? 'accept' : 'kept', who: by, text: accepted ? 'Accepted.' : `Sent back ${step.tries} ${step.tries === 1 ? 'time' : 'times'}, the limit. The best version is kept and marked as not fully accepted.` });
                Object.assign(step, { state: 'done', accepted });
            }
        }
    }
    for (const reviewer of steps.filter((step) => step.acts === 'reviewer')) {
        const inputs = steps.filter((other) => reviewer.after.includes(other.id));
        if (ENDED.has(reviewer.state)) continue;
        if (inputs.some((other) => ['failed', 'skipped', 'stopped'].includes(other.state))) Object.assign(reviewer, { state: 'skipped', message: 'Nothing to review: a step before it did not finish.' });
        else if (inputs.every((other) => other.state === 'done')) {
            reviewer.log.push({ kind: 'accept', who: reviewer.who, text: `Reviewed ${inputs.map((other) => `"${other.name}"`).join(' and ')}.` });
            Object.assign(reviewer, { state: 'done', accepted: inputs.every((other) => other.accepted) });
        } else if (inputs.some((other) => other.state === 'reviewing')) reviewer.state = 'watching';
        else if (reviewer.state === 'watching') reviewer.state = 'waiting';
    }
    if (run.status === 'running') {
        for (const step of workers) {
            if (step.state !== 'waiting') continue;
            const before = steps.filter((other) => step.after.includes(other.id));
            const lost = before.find((other) => ['failed', 'skipped', 'stopped'].includes(other.state));
            if (lost) { Object.assign(step, { state: 'skipped', message: `Not run, because "${lost.name}" did not finish.` }); continue; }
            if (!before.every((other) => other.state === 'done')) continue;
            if (steps.some((other) => ACTIVE.has(other.state) && other.lanes.some((lane) => step.lanes.includes(lane)))) continue;
            if (settings.offline && step.lanes.length) { Object.assign(step, { state: 'failed', message: 'Its computer went offline, so this step ended. Steps that do not need it carry on.' }); continue; }
            Object.assign(step, { state: 'starting', wait: 1 });
        }
    }
    const next = { ...run, steps };
    if (workers.some((step) => ACTIVE.has(step.state))) return next;
    if (run.status === 'stopping') return { ...next, status: 'stopped', endedAt: new Date().toISOString(), steps: steps.map((step) => (step.acts === 'manager' ? { ...step, state: 'stopped' } : step)) };
    const pending = steps.filter((step) => step.acts !== 'manager' && !ENDED.has(step.state));
    if (pending.length === 0) return workers.some((step) => step.state === 'done') ? { ...next, status: 'answering', wait: 2 } : { ...next, status: 'failed', endedAt: new Date().toISOString() };
    return next;
};

// =============================================================================
// TALKING WITH THE MASTER MODEL
// =============================================================================
// Until the Arena Master skill is on the server the chat runs on, the page gives the model the part of it about the page.
const MASTER_SKILL_ID = 'mollama-arena-master';
const ARENA_GUIDE = `You are the master model on Mollama's Arena page. You design an agentic workflow with the person and draw it on the canvas; other models do the steps. Every message from the page starts with an <arena> block: the person's computers and models (use only these), the roles, connected tools, the plan as it stands as flow text, the plan check, and what the person changed since your last reply.

To draw or change the plan, write the whole plan as one block:
<Flow>
  <Node id="research" label="**Find good sources**&#10;&#10;What the step must hand over, what it is given, the standard." role="researcher" device="DEVICE ID" model="MODEL NAME" tools="TOOL ID" skills="SKILL ID OR NAME" x="0" y="0" />
  <Edge source="research" target="write" />
</Flow>
An Edge means the target waits for the source and is given its result. Keep the ids of steps already there. Lay steps out left to right, about 340 apart across and 220 down. Every plan has at least one manager step (role="manager"): the top one waits on nothing and writes the final answer, a manager may lead a branch under another manager, and each step is reviewed by the nearest manager connected before it, or by a reviewer step connected after it. Give each step the best model for it from the list: one that can use tools for lookups, files or programs; a coding model for code; the most context for long material; images for pictures; a thinking or large model for judgement; a small local model for plain drafting; a different model from the step it checks for a reviewer; the most reliable for the manager. Use only the person's own free models (their computers and pools): never put a paid online model in a plan, even when it would be better; the person may move a step to one themselves, and then say what it will cost. Spread steps that run at the same time across computers, and avoid models that are too large or offline. At most eight skills a step. A step may carry files: files="PATH,PATH" lists FilesystemOne paths the step's model reads; keep the files the person attached to a step, and give a step the files it needs.

Reply like a chat: a few short lines saying what you drew and why each step has its model. When the person changed the plan, say plainly whether each change is a good idea and why, and redraw only when they ask or a change breaks the plan. Ask at most two questions when the outcome is unclear.`;

// The master model only designs. Its skills are given to it to read, never switched on, so no skill's functions are offered,
// and its chat has no connected tools: any action belongs to a step on the canvas.
const MASTER_RULES = `You are the Arena's master model. You only design the workflow on the canvas with the person; you never do the work yourself.
- Do not search the web, read pages, calculate, run programs, read or save files, or call any other function to do a task, even when one is offered. The only functions you may use are find_skill, to choose skills for steps, and ask_user, to ask the person something.
- The guidance below (skills) is for reading: follow it in how you plan and how you judge the plan. Do not carry out what a skill describes; give that work to a step on the canvas, with the skill on that step.
- When the person asks for something to be done (research, writing, code, a file), answer by adding or changing steps that will do it, with the right model, skills and tools, and say which step does it.`;

// What the master model is given to read: its rules, the page guide while the Arena Master skill is not on the server, and
// the text of each skill chosen for it (at most eight, as a chat holds at most ten pieces of instructions).
const masterGuidance = async (skillIds, known) => {
    const skills = (await Promise.all(skillIds.slice(0, 8).map((id) => skillService.read(id).then((result) => result.skill).catch(() => null)))).filter(Boolean);
    return [
        { name: 'Arena master rules', text: MASTER_RULES, source: 'ai-base' },
        ...(known.some((skill) => skill.id === MASTER_SKILL_ID) && skillIds.includes(MASTER_SKILL_ID) ? [] : [{ name: 'Arena page', text: ARENA_GUIDE, source: 'ai-base' }]),
        ...skills.map((skill) => ({ name: `Guidance: ${skill.name}`, text: skill.text, source: 'ai-base' }))
    ];
};

const abilitiesOf = (model) => {
    const can = model.capabilities || [];
    return [
        can.length > 0 && !can.includes('tools') ? (usesTools(model) ? 'tools in words' : 'no tools') : 'can use tools',
        can.includes('vision') && 'reads images',
        can.includes('thinking') && 'thinks step by step',
        model.contextLength && `${Math.round(model.contextLength / 1000)}k context`,
        model.fit?.label,
        model.ready && 'loaded now',
        model.price && `$${model.price.input} read · $${model.price.output} written per million tokens`
    ].filter(Boolean).join('; ');
};

// What the master model is told about the page with every message.
const arenaBlock = ({ pickers, plan, problems, steps, changes, locked }) => {
    const lines = ['<arena>', locked ? 'PAGE: the plan is running or has run, so it is locked; do not draw until the person presses Redesign.' : 'PAGE: planning. You may draw.'];
    lines.push('', 'COMPUTERS AND MODELS (device id, then model="name" to write in a step):');
    for (const device of pickers.devices) {
        if (!device.online || device.paused) {
            lines.push(`- ${device.name} [device="${device.id}"]: ${device.paused ? 'paused' : 'offline'}, cannot run steps now`);
            continue;
        }
        const models = pickers.models[device.id]?.list || [];
        lines.push(`- ${device.name} [device="${device.id}"]${device.kind === 'cloud' ? ' (online service, paid from credit: never put these in a plan; only the person chooses them)' : device.kind === 'pool' ? ' (a pool: uses all of its computers)' : ''}${models.length ? '' : ': no chat models'}`);
        for (const model of models) lines.push(`  - model="${model.name}" ${model.displayName && model.displayName !== model.name ? `(${model.displayName}) ` : ''}${abilitiesOf(model)}`);
    }
    lines.push('', `ROLES: ${ROLES.map((role) => `${role.value} (${role.acts})`).join(', ')}.`);
    lines.push(`ROLE SKILLS (ids): ${ROLES.filter((role) => role.skills.length).map((role) => `${role.value}: ${pickers.skillsFor(role.value).join(', ') || 'none here'}`).join('; ')}. Use find_skill for others; a skill may be written by id or name.`);
    lines.push(`CONNECTED TOOLS: ${pickers.tools.length ? pickers.tools.map((tool) => `${tool.id} (${tool.name}${tool.ready ? '' : ', not ready'})`).join(', ') : 'none'}. Web search, reading a page, the calculator and the date are always on for a model that can use tools.`);
    lines.push('A step may carry files: files="PATH,PATH" in its details lists FilesystemOne paths (the person sets them in the settings of the step). Documents attached to a message are for you to read; a step only has the files its files attribute lists.');
    lines.push('', 'THE PLAN NOW:', plan && steps.length ? plan.trim() : '(empty)');
    const check = steps.filter((step) => problems[step.id]).map((step) => `- ${step.name}: ${problems[step.id].join(' ')}`);
    lines.push('', 'PLAN CHECK:', check.length ? check.join('\n') : 'ready to start');
    if (changes.length) lines.push('', 'WHAT THE PERSON CHANGED ON THE CANVAS SINCE YOUR LAST REPLY:', ...changes.map((change) => `- ${change}`));
    lines.push('</arena>');
    return lines.join('\n');
};

// What changed between two versions of the plan, said in words.
const planChanges = (before, after, pickers) => {
    if (!before || before === after) return [];
    const was = new Map(readSteps(before).map((step) => [step.id, step]));
    const now = new Map(readSteps(after).map((step) => [step.id, step]));
    const edges = (text) => new Set(parseFlow(text).edges.map((edge) => `${edge.source}>${edge.target}`));
    const nameOf = (id) => now.get(id)?.name || was.get(id)?.name || id;
    const modelName = (step) => (step.model ? `${pickers.modelOf(step.device, step.model)?.displayName || step.model} on ${pickers.deviceOf(step.device)?.name || 'an unknown computer'}` : 'no model');
    const out = [];
    for (const [id, step] of now) {
        const old = was.get(id);
        if (!old) { out.push(`added the step "${step.name}" (${step.role || 'no role'}, ${modelName(step)})`); continue; }
        if (old.instructions !== step.instructions) out.push(old.name !== step.name ? `renamed "${old.name}" to "${step.name}" and changed its instructions` : `changed the instructions of "${step.name}"`);
        if (old.role !== step.role) out.push(`made "${step.name}" a ${step.role || 'step with no role'} (was ${old.role || 'none'})`);
        if (old.model !== step.model || old.device !== step.device) out.push(`moved "${step.name}" to ${modelName(step)} (was ${modelName(old)})`);
        if (old.tools.join() !== step.tools.join()) out.push(`set the tools of "${step.name}" to ${step.tools.join(', ') || 'none'}`);
        if (old.skills.join() !== step.skills.join()) out.push(`set the skills of "${step.name}" to ${step.skills.map((skill) => pickers.skills.find((one) => one.id === skill)?.name || skill).join(', ') || 'none'}`);
        if (old.files.join() !== step.files.join()) out.push(`set the files of "${step.name}" to ${step.files.join(', ') || 'none'}`);
        if (old.changes !== step.changes) out.push(`${step.changes ? 'allowed' : 'stopped'} "${step.name}" ${step.changes ? 'to change things' : 'from changing things'}`);
    }
    for (const [id, step] of was) if (!now.has(id)) out.push(`deleted the step "${step.name}"`);
    const [a, b] = [edges(before), edges(after)];
    for (const edge of b) if (!a.has(edge)) out.push(`connected "${nameOf(edge.split('>')[0])}" to "${nameOf(edge.split('>')[1])}"`);
    for (const edge of a) if (!b.has(edge)) out.push(`removed the connector from "${nameOf(edge.split('>')[0])}" to "${nameOf(edge.split('>')[1])}"`);
    return out;
};

// The last plan a reply drew, made ready for the canvas: steps get the Arena's text size, and skills named by name get their ids.
const FLOW_BLOCK = /<Flow[\s>][\s\S]*?<\/Flow>/gi;
const drawnPlan = (text, pickers) => {
    const blocks = String(text || '').match(FLOW_BLOCK);
    if (!blocks) return null;
    const { nodes, edges, error } = parseFlow(blocks[blocks.length - 1]);
    if (error || nodes.length === 0) return null;
    const skillId = (value) => pickers.skills.find((skill) => skill.id === value || skill.name.toLowerCase() === value.toLowerCase())?.id || value;
    return writeFlow(nodes.map((entry) => (entry.type === 'group' ? entry : {
        ...entry,
        data: {
            ...entry.data,
            fontSize: entry.data.fontSize || STEP_TEXT,
            details: { ...(entry.data.details || {}), ...(entry.data.details?.skills ? { skills: list(entry.data.details.skills).map(skillId).join(',') } : {}) }
        }
    })), edges);
};
const saidText = (text) => String(text || '').replace(/```[a-z]*\s*(<Flow[\s>][\s\S]*?<\/Flow>)\s*```/gi, '$1').replace(FLOW_BLOCK, '').replace(/\n{3,}/g, '\n\n').trim();

// =============================================================================
// PROJECTS, KEPT IN THIS BROWSER
// =============================================================================
const SETTINGS = { sendBack: 2, changes: 'step', atOnce: 2, offline: false, speed: 700 };
const newProject = (name = 'New project') => ({ id: `project-${Date.now()}`, name, plan: null, messages: [], phase: 'planning', run: null, runs: [], createdAt: new Date().toISOString() });
const readKept = () => {
    try {
        const kept = JSON.parse(localStorage.getItem(KEPT) || 'null');
        if (!kept?.projects?.length) return null;
        // The first prototype named its starting project after a sample task; one still untouched starts afresh.
        const projects = kept.projects.map((project) => (project.name === 'Refund policy' && project.messages.length === 0 && project.runs.length === 0 ? { ...project, name: 'New project' } : project)).map((project) => (runActive(project.run)
            ? { ...project, phase: 'ran', run: { ...project.run, status: 'stopped', steps: project.run.steps.map((step) => (ACTIVE.has(step.state) || step.state === 'managing' ? { ...step, state: 'stopped', message: 'Stopped when the page was closed.' } : step)) } }
            : project));
        return { ...kept, projects, settings: { ...SETTINGS, ...kept.settings } };
    } catch {
        return null;
    }
};
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// =============================================================================
// SMALL PARTS
// =============================================================================
const Line = ({ entry }) => {
    const look = { draft: ['FiFileText', 'text', 'Draft'], note: ['FiCornerUpLeft', 'warning', 'Sent back'], accept: ['FiCheck', 'success', 'Review'], kept: ['FiAlertTriangle', 'warning', 'Review'] }[entry.kind];
    return (
        <Container layout="flex-column" gap="none" padding="none" width="100%">
            <Container layout="flex" gap="xs" align="center" padding="none">
                <Icon name={look[0]} size="xs" color={look[1]} />
                <Typography size="xxs" weight="semibold" color={look[1] === 'text' ? 'default' : look[1]}>{look[2]}</Typography>
                <Typography size="xxs" color="muted">{entry.who}</Typography>
            </Container>
            <Typography as="p" size="xxs" margin="none">{entry.text}</Typography>
        </Container>
    );
};

const StepResult = ({ step, title }) => (
    <Container layout="flex-column" gap="xs" padding="none" width="100%">
        <Container layout="flex" gap="xs" align="center" padding="none">
            {title && <Typography size="xxs" weight="semibold">{title}</Typography>}
            <Badge size="xxs" color={lookOf(step).color}>{lookOf(step).label}</Badge>
        </Container>
        {step.message && <Typography as="p" size="xxs" color={step.state === 'failed' ? 'error' : 'muted'} margin="none">{step.message}</Typography>}
        {step.log.length === 0 && !step.message && <Typography size="xxs" color="muted">Nothing written yet.</Typography>}
        {step.log.map((entry, index) => <Line key={index} entry={entry} />)}
    </Container>
);

const SettingsForm = ({ settings, onChange }) => (
    <Container layout="flex-column" gap="sm" padding="none" width="100%">
        <Typography size="xs" weight="semibold">Run settings</Typography>
        <Typography size="xxs" color="muted">The open decisions of Stage 6, to try out.</Typography>
        <Select size="xs" width="100%" label="Send a result back at most" value={String(settings.sendBack)} onChange={(value) => onChange({ sendBack: Number(value) })}
            options={[0, 1, 2, 3].map((count) => ({ value: String(count), label: count === 0 ? 'Never: accept the first result' : `${count} ${count === 1 ? 'time' : 'times'}${count === 2 ? ' (recommended)' : ''}` }))} />
        <Select size="xs" width="100%" label="Tools that change things" value={settings.changes} onChange={(value) => onChange({ changes: value })}
            options={[{ value: 'step', label: 'Allowed or refused in each step (recommended)' }, { value: 'never', label: 'Never during a run' }]} />
        <Select size="xs" width="100%" label="Projects running at once" value={String(settings.atOnce)} onChange={(value) => onChange({ atOnce: Number(value) })}
            options={[1, 2, 3].map((count) => ({ value: String(count), label: `${count}${count === 2 ? ' (recommended)' : ''}` }))} />
        <Select size="xs" width="100%" label="Pretend speed" value={String(settings.speed)} onChange={(value) => onChange({ speed: Number(value) })}
            options={[{ value: '1400', label: 'Slow' }, { value: '700', label: 'Normal' }, { value: '250', label: 'Fast' }]} />
        <Switch size="xs" label="A computer goes offline mid-run" checked={settings.offline} onChange={(event) => onChange({ offline: event.target.checked })} />
    </Container>
);

const MasterChat = ({ project, name, writing, live, locked, attached, onAttach, onRemoveFile, onSend, onStop }) => {
    const [words, setWords] = useState('');
    const send = () => {
        if (!words.trim()) return;
        onSend(words.trim());
        setWords('');
    };
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%">
            {project.messages.length === 0 && (
                <Container layout="flex-column" gap="xs" padding="none" width="100%">
                    <Typography as="p" size="xxs" color="muted" margin="none">Describe the outcome you want. The master model plans it as steps on the canvas, picks a model and skills for each from what you have, and comments when you change the canvas. While you plan, it is the only model the Arena uses.</Typography>
                </Container>
            )}
            <Container layout="flex-column" gap="xs" padding="none" width="100%" maxHeight="40vh" overflow="auto">
                {project.messages.map((message, index) => (
                    <Container key={index} layout="flex-column" gap="none" padding="none" width="100%">
                        <Typography size="xxs" weight="semibold" color={message.from === 'error' ? 'error' : message.from === 'person' || message.from === 'edit' ? 'muted' : 'primary'}>
                            {message.from === 'person' ? 'You' : message.from === 'edit' ? 'You changed the canvas' : message.from === 'error' ? 'Could not reach the model' : name}
                        </Typography>
                        {message.from === 'master'
                            ? <Typography as="div" size="xxs"><Markdown text={message.text} /></Typography>
                            : <Typography as="p" size="xxs" margin="none" color={message.from === 'edit' ? 'muted' : 'default'}>{message.text}</Typography>}
                        {message.drew && <Badge size="xxs" color="success">Drew the plan on the canvas</Badge>}
                    </Container>
                ))}
                {writing && (
                    <Container layout="flex-column" gap="none" padding="none" width="100%">
                        <Typography size="xxs" weight="semibold" color="primary">{name}</Typography>
                        {saidText(live.text) ? <Typography as="div" size="xxs"><Markdown text={saidText(live.text)} /></Typography> : <Typography as="p" size="xxs" margin="none">{live.note || 'Thinking…'}</Typography>}
                        {/<Flow[\s>]/i.test(live.text) && <Typography size="xxs" color="muted">Drawing the plan…</Typography>}
                    </Container>
                )}
            </Container>
            {locked ? <Typography size="xxs" color="muted">The plan is locked while it runs or after a run. Redesign to plan again.</Typography> : (
                <Container layout="flex-column" gap="xs" padding="none" width="100%">
                {(attached.files.length > 0 || attached.working) && (
                    <Container layout="flex" wrap align="center" gap="xs" padding="none" width="100%">
                        {attached.files.map((file) => (
                            <Button key={file.id} size="xs" title={`${file.path || file.name}. Click to remove.`} onClick={() => onRemoveFile(file.id)}>
                                <Icon name="FiFileText" size="xs" />{file.name}<Icon name="FiX" size="xs" />
                            </Button>
                        ))}
                        {attached.working && <Typography size="xxs" color="muted">Reading the document…</Typography>}
                    </Container>
                )}
                <Container layout="flex" gap="xs" padding="none" width="100%" align="end" wrap={false}>
                    <AttachPop onPath={(path) => onAttach((chatId, index) => chatService.attachFile(chatId, path, index))} onUpload={(file) => onAttach((chatId, index) => chatService.attachUpload(chatId, file, index))} accept={CHAT_FILES} disabled={writing || attached.working} />
                    <Input size="xs" multiline rows={2} flexFill value={words} onChange={(event) => setWords(event.target.value)} placeholder={project.messages.length === 0 ? 'Describe the outcome you want' : 'Ask for a change'} aria-label="Message to the master model"
                        onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(); } }} />
                    {writing
                        ? <Button size="xs" color="secondary" round onClick={onStop} title="Stop" aria-label="Stop"><Icon name="FiSquare" size="xs" /></Button>
                        : <Button size="xs" color="primary" round disabled={!words.trim() || attached.working} onClick={send} title="Send" aria-label="Send"><Icon name="FiSend" size="xs" /></Button>}
                </Container>
                </Container>
            )}
        </Container>
    );
};

// The master model: chosen with the chat page's picker, given skills with the chat page's table, and shown every model
// it can give a step.
const MasterPanel = ({ project, pickers, master, onMaster, writing, live, locked, attached, onAttach, onRemoveFile, onSend, onStop, onFull }) => {
    const [pop, setPop] = useState(null);
    // The master model starts on one of the person's own free models; they may choose any, a paid online one included.
    const device = master.device || pickers.freeDevice;
    const entry = pickers.models[device] || {};
    const name = pickers.modelOf(master.device, master.model)?.displayName || master.model || 'The master model';
    const chosen = list(master.skills);
    return (
        <Container layout="flex-column" gap="sm" padding="none" width="100%">
            <Container layout="flex-column" gap="none" padding="none" width="100%">
                <Typography as="h2" size="sm" weight="semibold">Master model</Typography>
                <Container layout="flex" align="center" gap="xxs" padding="none" width="100%">
                    <ModelPicker
                        devices={pickers.devices}
                        currentDevice={device}
                        models={entry.list || []}
                        modelsLoaded={entry.loaded !== false && Boolean(entry.list)}
                        modelState={{ device, failed: entry.failed, others: [] }}
                        currentModel={master.model}
                        onDevice={(id) => onMaster({ device: id, model: '' })}
                        onModel={(model) => { onMaster({ device, model }); setPop(null); }}
                        open={pop === 'model'}
                        onOpen={() => setPop('model')}
                        onClose={() => setPop(null)}
                    />
                    <Pop label={`Skills (${chosen.length})`} icon="FiZap" iconOnly size="xs" mark={chosen.length ? <Badge size="xxs" color="primary">{chosen.length}</Badge> : null} open={pop === 'skills'} onOpen={() => setPop('skills')} onClose={() => setPop(null)} width="900px" tall>
                        <Typography size="xxs" color="muted">{`Skills the master model works by. It starts with ${MASTER_SKILLS.join(' and ')}.`}</Typography>
                        <SkillTable size="xs" startOpen={false} skills={pickers.skills} sources={pickers.sources} chosen={chosen} max={MAX_SKILLS} onChoose={(ids) => onMaster({ skills: ids.join(',') })} onFull={onFull} onAddSkill={() => window.open('/tools', '_blank', 'noopener')} />
                    </Pop>
                </Container>
            </Container>
            <MasterChat project={project} name={name} writing={writing} live={live} locked={locked} attached={attached} onAttach={onAttach} onRemoveFile={onRemoveFile} onSend={onSend} onStop={onStop} />
        </Container>
    );
};

const RunsView = ({ runs }) => {
    const [compare, setCompare] = useState([]);
    if (runs.length === 0) return <Typography size="xxs" color="muted">No runs yet. Each run is kept here, so earlier results can be compared.</Typography>;
    const chosen = compare.map((id) => runs.find((run) => run.id === id)).filter(Boolean);
    return (
        <Container layout="flex-column" gap="sm" padding="none" width="100%">
            <Typography size="xs" weight="semibold">Runs</Typography>
            {[...runs].reverse().map((run) => (
                <Container key={run.id} layout="flex" justify="between" align="center" gap="xs" padding="none" width="100%" wrap={false}>
                    <Container layout="flex-column" gap="none" padding="none">
                        <Typography size="xxs" weight="semibold">Run {run.number} · {RUN_LOOK[run.status].label}</Typography>
                        <Typography size="xxs" color="muted">{when(run.startedAt)} · {run.manager} managing</Typography>
                    </Container>
                    {runs.length > 1 && (
                        <Button size="xxs" flat selected={compare.includes(run.id)} onClick={() => setCompare((now) => (now.includes(run.id) ? now.filter((id) => id !== run.id) : [...now, run.id].slice(-2)))}>
                            <Icon name="FiColumns" size="xs" />{compare.includes(run.id) ? 'Chosen' : 'Compare'}
                        </Button>
                    )}
                </Container>
            ))}
            {chosen.length === 2 && (
                <Container layout="grid" columns={2} gap="sm" padding="none" width="100%">
                    {chosen.map((run) => (
                        <Card key={run.id} layout="flex-column" padding="sm" gap="xs" borderStrength="soft">
                            <Typography size="xxs" weight="semibold">Run {run.number}</Typography>
                            {run.steps.filter((step) => step.acts !== 'manager').map((step) => (
                                <Container key={step.id} layout="flex" justify="between" gap="xs" padding="none" width="100%" wrap={false}>
                                    <Typography size="xxs" truncate>{step.name}</Typography>
                                    <Badge size="xxs" color={lookOf(step).color}>{lookOf(step).label}</Badge>
                                </Container>
                            ))}
                            <Divider />
                            <Typography as="p" size="xxs" margin="none">{run.final || 'No final answer.'}</Typography>
                        </Card>
                    ))}
                </Container>
            )}
        </Container>
    );
};

const ProjectMenu = ({ project, projects, onOpen, onRename, onDelete }) => (
    <Container layout="flex-column" gap="sm" padding="none" width="100%">
        <Input size="xs" width="100%" label="Name" value={project.name} onChange={(event) => onRename(event.target.value)} />
        <Typography size="xxs" weight="semibold">Projects</Typography>
        <Container layout="flex-column" gap="xs" padding="none" width="100%" maxHeight="40vh" overflow="auto">
            {projects.map((entry) => (
                <Button key={entry.id} size="xs" flat align="start" selected={entry.id === project.id} onClick={() => onOpen(entry.id)}>
                    <Icon name={runActive(entry.run) ? 'FiActivity' : entry.phase === 'finished' ? 'FiCheckCircle' : 'FiFolder'} size="xs" />{entry.name}
                </Button>
            ))}
        </Container>
        <Button size="xs" color="error" flat align="start" disabled={runActive(project.run)} onClick={onDelete}><Icon name="FiTrash2" size="xs" />Delete this project</Button>
    </Container>
);

// =============================================================================
// THE PAGE: ONE FLOW, WITH EVERYTHING ELSE FLOATING ON IT
// =============================================================================
const ArenaPage = () => {
    const { success, warning, info, confirm, error: notifyError } = useNotification();
    const { user } = useAuth();
    const pickers = usePickers();
    const kept = useMemo(readKept, []);
    const [projects, setProjects] = useState(() => kept?.projects || [newProject()]);
    const [openId, setOpenId] = useState(() => kept?.openId || null);
    const [settings, setSettings] = useState(() => kept?.settings || SETTINGS);
    const [writing, setWriting] = useState(false);
    const [live, setLive] = useState({ text: '', note: '' });
    const [memoryOpen, setMemoryOpen] = useState(false);
    const [masterOpen, setMasterOpen] = useState(false);
    const flow = useRef(null);

    const project = projects.find((entry) => entry.id === openId) || projects[0];
    const update = useCallback((id, change) => setProjects((current) => current.map((entry) => (entry.id === id ? { ...entry, ...(typeof change === 'function' ? change(entry) : change) } : entry))), []);

    // A project starts with an empty canvas, and a master model on the person's own computer and model.
    useEffect(() => {
        if (!project || !pickers.ready) return;
        if (!project.plan) update(project.id, { plan: writeFlow([], []) });
        if (!project.master) update(project.id, { master: { ...pickers.placeFor('manager'), skills: pickers.skillsNamed(MASTER_SKILLS).join(',') } });
    }, [project?.id, project?.plan, project?.master, pickers.ready, pickers.placeFor, pickers.skillsFor, pickers.skillsNamed, update]);

    useEffect(() => {
        try { localStorage.setItem(KEPT, JSON.stringify({ projects, openId: project?.id, settings })); } catch { /* kept for this visit only */ }
    }, [projects, project?.id, settings]);

    const anyRunning = projects.some((entry) => runActive(entry.run));
    useEffect(() => {
        if (!anyRunning) return undefined;
        const timer = setInterval(() => {
            setProjects((current) => current.map((entry) => {
                if (!runActive(entry.run)) return entry;
                const run = advance(entry.run, settings);
                if (runActive(run)) return { ...entry, run };
                return { ...entry, run, phase: 'ran', runs: [...entry.runs.filter((old) => old.id !== run.id), run] };
            }));
        }, settings.speed);
        return () => clearInterval(timer);
    }, [anyRunning, settings]);

    const lastStatus = useRef({});
    useEffect(() => {
        for (const entry of projects) {
            const status = entry.run?.status;
            const before = lastStatus.current[entry.id];
            if (before && before !== status && runActive({ status: before }) && !runActive(entry.run)) {
                if (status === 'done') success(`${entry.name}: run ${entry.run.number} finished.`);
                else if (status !== 'stopped') warning(`${entry.name}: run ${entry.run.number} ${status === 'failed' ? 'failed' : 'finished with steps missing'}.`);
            }
            lastStatus.current[entry.id] = status;
        }
    }, [projects, success, warning]);

    useEffect(() => {
        const timer = setTimeout(() => flow.current?.fit(), 150);
        return () => clearTimeout(timer);
    }, [project?.id, project?.phase]);

    const steps = useMemo(() => (project?.plan ? readSteps(project.plan) : []), [project?.plan]);
    const problems = useMemo(() => checkPlan(steps, pickers), [steps, pickers]);
    const problemCount = Object.values(problems).flat().length;
    const planning = project?.phase === 'planning';
    const run = project?.run;
    const showRun = Boolean(run) && !planning;
    const running = runActive(run);
    const workerCount = steps.filter((step) => step.acts === 'worker').length;

    const looks = useMemo(() => {
        if (showRun) {
            return Object.fromEntries(run.steps.map((step) => [step.id, {
                color: lookOf(step).canvas,
                moving: ACTIVE.has(step.state),
                details: { state: `${lookOf(step).label}${step.tries ? `, sent back ${step.tries} ${step.tries === 1 ? 'time' : 'times'}` : ''}` }
            }]));
        }
        // While planning a step keeps the colour the person gave it; what it still needs is a line on the step.
        return Object.fromEntries(steps.filter((step) => problems[step.id]).map((step) => [step.id, { details: { state: `To fix: ${problems[step.id].join(' ')}` } }]));
    }, [showRun, run, steps, problems]);

    const onCanvas = useCallback((text) => {
        if (!project || project.phase !== 'planning') return;
        const plain = unshown(text);
        if (plain !== project.plan) update(project.id, { plan: plain });
    }, [project, update]);

    const toolOptions = useMemo(() => pickers.tools.map((tool) => ({ value: tool.id, label: tool.ready ? tool.name : `${tool.name} · not ready` })), [pickers.tools]);

    const stepFields = useCallback((details) => {
        const model = pickers.modelOf(details.device, details.model);
        return [
            ...(details.state ? [{ key: 'state', label: 'Now', readOnly: true, wide: true }] : []),
            { key: 'role', label: 'Role', type: 'select', wide: true, options: ROLE_OPTIONS, sets: (value) => ({ skills: pickers.skillsFor(value).join(',') }) },
            {
                key: 'model',
                label: 'Model',
                type: 'custom',
                wide: true,
                text: (values) => (values.model ? [pickers.deviceOf(values.device)?.name, pickers.modelOf(values.device, values.model)?.displayName || values.model] : []),
                below: (values) => {
                    const model = pickers.modelOf(values.device, values.model);
                    return model ? <ModelBadges model={model} size="xxs" /> : null;
                },
                render: ({ values, set }) => <StepPicker values={values} set={set} pickers={pickers} />
            },
            { key: 'tools', label: 'Tools', type: 'multiselect', wide: true, options: toolOptions, placeholder: model && !usesTools(model) ? 'This model cannot use tools' : toolOptions.length ? 'Web search, page reader, calculator and date are always on' : 'No tools connected; add one under Tools' },
            {
                key: 'files',
                label: 'Files',
                type: 'custom',
                wide: true,
                text: (values) => list(values.files).map((path) => path.split('/').pop()),
                render: ({ values, set }) => <StepFiles values={values} set={set} project={project} username={user?.username} />
            },
            ...(list(details.tools).length > 0 && settings.changes === 'step' ? [{ key: 'changes', label: 'May change things', type: 'switch', wide: true }] : []),
            {
                key: 'skills',
                label: 'Skills',
                type: 'custom',
                wide: true,
                text: (values) => list(values.skills).map((id) => pickers.skills.find((skill) => skill.id === id)?.name || id).join(', '),
                render: ({ values, set }) => (
                    <SkillTable
                        size="xs"
                        startOpen={false}
                        skills={pickers.skills}
                        sources={pickers.sources}
                        chosen={list(values.skills)}
                        max={MAX_SKILLS}
                        onChoose={(ids) => set({ skills: ids.join(',') })}
                        onFull={() => warning(`A step holds at most ${MAX_SKILLS} skills. Take one off to add another.`)}
                        onAddSkill={() => window.open('/tools', '_blank', 'noopener')}
                    />
                )
            }
        ];
    }, [pickers, toolOptions, settings.changes, warning, project?.name, user?.username]);

    // One turn of the conversation with the master model, on a chat of its own on the person's account. Each message carries
    // the page as it is; a plan the reply writes is drawn on the canvas. With no words, it is a note that the person
    // changed the canvas, asking the model what it thinks of the changes.
    const masterChat = useRef(null);
    const [attached, setAttached] = useState({ files: [], working: false });
    const masterChatId = project?.master?.chatId;

    // The documents waiting on the master's chat, as the server holds them.
    useEffect(() => {
        if (!masterChatId) { setAttached((now) => (now.files.length ? { ...now, files: [] } : now)); return; }
        let current = true;
        chatService.get(masterChatId).then((result) => current && setAttached((now) => ({ ...now, files: result.chat?.pendingAttachments || [] }))).catch(() => {});
        return () => { current = false; };
    }, [masterChatId]);

    // The master's chat is made on the first message or the first document, whichever comes first.
    const ensureMasterChat = async (id, master, projectName) => {
        if (master.chatId) return master.chatId;
        const instructions = await masterGuidance(list(master.skills), pickers.skills);
        const made = await chatService.create({ title: `Arena · ${projectName}`.slice(0, 120), model: master.model, device: master.device, skills: [], tools: [], instructions });
        update(id, (entry) => ({ master: { ...entry.master, chatId: made.chat.id, guided: true } }));
        return made.chat.id;
    };

    const attachToMaster = async (work) => {
        if (!project.master.model) { notifyError('Choose a model for the master model first.'); return; }
        setAttached((now) => ({ ...now, working: true }));
        try {
            const chatId = await ensureMasterChat(project.id, project.master, project.name);
            let result;
            try {
                result = await work(chatId, false);
            } catch (error) {
                // Too long to send whole and no computer of theirs to index it free: indexing here costs credit, so ask.
                const asked = error?.response?.data;
                if (asked?.code !== 'INDEX_NEEDS_AGREEMENT' || !(await confirm(asked.message, { confirmLabel: 'Index it', title: 'Index this document' }))) throw error;
                result = await work(chatId, true);
            }
            setAttached((now) => ({ ...now, files: result.chat?.pendingAttachments || [] }));
        } catch (error) {
            if (error?.response?.data?.code === 'INDEX_NEEDS_AGREEMENT') return;
            notifyError(describeError(error, 'The document could not be attached.'));
        } finally {
            setAttached((now) => ({ ...now, working: false }));
        }
    };
    const removeMasterFile = async (fileId) => {
        try {
            const result = await chatService.removeAttachment(masterChatId, fileId);
            setAttached((now) => ({ ...now, files: result.chat?.pendingAttachments || [] }));
        } catch (error) {
            notifyError(describeError(error, 'The document could not be removed.'));
        }
    };

    const talk = async (words) => {
        const id = project.id;
        const master = project.master;
        const sent = project.plan;
        const changes = planChanges(master.seen, sent, pickers);
        const locked = !planning;
        if (!master.model) {
            update(id, (entry) => ({ messages: [...entry.messages, { from: 'error', text: 'Choose a model for the master model first.' }] }));
            return;
        }
        const block = arenaBlock({ pickers, plan: sent, problems, steps, changes, locked });
        if (words) setAttached((now) => ({ ...now, files: [] }));
        const ask = words || 'I changed the plan on the canvas, as listed above. In a few lines, say whether each change is a good idea and why. Redraw the plan only if a change breaks it.';
        update(id, (entry) => ({
            messages: [...entry.messages, words ? { from: 'person', text: words } : { from: 'edit', text: changes.join('; ') }],
            master: { ...entry.master, seen: sent },
            ...(words && entry.messages.length === 0 && entry.name === 'New project' ? { name: words.split(' ').slice(0, 5).join(' ') } : {})
        }));
        setWriting(true);
        setLive({ text: '', note: '' });
        const controller = new AbortController();
        masterChat.current = { controller, chatId: master.chatId };
        try {
            const chatId = await ensureMasterChat(id, master, project.name);
            masterChat.current.chatId = chatId;
            if (master.chatId && !master.guided) {
                await chatService.update(chatId, { instructions: await masterGuidance(list(master.skills), pickers.skills), skills: [], tools: [] });
                update(id, (entry) => ({ master: { ...entry.master, guided: true } }));
            }
            let text = '';
            const result = await chatService.send(chatId, { content: `${block}

${ask}` }, {
                signal: controller.signal,
                onEvent: (event) => {
                    if (event.type === 'token') text += event.text;
                    if (event.type === 'replace') text = event.text;
                    if (event.type === 'tool') setLive((now) => ({ ...now, note: `Using ${event.tool}…` }));
                    if (event.type === 'error') throw Object.assign(new Error(event.message || 'The reply stopped.'), { response: { data: event } });
                    setLive((now) => ({ ...now, text }));
                }
            });
            if (result?.queued) text = 'Another reply is being written on this chat; send again when it is done.';
            if (!text.trim()) {
                const latest = (await chatService.get(chatId)).chat?.messages?.filter((message) => message.role === 'assistant').pop();
                text = latest?.content || '';
            }
            const drawn = locked ? null : drawnPlan(text, pickers);
            update(id, (entry) => ({
                messages: [...entry.messages, { from: 'master', text: saidText(text) || (drawn ? 'Here is the plan.' : '(No reply.)'), drew: Boolean(drawn) }],
                ...(drawn && entry.phase === 'planning' ? { plan: drawn } : {}),
                master: { ...entry.master, seen: drawn || sent }
            }));
            if (drawn) setTimeout(() => flow.current?.fit(), 200);
        } catch (error) {
            if (error.name !== 'AbortError') update(id, (entry) => ({ messages: [...entry.messages, { from: 'error', text: describeError(error) }] }));
        } finally {
            const on = masterChat.current?.chatId;
            masterChat.current = null;
            if (on) chatService.get(on).then((result) => setAttached((now) => ({ ...now, files: result.chat?.pendingAttachments || [] }))).catch(() => {});
            setWriting(false);
            setLive({ text: '', note: '' });
        }
    };
    const send = (words) => talk(words);
    const stopMaster = () => {
        const busy = masterChat.current;
        if (!busy) return;
        if (busy.chatId) chatService.stop(busy.chatId).catch(() => {});
        busy.controller.abort();
    };

    // A pause after the person changes the canvas sends the master a note, so it can say what it thinks of the change.
    useEffect(() => {
        const master = project?.master;
        if (!master?.chatId || !planning || writing || attached.working || attached.files.length > 0 || !project.plan || !master.seen) return undefined;
        if (planChanges(master.seen, project.plan, pickers).length === 0) return undefined;
        const timer = setTimeout(() => talk(null), 4000);
        return () => clearTimeout(timer);
    }, [project?.plan, project?.master?.seen, project?.master?.chatId, planning, writing, attached.working, attached.files.length]); // eslint-disable-line react-hooks/exhaustive-deps

    const stepPanel = (entry) => {
        const ran = run?.steps.find((step) => step.id === entry.id);
        return (
            <>
                {ran && (
                    <Card layout="flex-column" padding="sm" gap="xs" borderStrength="soft" width="100%">
                        <StepResult step={ran} title={showRun ? `Run ${run.number}` : `Last run (${run.number})`} />
                    </Card>
                )}
            </>
        );
    };

    const start = () => {
        if (projects.filter((entry) => runActive(entry.run)).length >= settings.atOnce) {
            warning(`${settings.atOnce} ${settings.atOnce === 1 ? 'project is' : 'projects are'} running already. Wait for one to finish, or stop one.`);
            return;
        }
        update(project.id, (entry) => ({ phase: 'running', run: newRun(entry, entry.runs.length + 1, pickers) }));
    };

    const stop = () => update(project.id, (entry) => (entry.run.status === 'stopping'
        ? { phase: 'ran', run: { ...entry.run, status: 'stopped', endedAt: new Date().toISOString(), steps: entry.run.steps.map((step) => (ACTIVE.has(step.state) || step.state === 'managing' ? { ...step, state: 'stopped', message: 'Stopped at once, mid-reply.' } : step)) }, runs: [...entry.runs, { ...entry.run, status: 'stopped' }] }
        : { run: { ...entry.run, status: 'stopping' } }));

    const remove = async () => {
        if (!(await confirm(`Delete "${project.name}" and its ${project.runs.length} ${project.runs.length === 1 ? 'run' : 'runs'}?`, { confirmLabel: 'Delete', color: 'error', title: 'Delete project' }))) return;
        setProjects((current) => {
            const rest = current.filter((other) => other.id !== project.id);
            return rest.length ? rest : [newProject()];
        });
        setOpenId(null);
    };

    const copyAnswer = async (text) => {
        try {
            await navigator.clipboard.writeText(text);
            success('Final answer copied.');
        } catch {
            warning('The answer could not be copied here.');
        }
    };

    if (!project) return null;

    const firstProblems = steps.filter((step) => problems[step.id]).map((step) => `${step.name}: ${problems[step.id][0]}`).join(' ');
    const status = running ? RUN_LOOK[run.status] : project.phase === 'finished' ? { label: 'Finished', color: 'success' } : planning ? { label: problemCount ? `Planning · ${problemCount} to fix` : 'Planning', color: problemCount ? 'error' : 'default' } : RUN_LOOK[run?.status];
    const genie = (width, content) => ({ trigger: 'click', width, padding: 'sm', content });

    return (
        <Page padding="none" layout="block">
            {project.plan && (
                <Flow
                    ref={flow}
                    content={project.plan}
                    stepLooks={looks}
                    onContentChange={onCanvas}
                    readOnly={!planning}
                    toolbar={planning ? true : 'view'}
                    height="100dvh"
                    minHeight="100dvh"
                    fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
                    defaultNodeData={{ label: 'New step', color: 'primary', fontSize: STEP_TEXT }}
                    empty={planning ? <Typography size="lg" weight="medium" color="muted" align="center" animation="shiny" animationDuration={3500}>Press N to create a step</Typography> : null}
                    stepFields={stepFields}
                    stepPanel={stepPanel}
                >
                    <FlowPanel position="top-center">
                        <Card layout="flex" align="center" gap="xs" padding="xs" shadow radius="md" maxWidth="calc(100vw - 96px)">
                            <Button size="xs" flat genieTrigger="click" genie={genie('300px', <ProjectMenu project={project} projects={projects} onOpen={setOpenId} onRename={(name) => update(project.id, { name })} onDelete={remove} />)} title="Rename, switch or delete projects">
                                <Icon name="FiGitMerge" size="xs" />{project.name}<Icon name="FiChevronDown" size="xs" />
                            </Button>
                            <Badge size="xxs" color={status?.color || 'default'}>{showRun ? `Run ${run.number}: ` : ''}{status?.label}</Badge>
                            {planning && (
                                <Button size="xs" color="primary" disabled={workerCount === 0 || problemCount > 0} title={workerCount === 0 ? 'Add a worker step first, or ask the manager to plan' : problemCount > 0 ? `Fix the steps marked in red first. ${firstProblems}` : 'Run the plan'} onClick={start}>
                                    <Icon name="FiPlay" size="xs" />Start
                                </Button>
                            )}
                            {running && (
                                <Button size="xs" color={run.status === 'stopping' ? 'error' : 'warning'} onClick={stop} disabled={run.status === 'answering'}>
                                    <Icon name="FiSquare" size="xs" />{run.status === 'stopping' ? 'Stop now' : 'Stop'}
                                </Button>
                            )}
                            {!planning && !running && <Button size="xs" onClick={() => update(project.id, { phase: 'planning' })}><Icon name="FiEdit3" size="xs" />Redesign</Button>}
                            {!planning && !running && project.phase !== 'finished' && run?.final && (
                                <Button size="xs" color="primary" onClick={() => { update(project.id, { phase: 'finished' }); success(`${project.name} is finished. Its final answer stays with the project.`); }}>
                                    <Icon name="FiCheckCircle" size="xs" />Finish
                                </Button>
                            )}
                            {run?.final && !planning && (
                                <Button size="xs" flat genieTrigger="click" genie={genie('380px', (
                                    <Container layout="flex-column" gap="sm" padding="none" width="100%">
                                        <Typography size="xs" weight="semibold">Final answer, run {run.number}</Typography>
                                        <Typography as="p" size="xxs" margin="none">{run.final}</Typography>
                                        <ButtonGroup size="xs" spaced selectable={false} justify="start">
                                            <Button size="xs" flat onClick={() => copyAnswer(run.final)}><Icon name="FiCopy" size="xs" />Copy</Button>
                                            <Button size="xs" flat onClick={() => info('In the real Arena this saves the project to My files as a .flow file, with the answer beside it.')}><Icon name="FiSave" size="xs" />Save to my files</Button>
                                        </ButtonGroup>
                                    </Container>
                                ))}>
                                    <Icon name="FiFileText" size="xs" />Answer
                                </Button>
                            )}
                            <Button size="xs" flat genieTrigger="click" genie={genie('420px', <RunsView runs={project.runs} />)} title="Every run of this project">
                                <Icon name="FiClock" size="xs" />Runs{project.runs.length ? ` (${project.runs.length})` : ''}
                            </Button>
                            <Button size="xs" flat genieTrigger="click" genie={genie('320px', <SettingsForm settings={settings} onChange={(change) => setSettings((now) => ({ ...now, ...change }))} />)} title="Run settings">
                                <Icon name="FiSliders" size="xs" />
                            </Button>
                            <Button size="xs" flat onClick={() => { const fresh = newProject(); setProjects((current) => [fresh, ...current]); setOpenId(fresh.id); }} title="New project"><Icon name="FiPlus" size="xs" /></Button>
                        </Card>
                    </FlowPanel>
                </Flow>
            )}
            {project.master && (
                <Pop fab position="bottom-right" icon="FiMessageCircle" title="Master model: design the workflow with a model" aria-label="Master model" open={masterOpen} onOpen={() => setMasterOpen(true)} onClose={() => setMasterOpen(false)} width="440px" tall>
                    <MasterPanel
                        project={project}
                        pickers={pickers}
                        master={project.master}
                        onMaster={(change) => {
                            update(project.id, (entry) => ({ master: { ...entry.master, ...change } }));
                            const chatId = project.master.chatId;
                            if (chatId && 'model' in change && change.model) chatService.update(chatId, { model: change.model, device: change.device || project.master.device }).catch(() => {});
                            if (chatId && 'skills' in change) masterGuidance(list(change.skills), pickers.skills).then((instructions) => chatService.update(chatId, { instructions, skills: [], tools: [] })).catch(() => {});
                        }}
                        writing={writing}
                        live={live}
                        locked={!planning}
                        attached={attached}
                        onAttach={attachToMaster}
                        onRemoveFile={removeMasterFile}
                        onSend={send}
                        onStop={stopMaster}
                        onFull={() => warning(`The master model holds at most ${MAX_SKILLS} skills. Take one off to add another.`)}
                    />
                </Pop>
            )}
            <Pop fab position="bottom-left" icon="FiActivity" title="Memory: what is loaded and what it is doing" aria-label="Memory" open={memoryOpen} onOpen={() => setMemoryOpen(true)} onClose={() => setMemoryOpen(false)} width="600px" tall>
                <Typography as="h2" size="sm" weight="semibold">Memory</Typography>
                <MemoryManager />
            </Pop>
        </Page>
    );
};

export default ArenaPage;
