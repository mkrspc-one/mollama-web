import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@contexts/AuthContext';
import { useNotification } from '@contexts/NotificationContext';
import { appService } from '@/client/app.client';
import Badge from './Badge';
import Button from './Button';
import Card from './Card';
import Container from './Container';
import Icon from './Icon';
import Typography from './Typography';

// Where a notice points: the page it names, which is only ever a page of this app, or the Models page for a download.
const whereOf = (notice) => {
    if (typeof notice.path === 'string' && /^\/(?!\/)/.test(notice.path)) return notice.path;
    // A request to connect, or its acceptance, opens the People part of Sharing.
    if (String(notice.type || '').startsWith('connection:')) return '/devices?view=sharing';
    return String(notice.type || '').startsWith('download:') ? '/models' : null;
};

/**
 * The only place notices about what the server did are raised: every one comes
 * from a WebSocket event, so the same thing can never be announced twice.
 */
const AppNotifications = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { success, info, warning, error } = useNotification();
    const userId = user?.id || user?._id;

    useEffect(() => {
        if (!userId) {
            appService.disconnectNotifications();
            return undefined;
        }
        const show = { success, info, warning, error };
        return appService.onNotification('*', (data = {}) => {
            if (!data.message) return;
            // Nothing is said about the page the person is looking at, query and all (an Arena project is /arena?project=...).
            if (data.path && [window.location.pathname, window.location.pathname + window.location.search].includes(data.path)) return;
            // A notice about a page of the app (a chat whose reply is ready, a finished download) opens it from the notice itself.
            const where = whereOf(data);
            (show[data.level] || info)(data.message, {
                ...(data.title ? { title: data.title } : {}),
                ...(where ? { timed: true, actions: [{ label: 'Open', onClick: () => navigate(where) }, { label: 'Dismiss', color: 'secondary' }] } : {})
            });
        });
    }, [userId, success, info, warning, error, navigate]);

    return null;
};


const LEVEL_ICONS = {
    success: ['FiCheckCircle', 'success'],
    info: ['FiInfo', 'primary'],
    warning: ['FiAlertTriangle', 'warning'],
    error: ['FiXCircle', 'error']
};

const timeAgo = (date) => {
    const minutes = Math.round((Date.now() - new Date(date).getTime()) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
    return `${Math.round(minutes / 1440)} d ago`;
};

/**
 * Dashboard card for the notices the server kept. The card shows a summary;
 * its Genie shows every notice with the actions to mark them read or delete them.
 * subscribe(callback) should call back when a new notice arrives and return a cleanup function.
 */
export const NotificationsCard = ({ subscribe = null }) => {
    const navigate = useNavigate();
    const [list, setList] = useState(null);
    const [unread, setUnread] = useState(0);
    const subscribeRef = useRef(subscribe);
    subscribeRef.current = subscribe;

    const load = useCallback(async () => {
        try {
            const result = await appService.getNotifications();
            setList(result.notifications || []);
            setUnread(result.unread || 0);
        } catch {
            setList((now) => now || []);
        }
    }, []);

    useEffect(() => {
        load();
        const later = () => setTimeout(load, 500);
        const stop = subscribeRef.current ? subscribeRef.current(later) : appService.onNotification?.('*', later);
        window.addEventListener('focus', load);
        return () => {
            if (typeof stop === 'function') stop();
            window.removeEventListener('focus', load);
        };
    }, [load]);

    const act = (work) => work.then(load).catch(load);
    const notices = list || [];

    const details = (
        <Container layout="flex-column" gap="sm" padding="md" width="380px" maxWidth="90vw" backgroundColor="background">
            <Container layout="flex" align="center" justify="between" gap="sm" padding="none" width="100%">
                <Typography as="h2" size="md" weight="semibold" font="secondary">Notifications</Typography>
                <Container layout="flex" gap="xs" padding="none" wrap={false}>
                    <Button size="sm" disabled={unread === 0} onClick={() => act(appService.markNotificationsRead())}>
                        <Icon name="FiCheck" />Mark all read
                    </Button>
                    <Button size="sm" color="error" disabled={notices.length === 0} onClick={() => act(appService.clearNotifications())}>
                        <Icon name="FiTrash2" />Delete all
                    </Button>
                </Container>
            </Container>
            {notices.length === 0 && <Typography size="xxs" color="muted">Nothing here. Notices you miss while you are away are kept for 30 days.</Typography>}
            <Container layout="flex-column" gap="xs" padding="none" width="100%" maxHeight="50vh" overflow="auto" wrap={false}>
                {notices.map((notice) => {
                    const [icon, color] = LEVEL_ICONS[notice.level] || LEVEL_ICONS.info;
                    return (
                        <Container key={notice.id} layout="flex" align="start" gap="sm" padding="xs" width="100%" wrap={false} backgroundColor={notice.read ? 'transparent' : 'surface'}>
                            <Icon name={icon} size="xs" color={color} />
                            <Container layout="flex-column" gap="none" padding="none" flexFill minWidth="0">
                                {notice.title && <Typography size="xs" weight="semibold">{notice.title}</Typography>}
                                <Typography size="xs">{notice.message}</Typography>
                                <Typography size="xxs" color="muted">{new Date(notice.createdAt).toLocaleString()}{notice.read ? '' : ' · not read'}</Typography>
                            </Container>
                            {whereOf(notice) && (
                                <Button size="xxs" variant="ghost" title="Open what this is about" aria-label={`Open: ${notice.message}`} onClick={() => { if (!notice.read) act(appService.markNotificationsRead(notice.id)); navigate(whereOf(notice)); }}>
                                    <Icon name="FiArrowRight" />Open
                                </Button>
                            )}
                            {!notice.read && (
                                <Button size="xxs" variant="ghost" title="Mark as read" aria-label="Mark as read" onClick={() => act(appService.markNotificationsRead(notice.id))}>
                                    <Icon name="FiCheck" />
                                </Button>
                            )}
                            <Button size="xxs" variant="ghost" color="error" title="Delete" aria-label="Delete" onClick={() => act(appService.clearNotifications(notice.id))}>
                                <Icon name="FiTrash2" />
                            </Button>
                        </Container>
                    );
                })}
            </Container>
        </Container>
    );

    return (
        <Card layout="flex-column" gap="xs" padding="md" width="100%" minWidth="0" genie={{ content: details, trigger: 'click', padding: 'none', backgroundColor: 'background' }} role="button" tabIndex={0} aria-label="Notifications">
            <Container layout="flex" justify="between" align="center" gap="sm" padding="none" width="100%" wrap={false}>
                <Container layout="flex" align="center" gap="xs" padding="none" wrap={false}>
                    <Icon name="FiBell" size="xs" />
                    <Typography as="h2" size="sm" weight="semibold">Notifications</Typography>
                    {unread > 0 && <Badge size="xs" color="primary">{unread} new</Badge>}
                </Container>
                <Typography size="xxs" color="muted">{notices.length > 0 ? `${notices.length} kept · open to manage` : ''}</Typography>
            </Container>
            {list === null && <Typography size="xxs" color="muted">Loading…</Typography>}
            {list !== null && notices.length === 0 && <Typography size="xxs" color="muted">Nothing new. Notices you miss while you are away are kept here.</Typography>}
            {notices.slice(0, 3).map((notice) => {
                const [icon, color] = LEVEL_ICONS[notice.level] || LEVEL_ICONS.info;
                return (
                    <Container key={notice.id} layout="flex" align="center" gap="sm" padding="none" width="100%" wrap={false}>
                        <Icon name={icon} size="xs" color={color} />
                        <Container padding="none" flexFill minWidth="0">
                            <Typography size="xs" weight={notice.read ? 'normal' : 'semibold'} truncate>{notice.message}</Typography>
                        </Container>
                        <Typography size="xxs" color="muted">{timeAgo(notice.createdAt)}</Typography>
                    </Container>
                );
            })}
        </Card>
    );
};

/**
 * Notices inside the navigation menu: the newest few, with Mark read and Clear all.
 * Clear all also dismisses the notices showing on screen.
 */
export const NotificationsMenu = () => {
    const { user } = useAuth();
    const { notifications: showing = [], clearAllNotifications } = useNotification();
    const navigate = useNavigate();
    const [list, setList] = useState(null);
    const [unread, setUnread] = useState(0);
    const userId = user?.id || user?._id;

    const load = useCallback(async () => {
        try {
            const result = await appService.getNotifications();
            setList(result.notifications || []);
            setUnread(result.unread || 0);
        } catch {
            setList((now) => now || []);
        }
    }, []);

    useEffect(() => {
        if (userId) load();
    }, [userId, load]);

    const notices = list || [];
    if (!userId || (notices.length === 0 && showing.length === 0)) return null;
    const act = (work) => work.then(load).catch(load);

    return (
        <Container layout="flex-column" gap="xs" width="100%">
            <Container layout="flex" justify="between" align="center" gap="sm" padding="none" width="100%" wrap={false}>
                <Container layout="flex" align="center" gap="xs" padding="none" wrap={false}>
                    <Typography as="p" size="xxs" color="muted">Notifications</Typography>
                    {unread > 0 && <Badge size="xs" color="primary">{unread} new</Badge>}
                </Container>
                <Container layout="flex" gap="xs" padding="none" wrap={false}>
                    <Button size="xxs" variant="ghost" disabled={unread === 0} onClick={() => act(appService.markNotificationsRead())}>
                        <Icon name="FiCheck" />Mark read
                    </Button>
                    <Button size="xxs" variant="ghost" color="error" disabled={notices.length === 0 && showing.length === 0} onClick={() => { clearAllNotifications(); act(appService.clearNotifications()); }}>
                        <Icon name="FiTrash2" />Clear all
                    </Button>
                </Container>
            </Container>
            {notices.slice(0, 3).map((notice) => {
                const [icon, color] = LEVEL_ICONS[notice.level] || LEVEL_ICONS.info;
                return (
                    <Container key={notice.id} layout="flex" align="center" gap="sm" padding="none" width="100%" wrap={false}>
                        <Icon name={icon} size="xs" color={color} />
                        <Container padding="none" flexFill minWidth="0">
                            <Typography size="xs" weight={notice.read ? 'normal' : 'semibold'} truncate>{notice.message}</Typography>
                        </Container>
                        {whereOf(notice) && (
                            <Button size="xxs" variant="ghost" title="Open what this is about" aria-label={`Open: ${notice.message}`} onClick={() => { if (!notice.read) act(appService.markNotificationsRead(notice.id)); navigate(whereOf(notice)); }}>
                                <Icon name="FiArrowRight" />Open
                            </Button>
                        )}
                        <Button size="xxs" variant="ghost" color="error" title="Clear" aria-label="Clear" onClick={() => act(appService.clearNotifications(notice.id))}>
                            <Icon name="FiX" />
                        </Button>
                    </Container>
                );
            })}
            {notices.length > 3 && (
                <Button size="xs" variant="ghost" align="start" width="100%" title="See every notification on the dashboard" onClick={() => navigate('/dashboard')}>
                    {notices.length - 3} more on the dashboard<Icon name="FiArrowRight" />
                </Button>
            )}
        </Container>
    );
};

export default AppNotifications;
