import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Container, Card, Typography, Button, Badge, Icon, Input, Divider } from './Components';
import { useNotification } from '@contexts/NotificationContext';
import { useAuth } from '@contexts/AuthContext';
import { userService } from '../client/user.client';
import { appService } from '../client/app.client';

// Connections between accounts: one person asks, the other accepts. The card can stand on any page (a dashboard, a
// settings page, beside whatever is shared with connections), and every copy shows the same thing: each loads the
// person's connections and follows the notices about them.
const NONE = { connected: [], asking: [], asked: [] };
const said = (error, fallback) => error?.response?.data?.message || error?.message || fallback;
const nameOf = (person) => person.username || [person.firstName, person.lastName].filter(Boolean).join(' ') || 'Someone';
const idOf = (person) => person._id || person.id;

export const useConnections = () => {
    const { user } = useAuth();
    const me = user?.id || user?._id;
    const [people, setPeople] = useState(NONE);
    const load = useCallback(() => {
        if (!me) return setPeople(NONE);
        return userService.connections(me).then(setPeople, () => {});
    }, [me]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => {
        const stops = ['connection:asked', 'connection:accepted', 'connection:changed'].map((type) => appService.onNotification(type, load));
        return () => stops.forEach((stop) => stop?.());
    }, [load]);
    return { ...people, reload: load };
};

// One copy of the list for a page that shows the card and also needs the list itself.
const Shared = createContext(null);
export const ConnectionsProvider = ({ children }) => <Shared.Provider value={useConnections()}>{children}</Shared.Provider>;
export const useSharedConnections = () => useContext(Shared);

const ConnectionsCard = ({ note = 'Ask someone by username; they accept from their own Connections.', onChanged = null }) => {
    const { success, error: notifyError, confirm } = useNotification();
    const shared = useContext(Shared);
    const own = useConnections();
    const people = shared || own;
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);

    const act = async (work, done, failed) => {
        setBusy(true);
        try {
            await work();
            if (done) success(done);
            await people.reload();
            onChanged?.();
        } catch (error) {
            notifyError(said(error, failed));
        } finally {
            setBusy(false);
        }
    };
    const ask = () => {
        const typed = name.trim();
        if (!typed) return;
        act(async () => {
            const found = await userService.findPerson(typed);
            if (!found) throw new Error(`Nobody here is called ${typed}. Check the username with them.`);
            await userService.askToConnect(found.id || found._id);
            setName('');
        }, `${typed} has been asked to connect.`, 'The request could not be sent.');
    };
    const end = async (person, asked) => {
        if (!asked && !(await confirm(`End your connection with ${nameOf(person)}? What you share with each other stops being shared.`, { confirmLabel: 'End it', color: 'error' }))) return;
        act(() => userService.removeConnection(idOf(person)), null, 'That could not be changed.');
    };
    const row = (person, actions, line = null) => (
        <Container key={idOf(person)} layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%" wrap={false}>
            <Container layout="flex-column" gap="none" padding="none" minWidth="0">
                <Typography size="xs" truncate>{nameOf(person)}</Typography>
                {line && <Typography size="xxs" color="muted">{line}</Typography>}
            </Container>
            <Container layout="flex" align="center" gap="xs" padding="none" wrap={false}>{actions}</Container>
        </Container>
    );

    return (
        <Card layout="flex-column" gap="sm" padding="lg" width="100%" minWidth="0" hover={false}>
            <Container layout="flex" align="center" gap="sm" padding="none" width="100%">
                <Typography as="h3" size="sm" weight="semibold">Connections</Typography>
                <Badge size="xs" color={people.connected.length > 0 ? 'primary' : 'default'}>{people.connected.length} connected</Badge>
                {people.asking.length > 0 && <Badge size="xs" color="warning">{people.asking.length} waiting for you</Badge>}
            </Container>
            {note && <Typography size="xxs" color="muted">{note}</Typography>}
            {people.asking.map((person) => row(person, [
                <Button key="yes" size="xs" color="primary" variant="solid" disabled={busy} onClick={() => act(() => userService.answerConnection(idOf(person), 'accept'), `You are now connected with ${nameOf(person)}.`, 'That could not be accepted.')}>Accept</Button>,
                <Button key="no" size="xs" variant="ghost" color="error" disabled={busy} onClick={() => act(() => userService.answerConnection(idOf(person), 'reject'), null, 'That could not be declined.')}>Decline</Button>
            ], 'Wants to connect with you'))}
            {people.connected.map((person) => row(person, [
                <Button key="end" size="xs" variant="ghost" color="error" disabled={busy} onClick={() => end(person, false)}><Icon name="FiUserMinus" />Remove</Button>
            ]))}
            {people.asked.map((person) => row(person, [
                <Button key="cancel" size="xs" variant="ghost" disabled={busy} onClick={() => end(person, true)}>Cancel</Button>
            ], 'Asked, not accepted yet'))}
            <Divider />
            <Container layout="flex" align="end" gap="xs" padding="none" width="100%" wrap={false}>
                <Input size="sm" label="Username" value={name} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && ask()} width="100%" />
                <Button size="sm" onClick={ask} disabled={busy || !name.trim()}><Icon name="FiUserPlus" />Ask to connect</Button>
            </Container>
        </Card>
    );
};

export default ConnectionsCard;
