import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@contexts/AuthContext';
import { Page, Container, Card, Typography, Button, ButtonGroup, Badge, Icon, Chart, Stat, Meter } from '@components/Components';
import { NotificationsCard } from '@components/AppNotifications';
import ConnectionsCard from '@components/Connections';
import { arenaService, chatService, deviceService, useActivity, onReturn } from '../client/ai.client';

const gb = (megabytes) => {
    if (megabytes === null || megabytes === undefined) return 'Unknown';
    const value = megabytes / 1024;
    return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} GB`;
};

const ago = (date) => {
    const minutes = Math.round((Date.now() - new Date(date).getTime()) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
    return `${Math.round(minutes / 1440)} d ago`;
};

const greeting = () => {
    const hour = new Date().getHours();
    return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
};

const Heading = ({ title, lead, children }) => (
    <Container layout="flex" justify="between" align="end" gap="sm" padding="none" width="100%" wrap={false}>
        <Container layout="flex-column" gap="none" padding="none" minWidth="0" wrap={false}>
            <Typography as="h2" size="md" weight="semibold" font="secondary">{title}</Typography>
            {lead && <Typography size="xxs" color="muted">{lead}</Typography>}
        </Container>
        {children}
    </Container>
);

const Line = ({ icon, title, note, onClick, children }) => (
    <Container
        layout="flex"
        align="center"
        gap="sm"
        padding="xs"
        width="100%"
        wrap={false}
        hoverable={Boolean(onClick)}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={onClick ? (event) => event.key === 'Enter' && onClick() : undefined}
    >
        <Icon name={icon} size="sm" color="primary" />
        <Container layout="flex-column" gap="none" padding="none" flexFill minWidth="0">
            <Typography size="sm" weight="semibold" truncate>{title}</Typography>
            {note && <Typography size="xxs" color="muted" truncate>{note}</Typography>}
        </Container>
        {children}
    </Container>
);

const STATE_WORDS = { answering: ['Answering', 'primary'], waiting: ['Waiting', 'warning'], loading: ['Loading', 'warning'], idle: ['Idle', 'default'] };

// One model as a computer or an online service holds it: its name, size, and what it is doing for which chat.
const ModelLine = ({ model }) => {
    const [word, color] = STATE_WORDS[model.state] || STATE_WORDS.idle;
    const note = [model.source === 'pool' ? `Pooled${model.helpers?.length ? ` with ${model.helpers.join(', ')}` : ''}` : null, model.chat?.title ? `for "${model.chat.title}"` : null].filter(Boolean).join(' ');
    return (
        <Container layout="flex" align="center" gap="xs" padding="none" width="100%" wrap={false}>
            <Container layout="flex-column" gap="none" padding="none" flexFill minWidth="0" wrap={false}>
                <Typography size="xs" truncate title={model.name}>{model.displayName || model.name}</Typography>
                {note && <Typography size="xxs" color="muted" truncate>{note}</Typography>}
            </Container>
            {model.sizeMb > 0 && <Typography size="xxs" color="muted">{gb(model.sizeMb)}</Typography>}
            <Badge size="xs" color={color}>{word}</Badge>
        </Container>
    );
};

// An online service whose models were used lately. They run on the service's computers and take no memory here.
const OnlineCard = ({ service }) => (
    <Card layout="flex-column" gap="md" padding="lg" width="100%" minWidth="0" hover={false}>
        <Container layout="flex" align="center" gap="sm" padding="none" width="100%" wrap={false}>
            <Icon name="FiCloud" size="md" color="primary" />
            <Container padding="none" flexFill minWidth="0">
                <Typography size="sm" weight="semibold" truncate title={service.name}>{service.name}</Typography>
            </Container>
            <Badge size="xs" color="secondary">Online service</Badge>
        </Container>
        <Container layout="flex-column" gap="xs" padding="none" width="100%" wrap={false}>
            <Typography size="xxs" color="muted">Used in the last 15 minutes. These run on the service's computers and take no memory on yours.</Typography>
            {service.models.map((model) => <ModelLine key={model.name} model={model} />)}
        </Container>
    </Card>
);

// One computer: whether it is this one and online, its memory in use, the models it holds and what each is doing.
const ComputerCard = ({ computer, device, here, onOpen }) => {
    const memory = computer.memory || {};
    const held = computer.models || [];
    const gpuUsed = memory.gpuFreeMb !== null && memory.gpuFreeMb !== undefined ? memory.gpuTotalMb - memory.gpuFreeMb : held.reduce((sum, model) => sum + (model.gpuMb || 0), 0);
    const ramUsed = memory.freeMb ? memory.totalMb - memory.freeMb : null;
    const status = !computer.online ? ['Offline', 'default'] : computer.paused ? ['Paused', 'warning'] : ['Online', 'success'];
    return (
        <Card layout="flex-column" gap="md" padding="lg" width="100%" minWidth="0" hover={false}>
            <Container layout="flex" align="center" gap="sm" padding="none" width="100%" wrap={false}>
                <Icon name={computer.kind === 'local' ? 'FiServer' : 'FiMonitor'} size="md" color={computer.online ? 'primary' : 'muted'} />
                <Container layout="flex-column" gap="none" padding="none" flexFill minWidth="0" wrap={false}>
                    <Typography size="sm" weight="semibold" truncate title={computer.name}>{computer.name}</Typography>
                    <Typography size="xxs" color="muted" truncate>
                        {[computer.gpuName || (memory.gpuTotalMb ? null : 'No graphics card'), device?.ollama?.available ? `${device.ollama.chatCount} models installed` : null].filter(Boolean).join(' · ') || ' '}
                    </Typography>
                </Container>
                <Badge size="xs" color={status[1]}>{status[0]}</Badge>
            </Container>
            {(here || computer.role === 'main' || computer.role === 'lend') && (
                <Container layout="flex" align="center" gap="xs" padding="none" width="100%">
                    {here && <Badge size="xs" color="primary">This computer</Badge>}
                    {computer.role === 'main' && <Badge size="xs" color="tertiary" title="Runs a pooled model with memory lent by your other computers.">Primary in your pool</Badge>}
                    {computer.role === 'lend' && <Badge size="xs" color="tertiary" title="Lends its memory to your primary computer.">Secondary in your pool</Badge>}
                </Container>
            )}
            {computer.online && !computer.paused && (
                <Container layout="flex-column" gap="sm" padding="none" width="100%" wrap={false}>
                    {memory.gpuTotalMb > 0 && <Meter label={computer.gpuShared ? 'Shared graphics memory' : 'Graphics memory'} value={Math.max(0, gpuUsed)} max={memory.gpuTotalMb} note={`${gb(Math.max(0, gpuUsed))} of ${gb(memory.gpuTotalMb)}`} />}
                    {ramUsed !== null && memory.totalMb > 0 && <Meter label="System memory" value={ramUsed} max={memory.totalMb} note={`${gb(ramUsed)} of ${gb(memory.totalMb)}`} />}
                </Container>
            )}
            <Container layout="flex-column" gap="xs" padding="none" width="100%" wrap={false}>
                <Typography size="xxs" color="muted">In memory</Typography>
                {!computer.online && <Typography size="xs" color="muted">{device?.lastSeenAt ? `Last seen ${ago(device.lastSeenAt)}.` : 'Not seen yet.'}</Typography>}
                {computer.online && computer.paused && <Typography size="xs" color="muted">Paused: nothing is asked of this computer.</Typography>}
                {computer.online && !computer.paused && !computer.answered && <Typography size="xs" color="muted">Ollama did not answer on this computer, so what it holds is not known.</Typography>}
                {computer.online && !computer.paused && computer.answered && held.length === 0 && !computer.lending && <Typography size="xs" color="muted">Nothing. A model loads when a chat uses it.</Typography>}
                {held.map((model) => <ModelLine key={`${model.source}-${model.name}`} model={model} />)}
                {computer.lending && (
                    <Container layout="flex" align="center" gap="xs" padding="none" width="100%" wrap={false}>
                        <Container padding="none" flexFill minWidth="0"><Typography size="xs" truncate>{computer.lending.displayName}</Typography></Container>
                        <Badge size="xs" color="tertiary" title={`This computer lends its memory. The model runs on ${computer.lending.main}.`}>Lent to {computer.lending.main}</Badge>
                    </Container>
                )}
            </Container>
            <Container layout="flex" padding="none" width="100%">
                <Button size="xs" variant="ghost" title={`Models on ${computer.name}`} onClick={onOpen}>See its models<Icon name="FiArrowRight" /></Button>
            </Container>
        </Card>
    );
};

const SPANS = [7, 14, 30, 90];
const shortDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const change = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);

// Replies over time: three figures against the span before, replies a day, and the models and computers that wrote them.
const Usage = ({ usage, span, onSpan }) => {
    const days = useMemo(() => (usage?.days || []).map((day) => ({ day: shortDay(day.day), replies: day.replies, tokens: day.tokens })), [usage]);
    const models = useMemo(() => (usage?.models || []).slice(0, 6).map((model) => ({ model: model.name || model.model, replies: model.replies })), [usage]);
    const computers = useMemo(() => (usage?.computers || []).slice(0, 6).map((one) => ({ computer: one.name, replies: one.replies })), [usage]);
    const totals = usage?.totals || {};
    const before = usage?.before || {};
    const average = totals.replies ? totals.seconds / totals.replies : null;
    const averageBefore = before.replies ? before.seconds / before.replies : null;
    return (
        <Container as="section" layout="flex-column" gap="md" padding="none" width="100%">
            <Heading title="Your use" lead={`The last ${span} days, against the ${span} before.`}>
                <ButtonGroup size="xs">
                    {SPANS.map((value) => <Button key={value} size="xs" selected={span === value} onClick={() => onSpan(value)}>{value} days</Button>)}
                </ButtonGroup>
            </Heading>
            {usage === null ? <Typography size="xs" color="muted">Counting your replies…</Typography> : (
                <>
                    <Container layout="grid" columns="auto-sm" gap="md" padding="none" width="100%">
                        <Card padding="md" hover={false} minWidth="0"><Stat label="Replies" value={totals.replies} delta={change(totals.replies, before.replies)} deltaUnit="%" period={`the ${span} days before`} trend={days.some((day) => day.replies) ? days.map((day) => day.replies) : undefined} /></Card>
                        <Card padding="md" hover={false} minWidth="0"><Stat label="Tokens written" value={totals.tokens} delta={change(totals.tokens, before.tokens)} deltaUnit="%" period={`the ${span} days before`} /></Card>
                        <Card padding="md" hover={false} minWidth="0"><Stat label="Seconds a reply, on average" value={average === null ? '–' : Math.round(average * 10) / 10} delta={average !== null && averageBefore ? change(average, averageBefore) : null} deltaUnit="%" upIsGood={false} period={`the ${span} days before`} /></Card>
                        <Card padding="md" hover={false} minWidth="0"><Stat label="Replies that failed" value={totals.failed || 0} note={totals.arena ? `${totals.arena} replies were Arena steps.` : undefined} /></Card>
                    </Container>
                    {totals.replies === 0 ? (
                        <Typography size="xs" color="muted">No replies in these days yet. Charts of your use show here once a model has answered.</Typography>
                    ) : (
                        <Container layout="grid" columns="auto-lg" gap="md" padding="none" width="100%" align="stretch">
                            <Card padding="md" hover={false} minWidth="0"><Chart data={days} kind="column" x="day" y="replies" title="Replies a day" height={180} /></Card>
                            <Card padding="md" hover={false} minWidth="0"><Chart data={models} kind="bar" x="model" y="replies" title="Replies by model" /></Card>
                            {computers.length > 1 && <Card padding="md" hover={false} minWidth="0"><Chart data={computers} kind="bar" x="computer" y="replies" title="Replies by computer" /></Card>}
                        </Container>
                    )}
                </>
            )}
        </Container>
    );
};

const DashboardPage = () => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const activity = useActivity();
    const [memory, setMemory] = useState(null);
    const [devices, setDevices] = useState([]);
    const [here, setHere] = useState(null);
    const [chats, setChats] = useState(null);
    const [projects, setProjects] = useState([]);
    const [usage, setUsage] = useState(null);
    const [span, setSpan] = useState(14);

    const load = useCallback(() => {
        deviceService.memory().then(setMemory).catch(() => setMemory({ computers: [], online: [] }));
        deviceService.listDevices().then((result) => setDevices(result.devices || [])).catch(() => setDevices([]));
        chatService.list().then((result) => setChats(result.chats || [])).catch(() => setChats([]));
        arenaService.projects().then((result) => setProjects(result.projects || [])).catch(() => setProjects([]));
    }, []);
    useEffect(() => {
        deviceService.thisComputer().then(setHere);
    }, []);
    useEffect(() => {
        load();
        const stop = onReturn(load);
        let waiting = null;
        const soon = () => { waiting ||= setTimeout(() => { waiting = null; load(); }, 2000); };
        ['ollama-availability-changed', 'mollama-chat-changed', 'mollama-arena-run'].forEach((name) => window.addEventListener(name, soon));
        return () => {
            stop();
            clearTimeout(waiting);
            ['ollama-availability-changed', 'mollama-chat-changed', 'mollama-arena-run'].forEach((name) => window.removeEventListener(name, soon));
        };
    }, [load]);
    useEffect(() => {
        setUsage(null);
        deviceService.usage(span).then(setUsage).catch(() => setUsage({ days: [], models: [], computers: [], totals: {}, before: {} }));
    }, [span]);
    // What is in memory changes while a reply is written; it is read again when the replies change.
    const replyCount = activity.replies.length;
    useEffect(() => {
        deviceService.memory().then(setMemory).catch(() => {});
        if (replyCount === 0) deviceService.usage(span).then(setUsage).catch(() => {});
    }, [replyCount]); // eslint-disable-line react-hooks/exhaustive-deps

    const running = projects.filter((entry) => entry.running);
    const replies = activity.replies.filter((reply) => !running.some((entry) => reply.path === `/arena?project=${entry.id}`));
    const busy = replies.length + activity.downloads.length + running.length;
    const computers = useMemo(() => [...(memory?.computers || [])].sort((a, b) => (b.id === here) - (a.id === here) || b.online - a.online), [memory, here]);
    const online = memory?.online || [];
    const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    // Where a reply is being written: the computer or online service whose model is answering that chat.
    const whereOf = (reply) => {
        const holds = (one) => (one.models || []).some((model) => model.chat?.id === reply.chatId);
        const computer = (memory?.computers || []).find(holds);
        const service = online.find(holds);
        return computer ? computer.name : service ? `${service.name} (online)` : null;
    };
    const openComputer = (id) => {
        deviceService.choose?.(id);
        navigate('/models');
    };

    const runningNow = (
        <>
            <Heading title="Running now">
                {busy > 0 && <Badge size="xs" color="primary">{busy}</Badge>}
            </Heading>
            {busy === 0 && <Line icon="FiMoon" title="Nothing is running" note="Replies being written, Arena runs and downloads show here." />}
            {running.map((entry) => (
                <Line
                    key={entry.id}
                    icon="FiGitMerge"
                    title={entry.name}
                    note={[`Arena run${entry.run ? ` ${entry.run.number}` : ''}`, entry.running === 'stopping' ? 'stopping' : entry.running === 'answering' ? 'writing the final answer' : null, entry.run ? `${entry.run.done} of ${entry.run.of} steps done` : null, entry.run?.working?.length ? `now: ${entry.run.working.join(', ')}` : null].filter(Boolean).join(' · ')}
                    onClick={() => navigate(`/arena?project=${entry.id}`)}
                >
                    {entry.run && entry.running === 'running' && <Button size="xs" color="error" onClick={(event) => { event.stopPropagation(); arenaService.stop(entry.run.id).then(load).catch(() => {}); }}>Stop</Button>}
                </Line>
            ))}
            {replies.map((reply) => (
                <Line key={reply.chatId} icon="FiEdit3" title={reply.title} note={`${reply.model} is replying${whereOf(reply) ? ` on ${whereOf(reply)}` : ''}${reply.waiting ? `, ${reply.waiting} more waiting` : ''}`} onClick={() => navigate(reply.path || `/chat/${reply.chatId}`)}>
                    <Button size="xs" color="error" onClick={(event) => { event.stopPropagation(); activity.stopReply(reply.chatId); }}>Stop</Button>
                </Line>
            ))}
            {activity.downloads.map((job) => (
                <Container key={job.id} layout="flex-column" gap="xs" padding="none" width="100%">
                    <Line icon="FiDownload" title={job.model} note={job.status === 'queued' ? 'Waiting to download' : `Downloading, ${job.percent}%`} onClick={() => navigate('/models')}>
                        {activity.canManage && <Button size="xs" variant="ghost" onClick={(event) => { event.stopPropagation(); activity.cancelDownload(job.id); }}>Cancel</Button>}
                    </Line>
                    <Meter value={job.percent} max={100} note={false} />
                </Container>
            ))}
        </>
    );

    return (
        <Page
            title={`${greeting()}, ${user?.firstName || user?.username || 'there'}`}
            lead={today}
            gap="xl"
            actions={(
                <Container layout="flex" align="center" gap="sm" padding="none" wrap={false}>
                    <Button size="sm" onClick={() => navigate('/models')}><Icon name="FiBox" />Models</Button>
                    <Button size="sm" color="secondary" variant="solid" onClick={() => navigate('/chat')}><Icon name="FiPlus" />New chat</Button>
                </Container>
            )}
        >
            <Container as="section" layout="flex-column" gap="md" padding="none" width="100%">
                <Heading title="Your computers" lead={here ? 'This computer first, then the others on your account.' : 'Every computer with the desktop app on your account.'}>
                    <Button size="xs" variant="ghost" onClick={() => navigate('/devices')}>Devices<Icon name="FiArrowRight" /></Button>
                </Heading>
                {memory === null && <Typography size="xs" color="muted">Asking your computers…</Typography>}
                {memory && computers.length === 0 && (
                    <Line icon="FiDownload" title="No computers yet" note="Install the desktop app on a computer to link it to your account." onClick={() => navigate('/devices')} />
                )}
                <Container layout="grid" columns="auto-lg" gap="md" padding="none" width="100%" align="stretch">
                    {computers.map((computer) => (
                        <ComputerCard key={computer.id} computer={computer} device={devices.find((one) => one.id === computer.id)} here={computer.id === here} onOpen={() => openComputer(computer.id)} />
                    ))}
                    {online.map((service) => <OnlineCard key={service.id} service={service} />)}
                    {computers.length + online.length === 1 && <Card layout="flex-column" gap="sm" padding="lg" width="100%" minWidth="0" hover={false}>{runningNow}</Card>}
                </Container>
            </Container>

            {computers.length + online.length !== 1 && <Container as="section" layout="flex-column" gap="sm" padding="none" width="100%">{runningNow}</Container>}

            <Usage usage={usage} span={span} onSpan={setSpan} />

            <Container layout="grid" columns="auto-lg" gap="xl" align="start" padding="none" width="100%">
                <Container as="section" layout="flex-column" gap="sm" padding="none" width="100%" minWidth="0">
                    <Heading title="Recent chats">
                        <Button size="xs" variant="ghost" onClick={() => navigate('/chat')}>Open Chat<Icon name="FiArrowRight" /></Button>
                    </Heading>
                    {chats === null && <Typography size="xs" color="muted">Loading your chats…</Typography>}
                    {chats?.length === 0 && (
                        <Line icon="FiMessageSquare" title="No chats yet" note="Start one and it will be listed here.">
                            <Button size="xs" onClick={() => navigate('/chat')}>Start a chat</Button>
                        </Line>
                    )}
                    {chats?.slice(0, 6).map((chat) => (
                        <Line key={chat.id} icon="FiMessageSquare" title={chat.title} note={[chat.model, ago(chat.updatedAt)].filter(Boolean).join(' · ')} onClick={() => navigate(`/chat/${chat.id}`)}>
                            {activity.replies.some((reply) => reply.chatId === chat.id) && <Badge size="xs" color="primary">Replying</Badge>}
                        </Line>
                    ))}
                </Container>

                <Container as="section" layout="flex-column" gap="sm" padding="none" width="100%" minWidth="0">
                    <Heading title="Arena projects">
                        <Button size="xs" variant="ghost" onClick={() => navigate('/arena')}>Open Arena<Icon name="FiArrowRight" /></Button>
                    </Heading>
                    {projects.length === 0 && <Line icon="FiGitMerge" title="No projects yet" note="Plan steps for several models to work through together." onClick={() => navigate('/arena')} />}
                    {projects.slice(0, 5).map((project) => (
                        <Line key={project.id} icon="FiGitMerge" title={project.name} note={[project.running ? 'Running' : project.phase, project.updatedAt ? ago(project.updatedAt) : null].filter(Boolean).join(' · ')} onClick={() => navigate(`/arena?project=${project.id}`)} />
                    ))}
                </Container>

                <Container layout="flex-column" gap="xl" padding="none" width="100%" minWidth="0">
                    <NotificationsCard />
                    <ConnectionsCard />
                    <Container as="section" layout="flex-column" gap="sm" padding="none" width="100%">
                        <Heading title="Things to try" />
                        {devices.length > 0 && devices.every((device) => !device.ollama?.chatCount) && <Line icon="FiDownload" title="Download your first model" note="Pick one that fits your computer." onClick={() => navigate('/models')} />}
                        <Line icon="FiPaperclip" title="Ask about a document" note="Attach a PDF, Word file or spreadsheet in Chat." onClick={() => navigate('/chat')} />
                        <Line icon="FiFolder" title="Search your own folders" note="The desktop app searches folders you choose, for free." onClick={() => navigate('/tools')} />
                        <Line icon="FiBookOpen" title="Turn on skills" note="Documents, 3D parts, figures and more, in any chat." onClick={() => navigate('/tools')} />
                        <Line icon="FiAward" title="Teach a model from a book" note="The Training Lab, on the Models page." onClick={() => navigate('/models')} />
                        <Line icon="FiLayers" title="Pool your computers" note="Run a model larger than any one of them." onClick={() => navigate('/devices')} />
                    </Container>
                </Container>
            </Container>
        </Page>
    );
};

export default DashboardPage;
