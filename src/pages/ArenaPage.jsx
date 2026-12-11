import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Page, Container, Card, Typography, Button, ButtonGroup, Badge, Divider, Icon, Input, Flow, Switch } from '@components/Components';
import { FlowPanel, parseFlow, writeFlow } from '@components/Flow';
import { useSearchParams } from 'react-router-dom';
import { useNotification } from '@contexts/NotificationContext';
import { useAuth } from '@contexts/AuthContext';
import { arenaService, chatService, deviceService, fileService, modelService, pickerMemory, skillService, describeError } from '../client/ai.client';
import { AttachPop, CHAT_FILES, FileBrowser, ItemActions, ItemMenu, Markdown, MessageBox, ModelPicker, Pop, Row, SkillTable, Steps, Thinking, usesTools } from './ChatPage';
import { MemoryManager, ModelBadges } from './ModelsPage';

// Arena page: projects and runs live on the server, which runs the steps; the page edits the plan and shows the run as it changes.
const LEGACY = 'mollama-arena-prototype-3';
const SAVED_FIELDS = ['name', 'plan', 'messages', 'master', 'notes', 'phase', 'template'];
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
    { value: 'checkpoint', label: 'Checkpoint', acts: 'checkpoint', skills: [] },
    { value: 'program', label: 'Program', acts: 'program', skills: [] },
    { value: 'reviewer', label: 'Reviewer', acts: 'reviewer', skills: [] },
    { value: 'fact-checker', label: 'Fact-checker', acts: 'reviewer', skills: ['Research', 'Web Search'] },
    { value: 'critic', label: 'Critic', acts: 'reviewer', skills: ['Grill Me'] },
    { value: 'code-reviewer', label: 'Code reviewer', acts: 'reviewer', skills: ['Code Review'] },
    { value: 'tester', label: 'Tester', acts: 'reviewer', skills: ['Webapp Testing', 'TDD'] }
];
const CONNECTOR_FIELDS = [
    { key: 'sendback', label: 'Send back at most', type: 'select', empty: '2 (usual)', options: ['0', '1', '2', '3', '4', '5'].map((value) => ({ value, label: value === '0' ? 'Never' : value === '1' ? 'Once' : `${value} times` })) },
    { key: 'review', label: 'Review link', type: 'switch' },
    { key: 'passes', label: 'What passes', type: 'select', empty: 'The full result', options: [{ value: 'summary', label: 'A summary' }] },
    { key: 'stronger', label: 'Sent back: try a stronger model', type: 'switch' }
];
const PERMISSIONS = [['read', 'Read my files'], ['save', 'Save to my files'], ['act', 'Act in connected tools']];
const LANGUAGES = [{ value: 'python', label: 'Python' }, { value: 'node', label: 'JavaScript (Node)' }, { value: 'bash', label: 'Bash' }];
const MAX_CODE = 3800;
const OFFLINE_USUAL = 'Fail the step (usual)';
const WAIT_NONE = 'Fail the step';
const WAIT_USUAL = '10 (usual)';
const WAITS = ['5', '10', '30', '60', '120'].map((value) => ({ value, label: `${value} minutes` }));
const makes = (acts) => acts === 'worker' || acts === 'program';
const GROUP_FIELDS = (devices) => [
    { key: 'most', label: 'Models at once', type: 'select', empty: 'No limit', options: Array.from({ length: 20 }, (_, index) => ({ value: String(index + 1), label: String(index + 1) })) },
    { key: 'computer', label: 'Every step runs on', type: 'select', empty: "Each step's own", options: devices.map((device) => ({ value: device.id, label: device.name })) },
    { key: 'minutes', label: 'Time limit (minutes)', type: 'select', empty: 'No limit', options: [5, 10, 15, 30, 60, 120, 240].map((value) => ({ value: String(value), label: String(value) })) },
    { key: 'memory', label: 'Memory cap', type: 'select', empty: 'No cap', options: [2, 4, 6, 8, 12, 16, 24, 32, 48].map((value) => ({ value: String(value), label: `${value} GB` })) },
    { key: 'cloud', label: 'Cloud', type: 'select', empty: 'As each step says', options: [{ value: 'yes', label: 'Allowed, paid from credit' }, { value: 'no', label: 'Never' }] },
    { key: 'tokens', label: 'Token budget', type: 'select', empty: 'No limit', options: [10000, 50000, 100000, 500000, 1000000].map((value) => ({ value: String(value), label: value.toLocaleString() })) },
    { key: 'credit', label: 'Credit budget', type: 'select', empty: 'No limit', options: ['0.50', '1', '2', '5', '10', '20'].map((value) => ({ value, label: `$${value}` })) }
];
const REVIEW_USUAL = 'The usual reviewer';
const JURY_NONE = 'No jury';
const roleOf = (value) => ROLES.find((role) => role.value === value) || null;
// The master model designs the workflow with the person, by Mollama's own Arena Master skill (choosing a model, skills and
// tools for each step from the person's own) and Dex's Initiative Kickoff (the outcome, what success looks like, first steps).
const MASTER_SKILLS = ['Arena Master', 'Initiative Kickoff'];
const actsOf = (value) => roleOf(value)?.acts || 'worker';
const ROLE_OPTIONS = ROLES.map(({ value, label, acts }) => ({ value, short: label, label: `${label} · ${acts === 'manager' ? 'plans and reviews' : acts === 'checkpoint' ? 'waits for your answer' : acts === 'program' ? 'runs a program in a sandbox' : acts === 'reviewer' ? 'checks the steps before it' : 'does a step'}` }));

// =============================================================================
// THE PLAN AS FLOW TEXT
// =============================================================================
const SHOWN_ONLY = ['state', 'fix'];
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
            permissions: list(details.permissions).length ? list(details.permissions) : details.changes === 'true' ? ['act'] : [],
            each: details.each === 'lines' ? 'lines' : '',
            timeout: details.timeout || '',
            otherwise: details.otherwise === 'stop' ? 'stop' : 'go',
            language: details.language || 'python',
            code: details.code || '',
            offline: details.offline || '',
            wait: details.wait || '',
            review: details.review || '',
            stronger: details.stronger || '',
            jury: details.jury || '',
            selfcheck: details.selfcheck || '',
            after: edges.filter((edge) => edge.target === entry.id).map((edge) => edge.source),
            group: entry.parentId || ''
        };
    });
};
const unshown = (text) => {
    const { nodes, edges, error } = parseFlow(text);
    if (error) return text;
    return writeFlow(nodes.map((entry) => {
        const details = { ...(entry.data?.details || {}) };
        SHOWN_ONLY.forEach((key) => delete details[key]);
        // The error colour is only ever shown over a step that stops Start; an earlier version saved it into the plan.
        const { color, ...data } = entry.data || {};
        return { ...entry, data: { ...data, ...(color && color !== 'error' ? { color } : {}), details } };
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
    // A rented machine costs money by the hour, so it is chosen first only when nothing of the person's own is there.
    const owned = [...devices.filter((device) => !device.rental), ...devices.filter((device) => device.rental)];
    const freeDevice = (owned.find((device) => device.id === current && device.kind !== 'cloud' && !device.rental && deviceService.ready(device)) || owned.find((device) => device.kind !== 'cloud' && deviceService.ready(device)) || owned.find((device) => device.kind !== 'cloud'))?.id || null;
    const preferred = (owned.find((device) => device.id === current && !device.rental && deviceService.ready(device)) || owned.find((device) => deviceService.ready(device)) || owned.find((device) => device.online) || owned[0])?.id || null;
    const skillsNamed = useCallback((names) => names.map((name) => skills.find((skill) => skill.name === name)?.id).filter(Boolean), [skills]);
    const skillsFor = useCallback((role) => skillsNamed(roleOf(role)?.skills || []), [skillsNamed]);
    const available = useMemo(() => devices.filter((device) => device.online && !device.paused)
        .flatMap((device) => (models[device.id]?.list || []).map((model) => ({ device: device.id, deviceName: device.name, online: device.kind === 'cloud', rented: Boolean(device.rental), model }))), [devices, models]);
    // A stand-in for what the master model's skill would decide, from the person's own free models only (their computers and
    // pools, never a paid online model): tools for steps that look things up, a coding model for code, and a reviewer on a
    // different model from the steps it checks. With no free model there is no choice; the person picks.
    const placeFor = useCallback((role, avoid = []) => {
        const acts = actsOf(role);
        const free = available.filter((entry) => !entry.online && !entry.rented).length ? available.filter((entry) => !entry.online && !entry.rented) : available.filter((entry) => !entry.online);
        const others = free.filter((entry) => !avoid.includes(entry.model.name));
        const rank = (entry) => ({ gpu: 0, mixed: 1, cpu: 2, too_large: 4 })[entry.model.fit?.verdict] ?? 3;
        const all = [...(others.length ? others : free)].sort((a, b) => rank(a) - rank(b));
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

// The text files a step can carry from this computer.
const TEXT_FILES = /\.(txt|md|markdown|csv|tsv|json|jsonl|log|xml|ya?ml|html?|js|jsx|ts|tsx|py|java|c|cpp|h|cs|go|rs|rb|php|sql|sh|css|ini|toml)$/i;

// A step's files are FilesystemOne paths. A file from this computer is saved under the person's Arena folder first, so
// the step can read it later.
const folderPart = (text) => String(text || '').replace(/[\/,"\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim() || 'New project';
const StepFiles = ({ values, set, project, username, inGroup = false }) => {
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
    const parts = (
        <>
            {files.map((path) => (
                <Button key={path} size="xs" title={`${path}. Click to remove.`} onClick={() => set({ files: files.filter((one) => one !== path).join(',') })}>
                    <Icon name="FiFileText" size="xs" />{path.split('/').pop()}<Icon name="FiX" size="xs" />
                </Button>
            ))}
            <AttachPop framed={inGroup} onPath={add} onUpload={upload} accept=".txt,.md,.markdown,.csv,.tsv,.json,.jsonl,.log,.xml,.yaml,.yml,.html,.htm,.js,.jsx,.ts,.tsx,.py,.java,.c,.cpp,.h,.cs,.go,.rs,.rb,.php,.sql,.sh,.css,.ini,.toml" disabled={working} />
            {working && <Typography size="xxs" color="muted">Saving to your files…</Typography>}
        </>
    );
    return inGroup ? parts : <Container layout="flex" wrap align="center" gap="xs" padding="none" width="100%">{parts}</Container>;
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
            framed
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
const NONSENSE = 'Most of this plan cannot run. If the master model drew it, a larger master model usually plans better: choose one with more parameters and ask it to plan again.';
const checkPlan = (steps, pickers) => {
    const problems = {};
    const add = (id, text) => { (problems[id] = problems[id] || []).push(text); };
    const ids = new Set(steps.map((step) => step.id));
    for (const step of steps) {
        const device = pickers.deviceOf(step.device);
        const model = pickers.modelOf(step.device, step.model);
        const loaded = pickers.models[step.device]?.loaded;
        if (!step.instructions || step.instructions === 'New step') add(step.id, 'Write what this step should do.');
        if (step.role === 'group') add(step.id, 'This box is marked as a group, but a group is a frame around steps: draw a group, put its steps inside it, and give this box a step\'s role or remove it.');
        else if (!roleOf(step.role)) add(step.id, 'Choose a role.');
        if (step.acts === 'checkpoint') { /* a checkpoint waits for the person and needs no model */ }
        else if (step.acts === 'program') { if (!step.code.trim() && step.after.length === 0) add(step.id, 'Write its program, or connect a step that writes one into it.'); }
        else if (!step.model) add(step.id, 'Choose a model.');
        else if (!device) add(step.id, 'Its computer is no longer on your account.');
        else if (!device.online || device.paused) add(step.id, `${device.name} is ${device.paused ? 'paused' : 'offline'}.`);
        else if (loaded && !model) add(step.id, `${step.model} is not on ${device.name}.`);
        if (step.acts !== 'checkpoint' && step.acts !== 'program' && model && !usesTools(model) && step.tools.length > 0) add(step.id, `${model.displayName || model.name} cannot use tools.`);
        if (step.skills.length > MAX_SKILLS) add(step.id, `At most ${MAX_SKILLS} skills a step.`);
        if (step.acts === 'reviewer' && !step.after.some((id) => makes(steps.find((other) => other.id === id)?.acts))) add(step.id, 'A reviewer needs a worker step connected into it.');
        // A model never judges its own work unless the plan says self-check.
        const reviewed = steps.filter((other) => makes(other.acts) && other !== step && (step.acts === 'manager' ? other.group && other.group === step.group : step.after.includes(other.id)));
        if (['reviewer', 'manager'].includes(step.acts) && step.model && step.selfcheck !== 'true' && reviewed.some((other) => other.model === step.model)) add(step.id, 'It would review work its own model made. Choose another model for it, or switch on self-check if that is what you want.');
        if (step.after.includes(step.id)) add(step.id, 'This step waits on itself.');
    }
    if (!steps.some((step) => makes(step.acts))) problems.plan = ['Add a step that does the work.'];
    // In a plan with connectors, a step with none and no group is almost always one the drawing left behind.
    const linked = new Set(steps.flatMap((step) => (step.after.length ? [step.id, ...step.after] : [])));
    if (linked.size > 0) for (const step of steps) if (!linked.has(step.id) && !step.group) add(step.id, 'Nothing leads into or out of this step: connect it, or put it in the group whose work it is.');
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
    // A plan most of whose steps cannot run is usually a small master's drawing.
    const broken = steps.filter((step) => problems[step.id]).length;
    if (steps.length >= 2 && broken >= Math.max(2, Math.ceil(steps.length / 2))) problems.plan = [...(problems.plan || []), NONSENSE];
    return problems;
};

// =============================================================================
// THE RUN
// =============================================================================
const ACTIVE = new Set(['working', 'review', 'reviewing', 'watching', 'asking']);
const STEP_LOOK = {
    waiting: { label: 'Waiting', color: 'default', canvas: 'neutral' },
    working: { label: 'Working', color: 'tertiary', canvas: 'tertiary' },
    review: { label: 'Waiting for review', color: 'warning', canvas: 'warning' },
    reviewing: { label: 'Reviewing', color: 'warning', canvas: 'warning' },
    done: { label: 'Done', color: 'success', canvas: 'success' },
    partly: { label: 'Not fully accepted', color: 'warning', canvas: 'warning' },
    failed: { label: 'Failed', color: 'error', canvas: 'error' },
    skipped: { label: 'Skipped', color: 'default', canvas: 'neutral' },
    stopped: { label: 'Stopped', color: 'default', canvas: 'neutral' },
    watching: { label: 'Watching its steps', color: 'warning', canvas: 'warning' },
    asking: { label: 'Waiting for your answer', color: 'primary', canvas: 'primary' }
};
const lookOf = (step) => (step.state === 'waiting' && step.held
    ? { label: `Waiting for ${step.held.name} to come back`, color: 'warning', canvas: 'warning' }
    : STEP_LOOK[step.state === 'done' && step.accepted === false ? 'partly' : step.state] || STEP_LOOK.waiting);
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
const runLook = (run) => RUN_LOOK[run?.status] || { label: run?.status || '', color: 'default' };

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
An Edge means the target waits for the source and is given its result. Keep the ids of steps already there. Leave x and y off and set arrange on Flow (lr for a pipeline, tb for a long chain, grid for many independent steps): the page lays the boxes out; give x and y only to place a box by hand, a row on one y, a column on one x, gaps in multiples of 12. The master (you) reviews every step's result while the plan runs and writes the final answer, so a plan needs no manager step. A reviewer step connected right after a step reviews it instead; a group may have its own manager step (role="manager" inside the group), a mini master that reviews the group's steps before anything leaves it. Give each step the best model for it from the list: one that can use tools for lookups, files or programs; a coding model for code; the most context for long material; images for pictures; a thinking or large model for judgement; a small local model for plain drafting; a different model from the step it checks for a reviewer; the most reliable for a group's manager. Use only the person's own free models (their computers and pools): never put a paid online model in a plan, even when it would be better; the person may move a step to one themselves, and then say what it will cost. Spread steps that run at the same time across computers, and avoid models that are too large or offline. At most eight skills a step. A step may carry files: files="PATH,PATH" lists FilesystemOne paths the step's model reads; keep the files the person attached to a step, and give a step the files it needs.

Reply like a chat: a few short lines saying what you drew and why each step has its model. When the person changed the plan, say plainly whether each change is a good idea and why, and redraw only when they ask or a change breaks the plan. Ask at most two questions when the outcome is unclear.

More step settings, written in the Node's details: role="checkpoint" is a step with no model that waits for the person to approve or turn down what the steps before it handed over (timeout="MINUTES", default 60, and otherwise="go" or "stop" for what happens with no answer); use one before anything that cannot be undone. each="lines" runs a worker once for each line of what it is handed. permissions="read,save,act" lists what a step may do: read the person's files, save to their files, act in connected tools; give only what the step needs (the old changes="true" means act). A Group may carry most="N" (models at once, 1 to 20), computer="DEVICE ID" (every step in it runs there) and minutes="N" (a time limit), and a step names its group with group="GROUP ID". While a run is going, the master may improve steps not started yet; the person can undo each change.`;

// The master model only designs. Its skills are given to it to read, never switched on, so no skill's functions are offered,
// and its chat has no connected tools: any action belongs to a step on the canvas.
const MASTER_RULES = `You are the Arena's master model. You only design the workflow on the canvas with the person; you never do the work yourself.
- Do not search the web, read pages, calculate, run programs, read or save files, or call any other function to do a task, even when one is offered. The only functions you may use are find_skill, to choose skills for steps, and ask_user, to ask the person something.
- The guidance below (skills) is for reading: follow it in how you plan and how you judge the plan. Do not carry out what a skill describes; give that work to a step on the canvas, with the skill on that step.
- When the person asks for something to be done (research, writing, code, a file), answer by adding or changing steps that will do it, with the right model, skills and tools, and say which step does it.
- Never write what a step will make: no draft, policy, list, code or answer in your reply, not even a sample. Say in one line what each step hands over; the steps write it when the plan runs.`;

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
const arenaBlock = ({ pickers, plan, problems, steps, changes, locked, scores = {} }) => {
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
    if (scores.table) lines.push('', scores.table);
    lines.push('', `ROLES: ${ROLES.map((role) => `${role.value} (${role.acts})`).join(', ')}. A checkpoint needs no model. A program step (role="program") needs no model either: it runs code in a sandbox with no network (language="python", "node" or "bash", code="THE PROGRAM" up to ${MAX_CODE} characters, minutes="N"; with no code it runs the code the step before it wrote), reads what it was handed from files in input/, and what it prints is its result. Step settings: each="lines", permissions="read,save,act", timeout and otherwise (checkpoint), offline="move" (another computer with the same model), "model" (another of the person's models), "cloud" (the closest Cloud model, paid from credit; only when the person asks) or "wait", with wait="MINUTES", for a step whose computer may go offline. Review settings: review="self" (a worker checks its own result against its task) or "none"; stronger="true" (work sent back moves to a larger model); jury="2" or "3" on a reviewer or manager (more models of other families, by majority); a reviewer never judges its own model's work unless selfcheck="true". Group settings: most, computer, minutes, memory (GB the group's models may hold at once), cloud ("yes" lets its steps use Cloud, paid from credit; "no" never), tokens and credit (dollars) as budgets.`);
    lines.push(`ROLE SKILLS (ids): ${ROLES.filter((role) => role.skills.length).map((role) => `${role.value}: ${pickers.skillsFor(role.value).join(', ') || 'none here'}`).join('; ')}. Use find_skill for others; a skill may be written by id or name.`);
    lines.push(`CONNECTED TOOLS: ${pickers.tools.length ? pickers.tools.map((tool) => `${tool.id} (${tool.name}${tool.ready ? '' : ', not ready'})`).join(', ') : 'none'}. Web search, reading a page, the calculator and the date are always on for a model that can use tools.`);
    lines.push('A step may carry files: files="PATH,PATH" in its details lists FilesystemOne paths (the person sets them in the settings of the step). Documents attached to a message are for you to read; a step only has the files its files attribute lists.');
    lines.push('', 'THE PLAN NOW:', plan && steps.length ? plan.trim() : '(empty)');
    const check = steps.filter((step) => problems[step.id]).map((step) => `- ${step.name}: ${problems[step.id].join(' ')}`);
    lines.push('', 'PLAN CHECK:', check.length ? check.join('\n') : 'ready to start');
    const warned = steps.filter((step) => scores.warnings?.[step.id]).map((step) => `- ${step.name}: ${scores.warnings[step.id].join(' ')}`);
    if (warned.length) lines.push('', 'PLAN WARNINGS (these do not stop a run):', ...warned);
    if (changes.length) lines.push('', 'WHAT THE PERSON CHANGED ON THE CANVAS SINCE YOUR LAST REPLY:', ...changes.map((change) => `- ${change}`));
    lines.push('</arena>');
    return lines.join('\n');
};

// What changed between two versions of the plan, said in words.
const planChanges = (before, after, pickers) => {
    if (!before || before === after) return [];
    const was = new Map(readSteps(before).map((step) => [step.id, step]));
    const now = new Map(readSteps(after).map((step) => [step.id, step]));
    const edgeList = (text) => parseFlow(text).edges.map((edge) => [`${edge.source}>${edge.target}`, edge.data?.details || {}]);
    const edges = (text) => new Set(edgeList(text).map(([key]) => key));
    // A connector's settings are said too: whether it is a review link, how often work may go back, what passes on.
    const linkSays = (details) => [
        details.review === 'true' && 'as a review link',
        details.sendback !== undefined && details.sendback !== '' && (details.sendback === '0' ? 'never sending work back' : `sending work back at most ${details.sendback === '1' ? 'once' : `${details.sendback} times`}`),
        details.passes === 'summary' && 'passing on a summary'
    ].filter(Boolean).join(', ');
    const linkWas = new Map(edgeList(before)), linkNow = new Map(edgeList(after));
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
        if (old.permissions.join() !== step.permissions.join()) out.push(`set what "${step.name}" may do to ${step.permissions.join(', ') || 'nothing beyond reading its own handed results'}`);
        if (old.each !== step.each) out.push(`${step.each ? 'made' : 'stopped making'} "${step.name}" run once for each line`);
        if (old.timeout !== step.timeout || old.otherwise !== step.otherwise) out.push(`changed the waiting time or the fallback of the checkpoint "${step.name}"`);
        if (old.code !== step.code || old.language !== step.language) out.push(`changed the program of "${step.name}"`);
        if (old.review !== step.review || old.stronger !== step.stronger || old.jury !== step.jury || old.selfcheck !== step.selfcheck) out.push(`changed how "${step.name}" is reviewed (${[step.review === 'self' ? 'checks itself' : step.review === 'none' ? 'no review' : '', step.stronger === 'true' && 'a stronger model when sent back', step.jury && `a jury of ${step.jury}`, step.selfcheck === 'true' && 'self-check allowed'].filter(Boolean).join(', ') || 'the usual review'})`);
        if (old.offline !== step.offline || old.wait !== step.wait) out.push(`set what "${step.name}" does when its computer goes offline to ${{ move: 'move to another computer', model: 'move to another of their models', cloud: 'move to Cloud', wait: 'wait for it' }[step.offline] || 'fail'}`);
    }
    for (const [id, step] of was) if (!now.has(id)) out.push(`deleted the step "${step.name}"`);
    const [a, b] = [edges(before), edges(after)];
    for (const edge of b) {
        const says = linkSays(linkNow.get(edge));
        if (!a.has(edge)) out.push(`connected "${nameOf(edge.split('>')[0])}" to "${nameOf(edge.split('>')[1])}"${says ? `, ${says}` : ''}`);
        else if (says !== linkSays(linkWas.get(edge))) out.push(`set the connector from "${nameOf(edge.split('>')[0])}" to "${nameOf(edge.split('>')[1])}" to ${says || 'the usual settings'}`);
    }
    for (const edge of a) if (!b.has(edge)) out.push(`removed the connector from "${nameOf(edge.split('>')[0])}" to "${nameOf(edge.split('>')[1])}"`);
    return out;
};

// The last plan a reply drew, made ready for the canvas: steps get the Arena's text size, and skills named by name get their ids.
const FLOW_BLOCK = /<Flow[\s>][\s\S]*?<\/Flow>/gi;
const drawnPlan = (text, pickers, kept = new Map()) => {
    const blocks = String(text || '').match(FLOW_BLOCK);
    if (!blocks) return null;
    const { nodes: read, edges, error } = parseFlow(blocks[blocks.length - 1]);
    if (error || read.length === 0) return null;
    // A box the master left unplaced that the person already has on the canvas stays where they put it.
    const given = placesIn(blocks[blocks.length - 1]).placed;
    const nodes = read.map((node) => (!given.has(node.id) && kept.has(node.id) && !node.parentId ? { ...node, position: kept.get(node.id) } : node));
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
// A plan whose boxes carry no place is laid out by the canvas's own Arrange, the way its flow text asks (arrange="lr",
// "tb", "grid" or "circle"; left to right when it says nothing). Boxes placed by hand keep their place.
const BOX_TAG = /<\s*(?:Node|Group)\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;
const placesIn = (text) => {
    const boxes = [...String(text || '').matchAll(BOX_TAG)].map((match) => ({ id: match[0].match(/\sid="([^"]*)"/)?.[1], x: match[0].match(/\sx="(-?[\d.]+)"/)?.[1], y: match[0].match(/\sy="(-?[\d.]+)"/)?.[1] })).filter((box) => box.id);
    return {
        kind: String(text || '').match(/<\s*Flow\b[^>]*\sarrange="(lr|tb|grid|circle)"/i)?.[1] || 'lr',
        unplaced: boxes.filter((box) => box.x === undefined || box.y === undefined).length,
        placed: new Map(boxes.filter((box) => box.x !== undefined && box.y !== undefined).map((box) => [box.id, { x: Number(box.x), y: Number(box.y) }]))
    };
};
// What the master says, without the plan: the drawing goes to the canvas only, however it was written (bare, in any
// code fence, or still being written or cut off with no </Flow>), and a fence left empty goes with it.
const saidText = (text) => String(text || '')
    .replace(/(```[a-z]*\s*)?<Flow[\s>][\s\S]*?<\/Flow>(\s*```)?/gi, '')
    .replace(/(```[a-z]*\s*)?<Flow[\s>][\s\S]*$/i, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const when = (iso) => (iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// =============================================================================
// SMALL PARTS
// =============================================================================
const Line = ({ entry }) => {
    const look = { draft: ['FiFileText', 'text', 'Draft'], review: ['FiSearch', 'text', 'Review'], replan: ['FiRefreshCw', 'primary', 'Master improved a step'], note: ['FiMessageSquare', 'warning', 'Note'], retry: ['FiRotateCw', 'warning', 'Retried'], accept: ['FiCheck', 'success', 'Accepted'], kept: ['FiAlertTriangle', 'warning', 'Kept'], error: ['FiAlertCircle', 'error', 'Error'] }[entry.kind] || ['FiFileText', 'text', entry.kind];
    return (
        <Container layout="flex-column" gap="none" padding="none" width="100%">
            <Container layout="flex" gap="xs" align="center" padding="none">
                <Icon name={look[0]} size="xs" color={look[1]} />
                <Typography size="xxs" weight="semibold" color={look[1] === 'text' ? 'default' : look[1]}>{look[2]}</Typography>
                <Typography size="xxs" color="muted">{entry.who}</Typography>
            </Container>
            <Typography as="div" size="xxs"><Markdown text={entry.text} /></Typography>
        </Container>
    );
};

const StepResult = ({ step, title }) => (
    <Container layout="flex-column" gap="xs" padding="none" width="100%">
        <Container layout="flex" gap="xs" align="center" padding="none">
            {title && <Typography size="xxs" weight="semibold">{title}</Typography>}
            <Badge size="xxs" color={lookOf(step).color}>{lookOf(step).label}</Badge>
            {sentBackOf(step) > 0 && <Typography size="xxs" color="muted">Sent back {sentBackOf(step)} {sentBackOf(step) === 1 ? 'time' : 'times'}</Typography>}
            {step.retried && <Typography size="xxs" color="muted">Retried once{step.retried.to !== step.retried.from ? ` on ${step.retried.to}` : ''}</Typography>}
        </Container>
        {step.message && <Typography as="p" size="xxs" color={step.state === 'failed' ? 'error' : 'muted'} margin="none">{step.message}</Typography>}
        {(step.log || []).length === 0 && !step.message && <Typography size="xxs" color="muted">Nothing written yet.</Typography>}
        {(step.log || []).map((entry, index) => <Line key={index} entry={entry} />)}
    </Container>
);

const genieOf = (width, content) => ({ trigger: 'click', width, padding: 'sm', content });
const resultOf = (step) => step?.result ?? [...(step?.log || [])].reverse().find((entry) => entry.kind === 'accept' || entry.kind === 'draft')?.text ?? '';
const sizeOf = (chars) => (chars >= 1000 ? `${(chars / 1000).toFixed(1)}k characters` : `${chars || 0} characters`);
const fromText = (run, runs) => {
    const earlier = runs.find((entry) => entry.id === run.from?.run);
    const step = (earlier?.steps || run.steps).find((entry) => entry.id === run.from?.at);
    return `Again from step ${step?.name || run.from?.at} of run ${run.from?.number ?? earlier?.number ?? ''}`.trim();
};

const gbOf = (megabytes) => `${(megabytes / 1024).toFixed(megabytes >= 10240 ? 0 : 1)} GB`;
// What Start shows first: the estimate (time, memory, credit, warnings), and optional limits for the run.
let firstProject = null;
const sentBackOf = (step) => (step.log || []).filter((entry) => entry.kind === 'review').length;
const StartPanel = ({ projectId, task, prepare, onStart }) => {
    const [input, setInput] = useState(task || '');
    const [estimate, setEstimate] = useState(null);
    const [failed, setFailed] = useState(false);
    const [minutes, setMinutes] = useState('');
    const [tokens, setTokens] = useState('');
    const [credit, setCredit] = useState('');
    const [fast, setFast] = useState(false);
    useEffect(() => {
        let current = true;
        (async () => {
            try {
                await prepare();
                const result = await arenaService.estimate(projectId);
                if (current) setEstimate(result.estimate);
            } catch {
                if (current) setFailed(true);
            }
        })();
        return () => { current = false; };
    }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps
    const guessed = estimate && (!estimate.fromEarlierRuns || (estimate.computers || []).some((entry) => entry.guessed));
    const about = estimate ? Math.max(1, Math.round(estimate.minutes)) : 0;
    return (
        <Container layout="flex-column" gap="sm" padding="none" width="100%">
            <Typography size="xs" weight="semibold">{estimate ? `About ${about} ${about === 1 ? 'minute' : 'minutes'}` : failed ? 'No estimate' : 'Working out how long it will take…'}</Typography>
            {failed && <Typography size="xxs" color="muted">The estimate could not be made. You can still start the run.</Typography>}
            {(estimate?.computers || []).map((entry) => (
                <Container key={entry.device} layout="flex-column" gap="none" padding="none" width="100%">
                    <Typography size="xxs" weight="medium">{entry.name}</Typography>
                    <Typography size="xxs" color="muted">{[].concat(entry.models || []).join(', ') || 'No model'} · {entry.loads} {entry.loads === 1 ? 'load' : 'loads'} · about {Math.round(entry.seconds)} s</Typography>
                    {entry.peakMb > 0 && <Typography size="xxs" color={entry.fits === false ? 'warning' : 'muted'}>{`Memory at most ${gbOf(fast ? entry.fastPeakMb : entry.peakMb)}${entry.memoryMb ? ` of ${gbOf(entry.memoryMb)}` : ''}${fast ? ', every model at once' : ', one model at a time'}`}</Typography>}
                </Container>
            ))}
            {(estimate?.warnings || []).map((text) => <Typography key={text} as="p" size="xxs" color="warning" margin="none">{text}</Typography>)}
            {estimate?.credit && <Typography size="xxs" color="muted">{`Cloud: about $${(estimate.credit.cents / 100).toFixed(2)} of credit, a guess from earlier runs.`}</Typography>}
            {estimate?.reviewSeconds > 0 && <Typography size="xxs" color="muted">Review: about {Math.round(estimate.reviewSeconds)} s</Typography>}
            {guessed && <Typography as="p" size="xxs" color="warning" margin="none">This is a guess: there are no earlier runs of this plan on these computers to go by.</Typography>}
            <Input size="xs" multiline rows={3} width="100%" label="The task for this run" placeholder="What the steps should work on" value={input} onChange={(event) => setInput(event.target.value.slice(0, 4000))} />
            <Input size="xs" type="number" min={1} width="100%" label="Time limit (minutes)" placeholder="No limit" value={minutes} onChange={(event) => setMinutes(event.target.value)} />
            <Container layout="flex" gap="sm" padding="none" width="100%" wrap={false}>
                <Input size="xs" type="number" min={100} width="100%" label="Token budget" placeholder="No limit" value={tokens} onChange={(event) => setTokens(event.target.value)} />
                <Input size="xs" type="number" min={0.01} step={0.01} width="100%" label="Credit budget ($)" placeholder="No limit" value={credit} onChange={(event) => setCredit(event.target.value)} />
            </Container>
            <Switch size="xs" label="Fast: steps run side by side when memory allows" checked={fast} onChange={(event) => setFast(event.target.checked)} />
            <Typography as="p" size="xxs" color="muted" margin="none">{fast ? 'A step starts beside another on the same computer when its model is already loaded or fits in the memory left.' : 'Gentle (usual): one model at a time on each computer.'}</Typography>
            <Button size="xs" color="primary" onClick={() => onStart({ ...(input.trim() ? { task: input.trim() } : {}), ...(Number(minutes) > 0 ? { minutes: Math.round(Number(minutes)) } : {}), ...(Number(tokens) > 0 ? { tokens: Math.max(100, Math.round(Number(tokens))) } : {}), ...(Number(credit) > 0 ? { credit: Math.max(1, Math.round(Number(credit) * 100)) } : {}), ...(fast ? { mode: 'fast' } : {}) })}><Icon name="FiPlay" size="xs" />Start</Button>
        </Container>
    );
};

const ShelfText = ({ runId, name }) => {
    const [text, setText] = useState(null);
    useEffect(() => {
        let current = true;
        arenaService.file(runId, name).then((result) => current && setText(result.binary ? 'This file is not text. Save it to your files to open it.' : result.text ?? '')).catch((error) => current && setText(describeError(error, 'The file could not be read.')));
        return () => { current = false; };
    }, [runId, name]);
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%">
            <Typography size="xs" weight="semibold">{name}</Typography>
            <Container layout="flex-column" gap="none" padding="none" width="100%" maxHeight="50vh" overflow="auto">
                {text === null ? <Typography size="xxs" color="muted">Reading…</Typography> : <Typography as="div" size="xxs"><Markdown text={text} /></Typography>}
            </Container>
        </Container>
    );
};

// A checkpoint waiting for the person: what it asks, what the steps before it handed over, and the two answers.
const CheckpointAnswer = ({ entry, run, onAnswer }) => {
    const [text, setText] = useState('');
    const [sending, setSending] = useState(false);
    const handed = (entry.after || []).map((id) => run.steps.find((step) => step.id === id)).filter(Boolean);
    const answer = async (approve) => {
        setSending(true);
        try { await onAnswer(entry.id, { approve, ...(text.trim() ? { text: text.trim() } : {}) }); } finally { setSending(false); }
    };
    return (
        <Card layout="flex-column" padding="sm" gap="xs" borderStrength="soft" width="100%">
            <Typography size="xxs" weight="semibold">Waiting for your answer</Typography>
            <Typography as="p" size="xxs" margin="none">{entry.instructions}</Typography>
            {handed.map((step) => (
                <Container key={step.id} layout="flex-column" gap="none" padding="none" width="100%">
                    <Typography size="xxs" color="muted">Handed over by {step.name}</Typography>
                    <Container layout="flex-column" gap="none" padding="none" width="100%" maxHeight="20vh" overflow="auto"><Typography as="p" size="xxs" margin="none">{resultOf(step) || 'Nothing written.'}</Typography></Container>
                </Container>
            ))}
            <Input size="xs" multiline rows={2} width="100%" value={text} onChange={(event) => setText(event.target.value)} placeholder="A note with your answer (optional)" aria-label="Your answer" />
            <ButtonGroup size="xs" spaced selectable={false} justify="end">
                <Button size="xs" color="secondary" disabled={sending} onClick={() => answer(false)}><Icon name="FiX" size="xs" />Turn down</Button>
                <Button size="xs" color="primary" disabled={sending} onClick={() => answer(true)}><Icon name="FiCheck" size="xs" />Approve</Button>
            </ButtonGroup>
        </Card>
    );
};

// Run it again on another model: pick a computer and model from the page's pickers.
const ReplayBox = ({ pickers, onReplay }) => {
    const [pick, setPick] = useState({ device: '', model: '' });
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%">
            <Typography size="xxs" color="muted">Run this step again on another model</Typography>
            <StepPicker values={pick} set={(change) => setPick((now) => ({ ...now, ...change }))} pickers={pickers} />
            <Button size="xs" disabled={!pick.model} onClick={() => onReplay({ model: pick.model, device: pick.device || pickers.preferred })}><Icon name="FiRepeat" size="xs" />Run again on another model</Button>
        </Container>
    );
};

const StepExtras = ({ ran, pickers }) => {
    const given = ran.given || [];
    const sources = ran.sources || [];
    const receipts = ran.receipts || [];
    const replays = ran.replays || [];
    const made = ran.made || [];
    const jurors = ran.jurors || [];
    const moved = ran.moved || [];
    if (!given.length && !sources.length && !ran.web && !receipts.length && !replays.length && !made.length && !jurors.length && !moved.length) return null;
    return (
        <Card layout="flex-column" padding="sm" gap="xs" borderStrength="soft" width="100%">
            {ran.web && <Badge size="xxs" color="warning">Drew on the web: facts unchecked</Badge>}
            {jurors.length > 0 && <Typography size="xxs" color="muted">{`Jury: ${jurors.map((one) => one.model).join(', ')}, by majority`}</Typography>}
            {moved.map((one) => <Typography key={`${one.from}${one.at}`} size="xxs" color="muted">{`Sent back, then moved from ${one.from} to ${one.to}`}</Typography>)}
            {made.length > 0 && (
                <Container layout="flex-column" gap="none" padding="none" width="100%">
                    <Typography size="xxs" weight="semibold">Files it made</Typography>
                    {made.map((file) => <Typography key={file.name} size="xxs" color="muted" truncate>{file.name} · {file.kept ? 'on the Files shelf' : 'too large to keep'}</Typography>)}
                </Container>
            )}
            {given.length > 0 && (
                <Container layout="flex-column" gap="none" padding="none" width="100%">
                    <Typography size="xxs" weight="semibold">Files it was given</Typography>
                    {given.map((file) => <Typography key={file.path} size="xxs" color={file.error ? 'error' : 'muted'} truncate>{file.path.split('/').pop()} · {file.error || sizeOf(file.chars)}</Typography>)}
                </Container>
            )}
            {sources.length > 0 && (
                <Container layout="flex" wrap align="center" gap="xs" padding="none" width="100%">
                    <Typography size="xxs" weight="semibold">Sources</Typography>
                    {sources.map((source) => <Badge key={source} size="xxs" color="default">{source}</Badge>)}
                </Container>
            )}
            {receipts.length > 0 && (
                <Container layout="flex-column" gap="none" padding="none" width="100%">
                    <Typography size="xxs" weight="semibold">Outside actions taken once</Typography>
                    {receipts.map((receipt, index) => <Typography key={index} size="xxs" color="muted">{receipt.tool} · {when(receipt.at)}</Typography>)}
                </Container>
            )}
            {replays.length > 0 && (
                <Container layout="flex-column" gap="xs" padding="none" width="100%">
                    <Typography size="xxs" weight="semibold">Same step on other models</Typography>
                    <Container layout="grid" columns={Math.min(replays.length + 1, 2)} gap="xs" padding="none" width="100%">
                        <Card layout="flex-column" padding="xs" gap="xs" borderStrength="soft">
                            <Typography size="xxs" weight="semibold">Original</Typography>
                            <Typography as="p" size="xxs" margin="none">{resultOf(ran) || 'Nothing written.'}</Typography>
                        </Card>
                        {replays.map((replay, index) => (
                            <Card key={index} layout="flex-column" padding="xs" gap="xs" borderStrength="soft">
                                <Container layout="flex" gap="xs" align="center" padding="none" wrap>
                                    <Typography size="xxs" weight="semibold">{replay.model}</Typography>
                                    <Badge size="xxs" color={replay.state === 'done' ? 'success' : replay.state === 'failed' ? 'error' : 'tertiary'}>{replay.state === 'done' ? 'Done' : replay.state === 'failed' ? 'Failed' : 'Working'}</Badge>
                                </Container>
                                <Typography size="xxs" color="muted">{pickers.deviceOf(replay.device)?.name || ''}</Typography>
                                {replay.result && <Typography as="div" size="xxs"><Markdown text={replay.result} /></Typography>}
                            </Card>
                        ))}
                    </Container>
                </Container>
            )}
        </Card>
    );
};

// The conversation with the master model, laid out as the chat page lays out a chat, with the chat page's message box.
const MasterChat = ({ project, writing, live, locked, attached, onAttach, onRemoveFile, onSend, onStop, controls }) => {
    const [words, setWords] = useState('');
    const send = (text) => {
        if (!text.trim()) return;
        onSend(text.trim());
        setWords('');
    };
    return (
        <Container layout="flex-column" wrap={false} gap="sm" padding="none" width="100%" flexFill minHeight="0">
            <Container layout="flex-column" wrap={false} gap="sm" padding="none" width="100%" flexFill minHeight="0" overflow="auto">
                    {project.messages.map((message, index) => {
                        if (message.from === 'edit') return <Typography key={index} size="xxs" color="muted">{`You changed the canvas: ${message.text}`}</Typography>;
                        if (message.from === 'error') return <Typography key={index} size="xxs" color="error">{message.text}</Typography>;
                        if (message.from === 'note') return <Typography key={index} size="xxs" color="muted">{message.text}</Typography>;
                        if (message.from === 'person') {
                            return (
                                <Container key={index} layout="flex-column" padding="none" width="100%" align="end">
                                    <Card backgroundColor="surface-alt" bordered={false} padding="sm" maxWidth="85%">
                                        <Typography as="p" size="xxs" margin="none">{message.text}</Typography>
                                    </Card>
                                </Container>
                            );
                        }
                        return (
                            <Container key={index} layout="flex-column" gap="xxs" padding="none" width="100%">
                                <Typography as="div" size="xxs"><Markdown text={message.text} /></Typography>
                                {message.drew && <Badge size="xxs" color="success">Drew the plan on the canvas</Badge>}
                            </Container>
                        );
                    })}
                    {writing && (
                        // What the master is doing, as the chat page shows it: its thinking, its steps, then its words.
                        <Container layout="flex-column" gap="xxs" padding="none" width="100%">
                            {live.thinking && <Thinking text={live.thinking} startOpen={!saidText(live.text)} />}
                            {live.steps?.length > 0 && <Steps steps={live.steps} live={!saidText(live.text)} />}
                            {saidText(live.text) ? <Typography as="div" size="xxs"><Markdown text={saidText(live.text)} /></Typography> : <Typography as="p" size="xxs" margin="none" color="muted">{live.ahead ? `Waiting for ${live.ahead} ${live.ahead === 1 ? 'reply' : 'replies'} ahead on this computer…` : live.note || (live.thinking ? 'Thinking…' : live.started ? 'Reading the plan…' : 'Loading the model…')}</Typography>}
                            {/<Flow[\s>]/i.test(live.text) && <Typography size="xxs" color="muted">Drawing the plan…</Typography>}
                        </Container>
                    )}
            </Container>
            {locked ? <Typography size="xxs" color="muted">The plan is locked while it runs or after a run. Redesign to plan again.</Typography> : (
                <MessageBox
                    size="xs"
                    value={words}
                    onChange={setWords}
                    onSend={send}
                    onStop={onStop}
                    busy={writing}
                    disabled={attached.working}
                    placeholder="Chat with the master model to plan your project"
                    pending={attached.files}
                    onRemove={(file) => onRemoveFile(file.id)}
                    working={attached.working ? 'Reading the document…' : null}
                >
                    <AttachPop onPath={(path) => onAttach((chatId, index) => chatService.attachFile(chatId, path, index))} onUpload={(file) => onAttach((chatId, index) => chatService.attachUpload(chatId, file, index))} accept={CHAT_FILES} disabled={writing || attached.working} />
                    {controls}
                </MessageBox>
            )}
        </Container>
    );
};

const MasterNotes = ({ project, run, running, onNote }) => {
    const [text, setText] = useState('');
    const [adding, setAdding] = useState(false);
    const notes = [...(run?.notes || []), ...(project.notes || [])];
    const add = async () => {
        if (!text.trim() || adding) return;
        setAdding(true);
        try {
            if (await onNote(text.trim())) setText('');
        } finally {
            setAdding(false);
        }
    };
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%">
            <Typography as="p" size="xxs" color="muted" margin="none">{running ? 'Notes go to the run in progress; the manager reads them before the next step.' : 'Notes stay with the project.'}</Typography>
            <Container layout="flex-column" gap="xs" padding="none" width="100%" maxHeight="40vh" overflow="auto">
                {notes.length === 0 && <Typography size="xxs" color="muted">No notes yet.</Typography>}
                {notes.map((note, index) => (
                    <Container key={index} layout="flex-column" gap="none" padding="none" width="100%">
                        <Container layout="flex" gap="xs" align="center" padding="none">
                            <Typography size="xxs" weight="semibold" color={note.who === 'you' ? 'muted' : 'primary'}>{note.who === 'you' ? 'You' : note.who}</Typography>
                            <Typography size="xxs" color="muted">{when(note.at)}</Typography>
                        </Container>
                        <Typography as="p" size="xxs" margin="none">{note.text}</Typography>
                    </Container>
                ))}
            </Container>
            <Container layout="flex" gap="xs" padding="none" width="100%" align="end" wrap={false}>
                <Input size="xs" multiline rows={2} flexFill value={text} onChange={(event) => setText(event.target.value)} placeholder="Add a note" aria-label="Note"
                    onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); add(); } }} />
                <Button size="xs" color="primary" disabled={!text.trim() || adding} onClick={add}><Icon name="FiPlus" size="xs" />Add</Button>
            </Container>
        </Container>
    );
};

const MasterFiles = ({ attached, steps, run, project, username }) => {
    const { error: notifyError, success } = useNotification();
    const [saving, setSaving] = useState(false);
    const stepFiles = steps.flatMap((step) => step.files.map((path) => ({ path, step: step.name })));
    const shelf = run?.shelf || [];
    const folder = `/${folderPart(username)}/Arena/${folderPart(project.name)}`;
    const save = async (files, done) => {
        setSaving(true);
        try {
            for (const file of files) await arenaService.saveFile(run.id, file.name);
            success(done);
        } catch (error) {
            notifyError(describeError(error, 'The file could not be saved to your files.'));
        } finally {
            setSaving(false);
        }
    };
    const savable = shelf.filter((file) => !file.path);
    if (attached.files.length === 0 && stepFiles.length === 0 && shelf.length === 0) return <Typography size="xxs" color="muted">No files yet. Attach a document to a message, or add files to a step in its settings. What a run makes appears here.</Typography>;
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%" maxHeight="50vh" overflow="auto">
            {shelf.length > 0 && (
                <>
                    <Container layout="flex" justify="between" align="center" gap="xs" padding="none" width="100%" wrap={false}>
                        <Typography size="xxs" weight="semibold">Run {run.number} files</Typography>
                        {savable.length > 1 && <Button size="xxs" flat disabled={saving} onClick={() => save(savable, `${savable.length} files saved to ${folder}.`)}><Icon name="FiSave" size="xs" />Save all</Button>}
                    </Container>
                    {shelf.map((file) => (
                        <Container key={file.name} layout="flex" gap="xs" align="center" padding="none" width="100%" wrap={false}>
                            <Icon name="FiFileText" size="xs" />
                            <Container layout="flex-column" gap="none" padding="none" flexFill>
                                <Typography size="xxs" truncate>{file.name}</Typography>
                                <Typography size="xxs" color="muted" truncate>{file.kind === 'given' ? 'Given' : file.kind === 'final' ? 'Final answer' : file.kind === 'made' ? 'Made by a program' : 'Result'} · {file.from} · {file.binary ? `${Math.max(1, Math.round(file.chars / 1024))} KB` : sizeOf(file.chars)}</Typography>
                            </Container>
                            <Button size="xxs" flat genieTrigger="click" genie={genieOf('420px', <ShelfText runId={run.id} name={file.name} />)}>View</Button>
                            {file.path
                                ? <Typography size="xxs" color="muted" truncate>{file.path}</Typography>
                                : <Button size="xxs" flat disabled={saving} onClick={() => save([file], `${file.name} saved to ${folder}.`)} title={`Save to ${folder}`}><Icon name="FiSave" size="xs" />Save to my files</Button>}
                        </Container>
                    ))}
                    <Divider />
                </>
            )}
            {attached.files.map((file) => (
                <Container key={file.id} layout="flex" gap="xs" align="center" padding="none" width="100%" wrap={false}>
                    <Icon name="FiFileText" size="xs" />
                    <Typography size="xxs" truncate>{file.path || file.name}</Typography>
                    <Typography size="xxs" color="muted">Master chat</Typography>
                </Container>
            ))}
            {stepFiles.map((file, index) => (
                <Container key={`${file.step}-${file.path}-${index}`} layout="flex" gap="xs" align="center" padding="none" width="100%" wrap={false}>
                    <Icon name="FiFileText" size="xs" />
                    <Typography size="xxs" truncate>{file.path}</Typography>
                    <Typography size="xxs" color="muted">{file.step}</Typography>
                </Container>
            ))}
        </Container>
    );
};

// The master model: chosen with the chat page's picker, given skills with the chat page's table, and shown every model
// it can give a step.
const MasterPanel = ({ project, pickers, master, onMaster, writing, live, locked, attached, onAttach, onRemoveFile, onSend, onStop, onFull, run, running, steps, onNote, username }) => {
    const [pop, setPop] = useState(null);
    const [section, setSection] = useState('chat');
    // The master model starts on one of the person's own free models; they may choose any, a paid online one included.
    const device = master.device || pickers.freeDevice;
    const entry = pickers.models[device] || {};
    const chosen = list(master.skills);
    // The skills sit beside Attach and the model at the right of the message box's row, as on the chat page.
    const controls = (
        <>
            <Pop label={`Skills (${chosen.length})`} icon="FiZap" iconOnly size="xs" mark={chosen.length ? <Badge size="xxs" color="primary">{chosen.length}</Badge> : null} open={pop === 'skills'} onOpen={() => setPop('skills')} onClose={() => setPop(null)} width="900px" tall>
                <Typography size="xxs" color="muted">{`Skills the master model works by. It starts with ${MASTER_SKILLS.join(' and ')}. It plans with skills alone, no tools.`}</Typography>
                <SkillTable size="xs" startOpen={false} skills={pickers.skills} sources={pickers.sources} chosen={chosen} max={MAX_SKILLS} onChoose={(ids) => onMaster({ skills: ids.join(',') })} onFull={onFull} onAddSkill={() => window.open('/tools', '_blank', 'noopener')} />
            </Pop>
            <Container padding="none" flexFill minWidth="0" />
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
        </>
    );
    return (
        <Container layout="flex-column" wrap={false} gap="sm" padding="none" width="100%" flexFill minHeight="0">
            <Container layout="flex" wrap={false} align="center" justify="start" gap="xs" padding="none" width="100%">
                <ButtonGroup size="xs" justify="start" selectable={false}>
                    {[['chat', 'FiMessageCircle', 'Chat'], ['notes', 'FiEdit3', 'Notes'], ['files', 'FiFileText', 'Files']].map(([id, icon, label]) => (
                        <Button key={id} size="xs" selected={section === id} aria-pressed={section === id} onClick={() => setSection(id)}><Icon name={icon} size="xs" />{label}</Button>
                    ))}
                </ButtonGroup>
            </Container>
            {section === 'chat' && <MasterChat project={project} writing={writing} live={live} locked={locked} attached={attached} onAttach={onAttach} onRemoveFile={onRemoveFile} onSend={onSend} onStop={onStop} controls={controls} />}
            {section === 'notes' && <MasterNotes project={project} run={run} running={running} onNote={onNote} />}
            {section === 'files' && <MasterFiles attached={attached} steps={steps} run={run} project={project} username={username} />}
        </Container>
    );
};

const Trace = ({ run }) => {
    const [open, setOpen] = useState(false);
    const raw = run.trace;
    if (!raw) return null;
    const entries = Array.isArray(raw) ? raw : raw.entries || raw.list || [];
    const seconds = raw.seconds ?? raw.totalSeconds ?? entries.reduce((sum, entry) => sum + (Number(entry.seconds) || 0), 0);
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%">
            <Button size="xxs" flat align="start" onClick={() => setOpen((now) => !now)}>
                <Icon name={open ? 'FiChevronDown' : 'FiChevronRight'} size="xs" />{raw.turns ?? entries.filter((entry) => !entry.ahead).length} turns · {Math.round(seconds)} s · {raw.swaps ?? raw.modelSwaps ?? entries.filter((entry) => entry.model && !entry.ahead).filter((entry, at, turns) => at > 0 && entry.model !== turns[at - 1].model).length} model swaps
            </Button>
            {run.spent && (run.spent.tokens > 0 || run.budget?.tokens || run.budget?.credit) && (
                <Typography size="xxs" color="muted">{[`${run.spent.tokens.toLocaleString()} tokens${run.budget?.tokens ? ` of ${run.budget.tokens.toLocaleString()}` : ''}`, (run.spent.credit > 0 || run.budget?.credit) && `$${(run.spent.credit / 100).toFixed(2)} of credit${run.budget?.credit ? ` of $${(run.budget.credit / 100).toFixed(2)}` : ''}`].filter(Boolean).join(' · ')}</Typography>
            )}
            {open && (
                <Container layout="flex-column" gap="none" padding="none" width="100%" maxHeight="30vh" overflow="auto">
                    {entries.length === 0 && <Typography size="xxs" color="muted">No entries.</Typography>}
                    {entries.map((entry, index) => (
                        <Container key={index} layout="flex" gap="xs" align="center" padding="none" width="100%" wrap={false}>
                            <Icon name={entry.ok === false ? 'FiAlertCircle' : 'FiCheck'} size="xs" color={entry.ok === false ? 'error' : 'success'} />
                            <Typography size="xxs" truncate flexFill>{entry.what || entry.key}</Typography>
                            <Typography size="xxs" color="muted" truncate>{entry.model || 'sandbox'}</Typography>
                            <Typography size="xxs" color="muted">{Math.round(Number(entry.seconds) || 0)} s</Typography>
                        </Container>
                    ))}
                </Container>
            )}
        </Container>
    );
};

const RunChanges = ({ run, onUndo }) => {
    const changes = run.changes || [];
    if (!changes.length) return null;
    const nameOf = (id) => run.steps.find((step) => step.id === id)?.name || id;
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%">
            <Typography size="xxs" weight="semibold">Improvements the master made</Typography>
            {changes.map((change) => (
                <Container key={change.n} layout="flex" gap="xs" align="center" padding="none" width="100%" wrap={false}>
                    <Container layout="flex-column" gap="none" padding="none" flexFill>
                        <Typography size="xxs" truncate>{nameOf(change.step)}{change.undone ? ' (undone)' : ''}</Typography>
                        <Typography size="xxs" color="muted" truncate>{change.who} · {when(change.at)}{change.before?.model !== change.after?.model ? ` · ${change.before?.model || 'model'} to ${change.after?.model || 'model'}` : ''}{change.before?.instructions !== change.after?.instructions ? ' · new instructions' : ''}</Typography>
                    </Container>
                    {runActive(run) && !change.undone && <Button size="xxs" flat onClick={() => onUndo(run.id, change.n)}><Icon name="FiRotateCcw" size="xs" />Undo</Button>}
                </Container>
            ))}
        </Container>
    );
};

const RunsView = ({ runs, onUndo }) => {
    const [compare, setCompare] = useState([]);
    if (runs.length === 0) return <Typography size="xxs" color="muted">No runs yet. Each run is kept here, so earlier results can be compared.</Typography>;
    const chosen = compare.map((id) => runs.find((run) => run.id === id)).filter(Boolean);
    return (
        <Container layout="flex-column" gap="sm" padding="none" width="100%" maxHeight="70vh" overflow="auto">
            <Typography size="xs" weight="semibold">Runs</Typography>
            {runs.map((run) => (
                <Container key={run.id} layout="flex-column" gap="xs" padding="none" width="100%">
                    <Container layout="flex" justify="between" align="center" gap="xs" padding="none" width="100%" wrap={false}>
                        <Container layout="flex-column" gap="none" padding="none">
                            <Typography size="xxs" weight="semibold">Run {run.number} · {runLook(run).label}</Typography>
                            <Typography size="xxs" color="muted">{when(run.startedAt)} · {run.master?.model || 'The manager'} managing{run.mode === 'fast' ? ' · fast' : ''}{run.minutes ? ` · ${run.minutes} min limit` : ''}</Typography>
                            {run.from && <Typography size="xxs" color="muted">{fromText(run, runs)}</Typography>}
                        </Container>
                        {runs.length > 1 && (
                            <Button size="xxs" flat selected={compare.includes(run.id)} onClick={() => setCompare((now) => (now.includes(run.id) ? now.filter((id) => id !== run.id) : [...now, run.id].slice(-2)))}>
                                <Icon name="FiColumns" size="xs" />{compare.includes(run.id) ? 'Chosen' : 'Compare'}
                            </Button>
                        )}
                    </Container>
                    <Trace run={run} />
                    <RunChanges run={run} onUndo={onUndo} />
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

const TemplateList = ({ onPick }) => {
    const [templates, setTemplates] = useState(null);
    useEffect(() => {
        let current = true;
        arenaService.templates().then((result) => current && setTemplates(result.templates || [])).catch(() => current && setTemplates([]));
        return () => { current = false; };
    }, []);
    if (!templates) return <Typography size="xxs" color="muted">Reading templates…</Typography>;
    if (!templates.length) return <Typography size="xxs" color="muted">No templates yet.</Typography>;
    return (
        <Container layout="flex-column" gap="xs" padding="none" width="100%" maxHeight="30vh" overflow="auto">
            {templates.map((entry) => (
                <Button key={entry.id} size="xs" flat align="start" title={entry.task || entry.name} onClick={() => onPick(entry.id)}>
                    <Icon name="FiLayout" size="xs" />{entry.name}{entry.builtIn ? '' : ' (yours)'}
                </Button>
            ))}
        </Container>
    );
};

const ProjectMenu = ({ project, projects, running, onOpen, onRename, onFromTemplate, onSavePlan, onRenameOne, onDeleteOne, onTemplateOne }) => {
    const [templates, setTemplates] = useState(false);
    return (
    <Container layout="flex-column" gap="sm" padding="none" width="100%">
        <Input size="xs" width="100%" label="Name" value={project.name} onChange={(event) => onRename(event.target.value)} />
        <Typography size="xxs" weight="semibold">Projects</Typography>
        <Container layout="flex-column" gap="xs" padding="none" width="100%" maxHeight="40vh" overflow="auto">
            {projects.map((entry) => {
                const busy = entry.id === project.id ? running : entry.running;
                const kept = entry.id === project.id ? project.template : entry.template;
                return (
                    <Row key={entry.id} icon={busy ? 'FiActivity' : entry.phase === 'finished' ? 'FiCheckCircle' : 'FiFolder'} label={entry.name} selected={entry.id === project.id} onClick={() => onOpen(entry.id)}>
                        <ItemMenu label={`Actions for ${entry.name}`}>
                            <ItemActions
                                title={entry.name}
                                onRename={(name) => onRenameOne(entry, name)}
                                actions={[
                                    ['FiLayout', kept ? 'Stop keeping as a template' : 'Keep as a template', () => onTemplateOne(entry, !kept)],
                                    ['FiTrash2', 'Delete project', () => onDeleteOne(entry), 'error', busy]
                                ]}
                            />
                        </ItemMenu>
                    </Row>
                );
            })}
        </Container>
        <Button size="xs" flat align="start" onClick={() => setTemplates((now) => !now)}><Icon name="FiLayout" size="xs" />New from a template<Icon name={templates ? 'FiChevronUp' : 'FiChevronDown'} size="xs" /></Button>
        {templates && <TemplateList onPick={onFromTemplate} />}
        <Button size="xs" flat align="start" onClick={onSavePlan} title="Saves the plan as a .flow file, which opens in FilesystemOne as the same flow"><Icon name="FiSave" size="xs" />Save the plan to my files</Button>
    </Container>
    );
};

// =============================================================================
// THE PAGE: ONE FLOW, WITH EVERYTHING ELSE FLOATING ON IT
// =============================================================================
const ArenaPage = () => {
    const { success, warning, info, confirm, error: notifyError } = useNotification();
    const { user } = useAuth();
    const pickers = usePickers();
    const [params, setParams] = useSearchParams();
    const [projects, setProjects] = useState([]);
    const [openId, setOpenId] = useState(null);
    const [project, setProject] = useState(null);
    const [runs, setRuns] = useState([]);
    const [serverProblems, setServerProblems] = useState({});
    const [writing, setWriting] = useState(false);
    const [redraw, setRedraw] = useState(null);
    const [live, setLive] = useState({ text: '', note: '' });
    const [memoryOpen, setMemoryOpen] = useState(false);
    const [masterOpen, setMasterOpen] = useState(false);
    const [startOpen, setStartOpen] = useState(false);
    const flow = useRef(null);
    const toArrange = useRef(null);
    const notify = useRef(notifyError);
    notify.current = notifyError;
    const say = useRef({ info, warning });
    say.current = { info, warning };
    const projectRef = useRef(null);
    const saved = useRef({ id: null, values: {} });
    const dirty = useRef(new Set());
    const timer = useRef(null);
    const started = useRef(new Set());

    const flush = useCallback(async () => {
        clearTimeout(timer.current);
        const entry = projectRef.current;
        if (!entry || saved.current.id !== entry.id) return;
        const body = {};
        for (const key of dirty.current) if (JSON.stringify(entry[key] ?? null) !== saved.current.values[key]) body[key] = entry[key] ?? null;
        dirty.current.clear();
        const keys = Object.keys(body);
        if (keys.length === 0) return;
        keys.forEach((key) => { saved.current.values[key] = JSON.stringify(body[key]); });
        try {
            const answer = await arenaService.update(entry.id, body);
            const edit = answer?.edit;
            if (edit?.refused) say.current.warning(`Your edit did not reach the running run: ${edit.refused} It is kept for the next run.`);
            else if (edit && (edit.took.length || edit.later.length)) {
                say.current.info([edit.took.length && `Your edit reached the run: ${edit.took.join(', ')}.`, edit.later.length && `${edit.later.join(', ')} had started, so ${edit.later.length === 1 ? 'it finishes' : 'they finish'} as before; the edit applies from the next run.`].filter(Boolean).join(' '));
            }
        } catch (error) {
            keys.forEach((key) => { delete saved.current.values[key]; dirty.current.add(key); });
            notify.current(describeError(error, 'The project could not be saved.'));
        }
    }, []);

    const update = useCallback((id, change, now = false) => {
        const entry = projectRef.current;
        if (!entry || entry.id !== id) return;
        const next = { ...entry, ...(typeof change === 'function' ? change(entry) : change) };
        SAVED_FIELDS.forEach((key) => { if (next[key] !== entry[key]) dirty.current.add(key); });
        projectRef.current = next;
        setProject(next);
        if (next.name !== entry.name || next.phase !== entry.phase) setProjects((current) => current.map((one) => (one.id === id ? { ...one, name: next.name, phase: next.phase } : one)));
        clearTimeout(timer.current);
        timer.current = setTimeout(flush, now ? 0 : 600);
    }, [flush]);

    useEffect(() => () => { flush(); }, [flush]);

    const openProject = useCallback(async (id) => {
        await flush();
        setOpenId(id);
        setParams({ project: id }, { replace: true });
    }, [flush, setParams]);

    useEffect(() => {
        let current = true;
        (async () => {
            try {
                let all = (await arenaService.projects()).projects;
                if (all.length === 0) {
                    let old = null;
                    try { old = JSON.parse(localStorage.getItem(LEGACY) || 'null'); } catch { old = null; }
                    const earlier = old?.projects || [];
                    for (const entry of earlier) {
                        await arenaService.create({ name: entry.name, ...(entry.plan ? { plan: entry.plan } : {}), messages: entry.messages || [], ...(entry.master ? { master: entry.master } : {}), phase: 'planning' });
                    }
                    if (earlier.length) {
                        try { localStorage.removeItem(LEGACY); } catch { /* nothing to remove */ }
                        all = (await arenaService.projects()).projects;
                    }
                }
                if (all.length === 0) {
                    firstProject ||= arenaService.create({ name: 'New project' }).then((result) => result.project).finally(() => setTimeout(() => { firstProject = null; }, 5000));
                    all = [await firstProject];
                }
                if (!current) return;
                const wanted = params.get('project');
                setProjects(all);
                setOpenId(all.some((entry) => entry.id === wanted) ? wanted : all[0].id);
            } catch (error) {
                notify.current(describeError(error, 'Your projects could not be loaded.'));
            }
        })();
        return () => { current = false; };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (!openId) return undefined;
        let current = true;
        projectRef.current = null;
        setProject(null);
        setRuns([]);
        setServerProblems({});
        if (params.get('project') !== openId) setParams({ project: openId }, { replace: true });
        Promise.all([arenaService.project(openId), arenaService.runs(openId)]).then(([opened, ran]) => {
            if (!current) return;
            const loaded = { ...opened.project, messages: opened.project.messages || [], notes: opened.project.notes || [] };
            saved.current = { id: loaded.id, values: Object.fromEntries(SAVED_FIELDS.map((key) => [key, JSON.stringify(loaded[key] ?? null)])) };
            dirty.current.clear();
            projectRef.current = loaded;
            setProject(loaded);
            setRuns(ran.runs || []);
        }).catch((error) => notify.current(describeError(error, 'The project could not be opened.')));
        return () => { current = false; };
    }, [openId]); // eslint-disable-line react-hooks/exhaustive-deps

    const wanted = params.get('project');
    useEffect(() => {
        if (wanted && openId && wanted !== openId && projects.some((entry) => entry.id === wanted)) openProject(wanted);
    }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        const onRun = (event) => {
            const { project: projectId, run: changed } = event.detail || {};
            if (!changed) return;
            setProjects((current) => current.map((entry) => (entry.id === projectId ? { ...entry, running: runActive(changed) ? changed.status : null } : entry)));
            if (projectId !== projectRef.current?.id) return;
            setRuns((current) => (current.some((entry) => entry.id === changed.id) ? current.map((entry) => (entry.id === changed.id ? changed : entry)) : [changed, ...current]));
        };
        window.addEventListener('mollama-arena-run', onRun);
        return () => window.removeEventListener('mollama-arena-run', onRun);
    }, []);

    // A project starts with an empty canvas, and a master model on the person's own computer and model.
    useEffect(() => {
        if (!project || !pickers.ready || started.current.has(project.id)) return;
        started.current.add(project.id);
        const change = {};
        if (!project.plan) change.plan = writeFlow([], []);
        if (!project.master || (!project.master.model && !project.master.device)) change.master = { ...(project.master || {}), ...pickers.placeFor('manager'), skills: project.master?.skills || pickers.skillsNamed(MASTER_SKILLS).join(',') };
        if (Object.keys(change).length) update(project.id, change);
    }, [project, pickers.ready, pickers.placeFor, pickers.skillsNamed, update]);

    useEffect(() => {
        const wait = setTimeout(() => flow.current?.fit(), 150);
        return () => clearTimeout(wait);
    }, [project?.id, project?.phase]);

    // Arranges a plan that came with boxes not placed (a template, or the master's drawing), once it is on the canvas,
    // then puts back the boxes that were placed by hand.
    const arrangeDrawn = useCallback((id, source) => {
        const places = placesIn(source);
        if (places.unplaced === 0) return;
        clearTimeout(toArrange.current);
        toArrange.current = setTimeout(() => {
            if (projectRef.current?.id !== id || projectRef.current.phase !== 'planning') return;
            flow.current?.arrange(places.kind);
            toArrange.current = setTimeout(() => {
                const entry = projectRef.current;
                if (entry?.id !== id) return;
                if (places.placed.size > 0) {
                    const { nodes, edges, error } = parseFlow(entry.plan);
                    if (!error) update(id, { plan: writeFlow(nodes.map((node) => (places.placed.has(node.id) && !node.parentId ? { ...node, position: places.placed.get(node.id) } : node)), edges) });
                }
                flow.current?.fit();
            }, 300);
        }, 400);
    }, [update]);
    const arranged = useRef(new Set());
    useEffect(() => {
        if (!project?.plan || project.phase !== 'planning' || arranged.current.has(project.id)) return;
        arranged.current.add(project.id);
        arrangeDrawn(project.id, project.plan);
    }, [project?.id, project?.plan, project?.phase, arrangeDrawn]);

    const run = runs[0] || null;
    const running = runActive(run);
    const planning = project?.phase === 'planning' && !running;
    const showRun = Boolean(run) && !planning;
    const steps = useMemo(() => (project?.plan ? readSteps(project.plan) : []), [project?.plan]);
    const problems = useMemo(() => {
        const found = checkPlan(steps, pickers);
        for (const [id, texts] of Object.entries(serverProblems)) if (steps.some((step) => step.id === id)) found[id] = [...new Set([...(found[id] || []), ...texts])];
        return found;
    }, [steps, pickers, serverProblems]);
    const problemCount = Object.values(problems).flat().length;
    // Public benchmark scores for the person's own free models: a table for the master and warnings for weak picks.
    const [scores, setScores] = useState({});
    const freeNames = useMemo(() => [...new Set(pickers.devices.filter((device) => device.kind !== 'cloud' && device.online && !device.paused).flatMap((device) => (pickers.models[device.id]?.list || []).map((model) => model.name)))], [pickers.devices, pickers.models]);
    useEffect(() => {
        if (!freeNames.length && !steps.length) return undefined;
        let current = true;
        const timer = setTimeout(() => {
            modelService.scores(freeNames, steps.map((step) => ({ id: step.id, model: step.model || '', acts: step.acts, skills: step.skills, tools: step.tools, files: (step.files || []).map(String), permissions: step.permissions })))
                .then((answer) => { if (current) setScores({ table: answer.table || '', warnings: answer.warnings || {} }); })
                .catch(() => {});
        }, 600);
        return () => { current = false; clearTimeout(timer); };
    }, [freeNames, steps]);
    const workerCount = steps.filter((step) => makes(step.acts)).length;

    const looks = useMemo(() => {
        if (showRun) {
            return Object.fromEntries(run.steps.map((step) => [step.id, {
                color: lookOf(step).canvas,
                moving: ACTIVE.has(step.state),
                details: { state: `${lookOf(step).label}${sentBackOf(step) ? `, sent back ${sentBackOf(step)} ${sentBackOf(step) === 1 ? 'time' : 'times'}` : ''}` }
            }]));
        }
        // While planning a step keeps the colour the plan gives it. One that stops Start is drawn in the error colour,
        // and says what is wrong when it is pointed at or selected, and in its details.
        // A step whose model scores low for its work is drawn in the warning colour; it does not stop Start.
        const warned = Object.fromEntries(steps.filter((step) => !problems[step.id] && scores.warnings?.[step.id]).map((step) => [step.id, { color: 'warning', tip: `Note: ${scores.warnings[step.id].join(' ')}`, details: { note: scores.warnings[step.id].join(' ') } }]));
        return { ...warned, ...Object.fromEntries(steps.filter((step) => problems[step.id]).map((step) => [step.id, { color: 'error', alert: true, tip: `To fix: ${problems[step.id].join(' ')}`, details: { fix: problems[step.id].join(' ') } }])) };
    }, [showRun, run, steps, problems, scores]);

    // Connectors show the run too, in words as well as colour: a result being handed over moves, work sent back along
    // one is amber, and one whose step failed is red.
    const connectorLooks = useMemo(() => {
        if (!showRun) return null;
        const byId = new Map(run.steps.map((step) => [step.id, step]));
        const out = {};
        for (const link of run.links || []) {
            const from = byId.get(link.from);
            const to = byId.get(link.to);
            if (!from || !to) continue;
            const back = sentBackOf(from);
            const reviewed = from.reviewer === to.id || (from.reviewer === 'master' || !byId.has(from.reviewer));
            if (from.state === 'failed') out[`${link.from}>${link.to}`] = { color: 'error', label: 'Step failed' };
            else if (back > 0 && reviewed) out[`${link.from}>${link.to}`] = { color: 'warning', label: back === 1 ? 'Sent back once' : `Sent back ${back} times`, moving: ['working', 'reviewing'].includes(to.state) };
            else if (from.state === 'done' && ['working', 'reviewing'].includes(to.state)) out[`${link.from}>${link.to}`] = { moving: true, label: 'Handing over' };
        }
        return out;
    }, [showRun, run]);

    // While a run is going the plan can still be edited: steps that have not started take the edit (the server says which).
    const onCanvas = useCallback((text) => {
        if (!project || (project.phase !== 'planning' && !running)) return;
        const plain = unshown(text);
        if (plain !== project.plan) {
            update(project.id, { plan: plain });
            setServerProblems((now) => (Object.keys(now).length ? {} : now));
        }
    }, [project, update, running]);
    const shownPlan = useMemo(() => (project?.plan ? unshown(project.plan) : project?.plan), [project?.plan]);

    const toolOptions = useMemo(() => pickers.tools.map((tool) => ({ value: tool.id, label: tool.ready ? tool.name : `${tool.name} · not ready` })), [pickers.tools]);

    const stepFields = useCallback((details) => {
        const model = pickers.modelOf(details.device, details.model);
        const head = [
            ...(details.state ? [{ key: 'state', label: 'Now', readOnly: true, wide: true }] : []),
            ...(details.fix ? [{ key: 'fix', label: 'To fix before Start', readOnly: true, wide: true, inNode: false }] : []),
            { key: 'role', label: 'Role', type: 'select', options: ROLE_OPTIONS, sets: (value) => ({ skills: pickers.skillsFor(value).join(',') }) }
        ];
        if (details.role === 'checkpoint') {
            return [
                ...head,
                { key: 'timeout', label: 'Wait (minutes)', type: 'number', least: 1, most: 1440, shown: (value) => `Waits ${value} min` },
                { key: 'otherwise', label: 'With no answer', type: 'select', options: [{ value: 'go', label: 'Go on' }, { value: 'stop', label: 'Stop the run' }] }
            ];
        }
        const files = {
            key: 'files',
            label: 'Files',
            type: 'custom',
            text: (values) => list(values.files).map((path) => path.split('/').pop()),
            render: ({ values, set }) => <StepFiles values={values} set={set} project={project} username={user?.username} />
        };
        if (details.role === 'program') {
            return [
                ...head,
                { key: 'language', label: 'Language', type: 'select', empty: 'python', options: LANGUAGES },
                { key: 'minutes', label: 'Time limit (minutes)', type: 'select', empty: '5 (usual)', options: ['5 (usual)', '1', '10', '20', '30'].map((value) => ({ value, label: value })) },
                {
                    key: 'code',
                    label: 'Program',
                    type: 'custom',
                    wide: true,
                    text: (values) => (values.code ? `${String(values.code).split('\n').length === 1 ? '1 line' : `${String(values.code).split('\n').length} lines`} of ${LANGUAGES.find((one) => one.value === values.language)?.label || 'Python'}` : 'Runs the code the step before it wrote'),
                    render: ({ values, set }) => (
                        <Container layout="flex-column" gap="none" padding="none" width="100%">
                            <Input size="xs" multiline rows={8} width="100%" value={values.code || ''} onChange={(event) => set({ code: event.target.value.slice(0, MAX_CODE) })} placeholder="Leave empty to run the code the step before it wrote" aria-label="Program" />
                            <Typography size="xxs" color="muted">{`Runs in a sandbox with no network. What the steps before it handed over is in input/ as files; what it prints is its result, and files it writes go on the run's Files shelf. Up to ${MAX_CODE} characters.`}</Typography>
                        </Container>
                    )
                },
                files
            ];
        }
        const fileNames = (values) => list(values.files).map((path) => path.split('/').pop());
        return [
            ...head,
            { key: 'tools', label: 'Tools', type: 'multiselect', options: toolOptions, placeholder: model && !usesTools(model) ? 'This model cannot use tools' : toolOptions.length ? 'Search, pages, sums and date are always on' : 'None connected; add one under Tools' },
            {
                key: 'offline',
                label: 'If offline',
                type: 'select',
                inNode: false,
                empty: OFFLINE_USUAL,
                options: [
                    { value: OFFLINE_USUAL, label: OFFLINE_USUAL },
                    { value: 'move', label: 'Move to another computer with this model' },
                    { value: 'model', label: 'Move to another of my models' },
                    ...(pickers.devices.some((one) => one.kind === 'cloud') || details.offline === 'cloud' ? [{ value: 'cloud', label: 'Move to Cloud (paid from credit)' }] : []),
                    { value: 'wait', label: 'Wait for it to come back' }
                ]
            },
            ...(['move', 'model', 'cloud'].includes(details.offline) ? [{ key: 'wait', label: 'Nowhere to move', type: 'select', inNode: false, empty: WAIT_NONE, options: [{ value: WAIT_NONE, label: WAIT_NONE }, ...WAITS.map((one) => ({ ...one, label: `Wait ${one.label}` }))] }] : []),
            ...(details.offline === 'wait' ? [{ key: 'wait', label: 'Wait at most', type: 'select', inNode: false, empty: WAIT_USUAL, options: [{ value: WAIT_USUAL, label: '10 minutes (usual)' }, ...WAITS.filter((one) => one.value !== '10')] }] : []),
            // Who checks a worker's result, and whether a send-back moves it to a larger model; a reviewer may sit as a jury.
            ...(actsOf(details.role) === 'worker' ? [
                { key: 'review', label: 'Reviewed by', type: 'select', inNode: false, empty: REVIEW_USUAL, options: [{ value: REVIEW_USUAL, label: REVIEW_USUAL }, { value: 'self', label: 'Its own model, against its task' }, { value: 'none', label: 'Nobody' }] },
                { key: 'stronger', label: 'Sent back: try a stronger model', type: 'switch', inNode: false }
            ] : []),
            ...(['reviewer', 'manager'].includes(actsOf(details.role)) ? [
                { key: 'jury', label: 'Jury', type: 'select', inNode: false, empty: JURY_NONE, options: [{ value: JURY_NONE, label: JURY_NONE }, { value: '2', label: '2 models, by majority' }, { value: '3', label: '3 models, by majority' }] },
                { key: 'selfcheck', label: "Self-check: may review its own model's work", type: 'switch', inNode: false }
            ] : []),
            {
                key: 'model',
                label: 'Model and files',
                type: 'custom',
                wide: true,
                text: (values) => [...(values.model ? [pickers.deviceOf(values.device)?.name, pickers.modelOf(values.device, values.model)?.displayName || values.model] : []), ...fileNames(values)],
                below: (values) => {
                    const model = pickers.modelOf(values.device, values.model);
                    return model ? <ModelBadges model={model} size="xxs" /> : null;
                },
                render: ({ values, set }) => (
                    <ButtonGroup size="xs" selectable={false} justify="start">
                        <StepPicker values={values} set={set} pickers={pickers} />
                        <StepFiles values={values} set={set} project={project} username={user?.username} inGroup />
                    </ButtonGroup>
                )
            },
            {
                // "Once per line": the step runs once for each line the step before it hands over, each in a chat of its own.
                key: 'permissions',
                label: 'Runs and may',
                type: 'custom',
                wide: true,
                text: (values) => [...(values.each === 'lines' ? ['Once for each line'] : []), ...list(values.permissions).map((key) => PERMISSIONS.find(([one]) => one === key)?.[1] || key)],
                render: ({ values, set }) => {
                    const held = list(values.permissions).length || values.changes !== 'true' ? list(values.permissions) : ['act'];
                    return (
                        <Container layout="flex" wrap align="center" gap="sm" padding="none" width="100%">
                            <Switch size="xs" label="Once per line handed over" checked={values.each === 'lines'} onChange={(event) => set({ each: event.target.checked ? 'lines' : '' })} />
                            {PERMISSIONS.map(([key, label]) => (
                                <Switch key={key} size="xs" label={label} checked={held.includes(key)} onChange={(event) => set({ changes: '', permissions: PERMISSIONS.map(([one]) => one).filter((one) => (one === key ? event.target.checked : held.includes(one))).join(',') })} />
                            ))}
                        </Container>
                    );
                }
            },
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
    }, [pickers, toolOptions, warning, project, user?.username]);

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
        chatService.get(masterChatId).then((result) => {
            if (!current) return;
            setAttached((now) => ({ ...now, files: result.chat?.pendingAttachments || [] }));
            // A master chat made before it planned with skills alone is given that now.
            if (result.chat && !result.chat.skillsOnly) chatService.update(masterChatId, { skillsOnly: true }).catch(() => {});
        }).catch(() => {});
        return () => { current = false; };
    }, [masterChatId]);

    // The master's chat is made on the first message or the first document, whichever comes first.
    const ensureMasterChat = async (id, master, projectName) => {
        if (master.chatId) return master.chatId;
        const instructions = await masterGuidance(list(master.skills), pickers.skills);
        const made = await chatService.create({ title: `Arena · ${projectName}`.slice(0, 120), model: master.model, device: master.device, skills: [], tools: [], skillsOnly: true, instructions });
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

    // The master's reply goes into the project: its words, and the plan it drew.
    const takeReply = ({ id, text, sent, locked, fix }) => {
        const before = placesIn(sent).placed;
        const drawn = locked ? null : drawnPlan(text, pickers, before);
        const source = drawn ? String(text).match(FLOW_BLOCK).at(-1) : '';
        update(id, (entry) => ({
            messages: [...entry.messages, { from: 'master', text: saidText(text) || (drawn ? 'Here is the plan.' : '(No reply.)'), drew: Boolean(drawn) }],
            ...(drawn && entry.phase === 'planning' ? { plan: drawn } : {}),
            master: { ...entry.master, seen: drawn || sent }
        }));
        // A drawing whose steps are out of place (a box marked as a group, a step left unconnected, a circle) goes back
        // to the master once, with what is wrong.
        const misplaced = drawn && !fix ? Object.entries(checkPlan(readSteps(drawn), pickers)).flatMap(([step, texts]) => texts.filter((one) => /^(This box is marked as a group|Nothing leads into or out of|Steps wait on each other)/.test(one)).map((one) => `- ${readSteps(drawn).find((other) => other.id === step)?.name || step}: ${one}`)) : [];
        if (misplaced.length > 0) setRedraw({ id, text: `The plan you drew cannot run as drawn:\n${misplaced.join('\n')}\nRedraw the whole plan with these fixed. Steps that belong to a group go inside a <Group> with group="..."; every other step is connected.` });
        // Only what neither the master nor the person placed is arranged.
        if (drawn) {
            const asked = placesIn(source);
            const held = new Map([...before, ...asked.placed]);
            const loose = [...String(source).matchAll(BOX_TAG)].map((match) => match[0].match(/\sid="([^"]*)"/)?.[1]).filter((box) => box && !held.has(box)).length;
            if (loose > 0) arrangeDrawn(id, `<Flow arrange="${asked.kind}">${[...held].map(([box, at]) => `<Node id="${box}" x="${at.x}" y="${at.y}" />`).join('')}<Node id="-" /></Flow>`);
            else setTimeout(() => flow.current?.fit(), 200);
        }
    };

    // A reply the page did not see end (the page was left or reloaded, or its stream dropped) is still written on the
    // server: it is followed while it is written and taken into the project when it is there.
    const awaiting = ['person', 'edit', 'note'].includes(project?.messages?.at(-1)?.from);
    useEffect(() => {
        if (!masterChatId || !awaiting || writing || masterChat.current) return undefined;
        const id = project.id;
        const sent = project.master.seen || project.plan;
        const locked = !planning;
        const controller = new AbortController();
        let following = false;
        (async () => {
            for (;;) {
                const chat = (await chatService.get(masterChatId)).chat;
                if (controller.signal.aborted) return;
                const last = chat?.messages?.at(-1);
                if (!chat?.replying) {
                    if (last?.role === 'assistant' && last.content) takeReply({ id, text: last.content, sent, locked, fix: null });
                    break;
                }
                if (!following) {
                    following = true;
                    masterChat.current = { controller, chatId: masterChatId };
                    setWriting(true);
                    setLive({ text: '', note: 'Still writing the reply it began while you were away…' });
                }
                await new Promise((resolve) => setTimeout(resolve, 4000));
                if (controller.signal.aborted) return;
            }
        })().catch(() => {}).finally(() => {
            if (!following) return;
            if (masterChat.current?.controller === controller) masterChat.current = null;
            setWriting(false);
            setLive({ text: '', note: '' });
        });
        return () => controller.abort();
    }, [masterChatId, awaiting]); // eslint-disable-line react-hooks/exhaustive-deps

    const talk = async (words, fix = null) => {
        const id = project.id;
        const master = project.master;
        const sent = project.plan;
        const changes = planChanges(master.seen, sent, pickers);
        const locked = !planning;
        if (!master.model) {
            update(id, (entry) => ({ messages: [...entry.messages, { from: 'error', text: 'Choose a model for the master model first.' }] }));
            return;
        }
        const block = arenaBlock({ pickers, plan: sent, problems, steps, changes, locked, scores });
        if (words) setAttached((now) => ({ ...now, files: [] }));
        const ask = fix || words || 'I changed the plan on the canvas, as listed above. In a few lines, say whether each change is a good idea and why. Redraw the plan only if a change breaks it.';
        update(id, (entry) => ({
            messages: [...entry.messages, fix ? { from: 'note', text: 'The drawing had steps out of place, so the master was asked to redraw it.' } : words ? { from: 'person', text: words } : { from: 'edit', text: changes.join('; ') }],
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
                await chatService.update(chatId, { instructions: await masterGuidance(list(master.skills), pickers.skills), skills: [], tools: [], skillsOnly: true });
                update(id, (entry) => ({ master: { ...entry.master, guided: true } }));
            }
            let text = '';
            const result = await chatService.send(chatId, { content: `${block}

${ask}` }, {
                signal: controller.signal,
                onEvent: (event) => {
                    if (event.type === 'token') text += event.text;
                    if (event.type === 'replace') text = event.text;
                    if (event.type === 'start') setLive((now) => ({ ...now, started: true, ahead: null }));
                    if (event.type === 'queued') setLive((now) => ({ ...now, ahead: event.ahead }));
                    if (event.type === 'note') setLive((now) => ({ ...now, note: event.text || '' }));
                    if (event.type === 'thinking') setLive((now) => ({ ...now, thinking: (now.thinking || '') + event.text }));
                    if (event.type === 'tool') setLive((now) => ({ ...now, steps: [...(now.steps || []), { tool: event.tool, input: event.input, sent: event.sent }] }));
                    if (event.type === 'toolFailed') setLive((now) => ({ ...now, steps: (now.steps || []).map((step, index, all) => (index === all.length - 1 ? { ...step, failed: event.failed } : step)) }));
                    if (event.type === 'error') throw Object.assign(new Error(event.message || 'The reply stopped.'), { response: { data: event } });
                    setLive((now) => ({ ...now, text }));
                }
            });
            if (result?.queued) text = 'Another reply is being written on this chat; send again when it is done.';
            if (!text.trim()) {
                const latest = (await chatService.get(chatId)).chat?.messages?.filter((message) => message.role === 'assistant').pop();
                text = latest?.content || '';
            }
            takeReply({ id, text, sent, locked, fix });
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
    useEffect(() => {
        if (!redraw || writing || project?.id !== redraw.id) return;
        setRedraw(null);
        talk(null, redraw.text);
    }, [redraw, writing, project?.id]); // eslint-disable-line react-hooks/exhaustive-deps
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
        const plan = steps.find((step) => step.id === entry.id);
        const ended = Boolean(run) && !runActive(run);
        return (
            <>
                {ran && ran.state === 'asking' && running && plan && <CheckpointAnswer entry={plan} run={run} onAnswer={answerStep} />}
                {ran && (
                    <Card layout="flex-column" padding="sm" gap="xs" borderStrength="soft" width="100%">
                        <StepResult step={ran} title={showRun ? `Run ${run.number}` : `Last run (${run.number})`} />
                    </Card>
                )}
                {ran && <StepExtras ran={ran} pickers={pickers} />}
                {ran && ended && ran.acts !== 'checkpoint' && ran.acts !== 'manager' && ran.acts !== 'program' && (
                    <Card layout="flex-column" padding="sm" gap="xs" borderStrength="soft" width="100%">
                        <ReplayBox pickers={pickers} onReplay={(pick) => replayStep(ran.id, pick)} />
                        <Button size="xs" onClick={() => start({ from: run.id, at: ran.id })}><Icon name="FiSkipForward" size="xs" />Run again from here</Button>
                    </Card>
                )}
                {ran && ended && (ran.acts === 'checkpoint' || ran.acts === 'manager' || ran.acts === 'program') && (
                    <Button size="xs" onClick={() => start({ from: run.id, at: ran.id })}><Icon name="FiSkipForward" size="xs" />Run again from here</Button>
                )}
            </>
        );
    };

    const answerStep = async (stepId, body) => {
        try {
            const result = await arenaService.answer(run.id, stepId, body);
            if (result?.run) replaceRun(result.run);
        } catch (error) {
            notifyError(describeError(error, 'Your answer could not be sent.'));
        }
    };
    const replayStep = async (stepId, pick) => {
        try {
            await arenaService.replay(run.id, stepId, pick);
            info('Running the step again. The result appears beside the original.');
        } catch (error) {
            notifyError(describeError(error, 'The step could not be run again.'));
        }
    };
    const undoChange = async (runId, n) => {
        try {
            const result = await arenaService.undo(runId, n);
            if (result?.run) replaceRun(result.run);
        } catch (error) {
            notifyError(describeError(error, 'The change could not be undone.'));
        }
    };

    const replaceRun = (next) => setRuns((current) => (current.some((entry) => entry.id === next.id) ? current.map((entry) => (entry.id === next.id ? next : entry)) : [next, ...current]));

    const start = async (body = {}) => {
        const id = project.id;
        try {
            await flush();
            const result = await arenaService.start(id, body);
            setServerProblems({});
            replaceRun(result.run);
            setProjects((current) => current.map((entry) => (entry.id === id ? { ...entry, running: result.run.status } : entry)));
            update(id, { phase: 'ran' }, true);
        } catch (error) {
            const data = error?.response?.data;
            if (data?.code === 'ARENA_PLAN') {
                setServerProblems(data.problems || {});
                warning(data.detail || data.message);
            } else if (data?.code === 'ARENA_BUSY' || data?.code === 'ARENA_RUNNING') {
                warning(data.detail || data.message);
                if (data.code === 'ARENA_RUNNING') arenaService.runs(id).then((result) => setRuns(result.runs || [])).catch(() => {});
            } else {
                notifyError(describeError(error, 'The run could not be started.'));
            }
        }
    };

    const stop = async () => {
        try {
            replaceRun((await arenaService.stop(run.id, run.status === 'stopping')).run);
        } catch (error) {
            notifyError(describeError(error, 'The run could not be stopped.'));
        }
    };

    const create = async () => {
        try {
            await flush();
            const made = (await arenaService.create({ name: 'New project' })).project;
            setProjects((current) => [made, ...current]);
            setOpenId(made.id);
            setParams({ project: made.id }, { replace: true });
        } catch (error) {
            notifyError(describeError(error, 'The project could not be created.'));
        }
    };

    const fromTemplate = async (template) => {
        try {
            await flush();
            const made = (await arenaService.create({ from: template })).project;
            setProjects((current) => [made, ...current]);
            setOpenId(made.id);
            setParams({ project: made.id }, { replace: true });
        } catch (error) {
            notifyError(describeError(error, 'The project could not be made from that template.'));
        }
    };

    const keepTemplate = (template) => {
        update(project.id, { template }, true);
        success(template ? 'This project is kept as a template.' : 'This project is no longer a template.');
    };

    const remove = async () => {
        if (!(await confirm(`Delete "${project.name}" and its ${runs.length} ${runs.length === 1 ? 'run' : 'runs'}?`, { confirmLabel: 'Delete', color: 'error', title: 'Delete project' }))) return;
        try {
            await arenaService.remove(project.id);
            clearTimeout(timer.current);
            dirty.current.clear();
            saved.current = { id: null, values: {} };
            let rest = projects.filter((other) => other.id !== project.id);
            if (rest.length === 0) rest = [(await arenaService.create({ name: 'New project' })).project];
            setProjects(rest);
            setOpenId(rest[0].id);
            setParams({ project: rest[0].id }, { replace: true });
        } catch (error) {
            notifyError(describeError(error, 'The project could not be deleted.'));
        }
    };

    // Any project in the list, open or not, is renamed, kept as a template or deleted from its own row.
    const renameOne = async (entry, name) => {
        if (entry.id === project.id) { update(project.id, { name }, true); return; }
        try {
            await arenaService.update(entry.id, { name });
            setProjects((current) => current.map((one) => (one.id === entry.id ? { ...one, name } : one)));
        } catch (error) {
            notifyError(describeError(error, 'The project could not be renamed.'));
        }
    };
    const templateOne = async (entry, template) => {
        if (entry.id === project.id) { keepTemplate(template); return; }
        try {
            await arenaService.update(entry.id, { template });
            setProjects((current) => current.map((one) => (one.id === entry.id ? { ...one, template } : one)));
            success(template ? `"${entry.name}" is kept as a template.` : `"${entry.name}" is no longer a template.`);
        } catch (error) {
            notifyError(describeError(error, 'The project could not be changed.'));
        }
    };
    const removeOne = async (entry) => {
        if (entry.id === project.id) { remove(); return; }
        if (!(await confirm(`Delete "${entry.name}" and its runs?`, { confirmLabel: 'Delete', color: 'error', title: 'Delete project' }))) return;
        try {
            await arenaService.remove(entry.id);
            setProjects((current) => current.filter((one) => one.id !== entry.id));
        } catch (error) {
            notifyError(describeError(error, 'The project could not be deleted.'));
        }
    };

    const addNote = async (text) => {
        try {
            if (running) replaceRun((await arenaService.note(run.id, text)).run);
            else update(project.id, (entry) => ({ notes: [...(entry.notes || []), { text, who: 'you', at: new Date().toISOString() }] }));
            return true;
        } catch (error) {
            notifyError(describeError(error, 'The note could not be added.'));
            return false;
        }
    };

    // The plan is saved as a .flow file, which FilesystemOne opens as the same flow; a name taken there is not overwritten.
    const projectFolder = () => `/${folderPart(user?.username)}/Arena/${folderPart(project.name)}`;
    const savePlan = async (answer = '') => {
        try {
            const saved = await fileService.save(projectFolder(), `${folderPart(project.name)}.flow`, project.plan || writeFlow([], []));
            if (answer) await fileService.save(projectFolder(), 'final-answer.md', answer);
            success(answer ? `The plan and the final answer are saved in ${projectFolder()}.` : `The plan is saved as ${saved.path}.`);
        } catch (error) {
            notifyError(describeError(error, 'The plan could not be saved to your files.'));
        }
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

    const firstProblems = [...(problems.plan || []), ...steps.filter((step) => problems[step.id]).map((step) => `${step.name}: ${problems[step.id][0]}`)].join(' ');
    const status = running ? RUN_LOOK[run.status] : project.phase === 'finished' ? { label: 'Finished', color: 'success' } : planning ? null : RUN_LOOK[run?.status];
    const genie = (width, content) => ({ trigger: 'click', width, padding: 'sm', content });

    return (
        <Page padding="none" layout="block">
            {project.plan && (
                <Flow
                    ref={flow}
                    content={shownPlan}
                    stepLooks={looks}
                    connectorLooks={connectorLooks}
                    onContentChange={onCanvas}
                    readOnly={!planning && !running}
                    toolbar={planning || running ? true : 'view'}
                    height="100dvh"
                    minHeight="100dvh"
                    fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
                    defaultNodeData={{ label: 'New step', color: 'primary', fontSize: STEP_TEXT }}
                    empty={planning ? <Typography size="lg" weight="medium" color="muted" align="center" animation="shiny" animationDuration={3500}>Press N to create a step</Typography> : null}
                    stepFields={stepFields}
                    stepPanel={stepPanel}
                    connectorFields={CONNECTOR_FIELDS}
                    groupFields={GROUP_FIELDS(pickers.devices)}
                >
                    <FlowPanel position="top-center">
                        <Card layout="flex" align="center" gap="xs" padding="xs" shadow radius="md" maxWidth="calc(100vw - 96px)">
                            <Button size="xs" flat genieTrigger="click" genie={genie('300px', <ProjectMenu project={project} projects={projects} running={running} onOpen={openProject} onRename={(name) => update(project.id, { name })} onFromTemplate={fromTemplate} onSavePlan={() => savePlan()} onRenameOne={renameOne} onDeleteOne={removeOne} onTemplateOne={templateOne} />)} title="Rename, switch or delete projects">
                                <Icon name="FiGitMerge" size="xs" />{project.name}<Icon name="FiChevronDown" size="xs" />
                            </Button>
                            {status && <Badge size="xxs" color={status.color || 'default'}>{showRun ? `Run ${run.number}: ` : ''}{status.label}</Badge>}
                            {showRun && (run.from || run.minutes || run.mode === 'fast') && (
                                <Typography size="xxs" color="muted">{[run.from && fromText(run, runs), run.mode === 'fast' && 'Fast', run.minutes && `${run.minutes} min limit`].filter(Boolean).join(' · ')}</Typography>
                            )}
                            {planning && (workerCount === 0 || problemCount > 0) && (
                                <Button size="xs" color="primary" disabled title={workerCount === 0 ? 'Add a worker step first, or ask the manager to plan' : `Fix the steps marked in red first. ${firstProblems}`}>
                                    <Icon name="FiPlay" size="xs" />Start
                                </Button>
                            )}
                            {planning && workerCount > 0 && problemCount === 0 && (
                                <Pop label="Start" icon="FiPlay" size="xs" color="primary" title="See how long it will take, then run the plan" width="320px" open={startOpen} onOpen={() => setStartOpen(true)} onClose={() => setStartOpen(false)}>
                                    <StartPanel projectId={project.id} task={runs[0]?.task || project.messages.find((message) => message.from === 'person')?.text || ''} prepare={flush} onStart={(body) => { setStartOpen(false); start(body); }} />
                                </Pop>
                            )}
                            {running && (
                                <Button size="xs" color={run.status === 'stopping' ? 'error' : 'warning'} onClick={stop} disabled={run.status === 'answering'}>
                                    <Icon name="FiSquare" size="xs" />{run.status === 'stopping' ? 'Stop now' : 'Stop'}
                                </Button>
                            )}
                            {!planning && !running && <Button size="xs" onClick={() => update(project.id, { phase: 'planning' }, true)}><Icon name="FiEdit3" size="xs" />Redesign</Button>}
                            {!planning && !running && project.phase !== 'finished' && run?.final && (
                                <Button size="xs" color="primary" onClick={() => { update(project.id, { phase: 'finished' }, true); success(`${project.name} is finished. Its final answer stays with the project.`); }}>
                                    <Icon name="FiCheckCircle" size="xs" />Finish
                                </Button>
                            )}
                            {(run?.final || run?.message) && !planning && (
                                <Button size="xs" flat genieTrigger="click" genie={genie('380px', (
                                    <Container layout="flex-column" gap="sm" padding="none" width="100%">
                                        <Typography size="xs" weight="semibold">Final answer, run {run.number}</Typography>
                                        {run.final && <Typography as="div" size="xxs"><Markdown text={run.final} /></Typography>}
                                        {run.message && <Typography as="p" size="xxs" color="muted" margin="none">{run.message}</Typography>}
                                        <ButtonGroup size="xs" spaced selectable={false} justify="start">
                                            <Button size="xs" flat disabled={!run.final} onClick={() => copyAnswer(run.final)}><Icon name="FiCopy" size="xs" />Copy</Button>
                                            <Button size="xs" flat onClick={() => savePlan(run.final)} title="Saves the plan as a .flow file with the final answer beside it"><Icon name="FiSave" size="xs" />Save to my files</Button>
                                        </ButtonGroup>
                                    </Container>
                                ))}>
                                    <Icon name="FiFileText" size="xs" />Answer
                                </Button>
                            )}
                            <Button size="xs" flat genieTrigger="click" genie={genie('420px', <RunsView runs={runs} onUndo={undoChange} />)} title="Every run of this project">
                                <Icon name="FiClock" size="xs" />Runs{runs.length ? ` (${runs.length})` : ''}
                            </Button>
                            <Button size="xs" flat onClick={create} title="New project"><Icon name="FiPlus" size="xs" /></Button>
                        </Card>
                    </FlowPanel>
                </Flow>
            )}
            {project.master && (
                <Pop fab position="bottom-right" icon="FiMessageCircle" title="Master model: design the workflow with a model" aria-label="Master model" open={masterOpen} onOpen={() => setMasterOpen(true)} onClose={() => setMasterOpen(false)} width="560px" tall fill>
                    <MasterPanel
                        project={project}
                        pickers={pickers}
                        master={project.master}
                        onMaster={(change) => {
                            // Once a model is chosen, the line asking for one has done its work.
                            update(project.id, (entry) => ({ master: { ...entry.master, ...change }, ...(change.model ? { messages: (entry.messages || []).filter((message) => !(message.from === 'error' && /^Choose a model for the master model/.test(message.text))) } : {}) }));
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
                        run={run}
                        running={running}
                        steps={steps}
                        onNote={addNote}
                        username={user?.username}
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
