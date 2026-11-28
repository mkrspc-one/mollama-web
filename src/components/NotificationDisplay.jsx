import React, { useEffect, useRef, useState } from 'react';
import { useNotification } from '@contexts/NotificationContext';
import { useTheme } from '@contexts/ThemeContext';
import { Button, ButtonGroup, Card, Container, Icon, Typography } from './Components';
import { EffectsLayer } from './Effects';

const LEAVE_MS = 240;

/**
 * NotificationDisplay - Component to display notifications from NotificationContext
 *
 * Features:
 * - Auto-positioning notification toast
 * - Different types: success, error, warning, info
 * - Auto-dismiss after duration
 * - Manual dismiss capability
 * - Theme-aware styling
 */
export const NotificationDisplay = ({
                                        position = 'top-right',
                                        className = '',
                                        ...props
                                    }) => {
    const {notifications, removeNotification} = useNotification();

    // A dismissed toast stays a moment so its exit can be drawn (styles/Effects.css), then it is dropped.
    const [shown, setShown] = useState([]);
    useEffect(() => {
        const live = new Map((notifications || []).map((item) => [item.id, item]));
        setShown((held) => [
            ...held.map((item) => live.get(item.id) || {...item, leaving: true}),
            ...[...live.values()].filter((item) => !held.some((old) => old.id === item.id))
        ]);
        const timer = setTimeout(() => setShown((held) => held.filter((item) => !item.leaving)), LEAVE_MS);
        return () => clearTimeout(timer);
    }, [notifications]);

    // With the swipe effect on, a toast dragged far enough sideways is dismissed.
    const {fx} = useTheme();
    const held = useRef(null);
    const swipe = (id) => (fx.toastSwipe ? {
        onPointerDown: (event) => {
            if (event.target.closest('button')) return;
            held.current = {id, from: event.clientX, item: event.currentTarget};
            event.currentTarget.setPointerCapture?.(event.pointerId);
            event.currentTarget.classList.add('notification-held');
        },
        onPointerMove: (event) => {
            const drag = held.current;
            if (!drag || drag.id !== id) return;
            const moved = event.clientX - drag.from;
            drag.item.style.translate = `${moved}px 0`;
            drag.item.style.opacity = String(Math.max(0.25, 1 - Math.abs(moved) / 260));
        },
        onPointerUp: (event) => {
            const drag = held.current;
            if (!drag || drag.id !== id) return;
            held.current = null;
            const moved = event.clientX - drag.from;
            drag.item.classList.remove('notification-held');
            drag.item.style.opacity = '';
            if (Math.abs(moved) > 90) {
                drag.item.style.translate = `${Math.sign(moved) * 120}% 0`;
                removeNotification(id);
            } else {
                drag.item.style.translate = '';
            }
        },
        onPointerCancel: () => {
            const drag = held.current;
            if (!drag) return;
            held.current = null;
            drag.item.classList.remove('notification-held');
            drag.item.style.translate = '';
            drag.item.style.opacity = '';
        }
    } : {});

    if (shown.length === 0) {
        return <EffectsLayer />;
    }

    const getPositionStyles = () => {
        const baseStyles = {
            position: 'fixed',
            zIndex: 999999, // Above everything else
            pointerEvents: 'none' // Allow clicks through container
        };

        switch (position) {
            case 'top-left':
                return {...baseStyles, top: 16, left: 16};
            case 'top-center':
                return {...baseStyles, top: 16, left: '50%', transform: 'translateX(-50%)'};
            case 'top-right':
                return {...baseStyles, top: 16, right: 16};
            case 'bottom-left':
                return {...baseStyles, bottom: 16, left: 16};
            case 'bottom-center':
                return {...baseStyles, bottom: 16, left: '50%', transform: 'translateX(-50%)'};
            case 'bottom-right':
                return {...baseStyles, bottom: 16, right: 16};
            default:
                return {...baseStyles, top: 16, right: 16};
        }
    };

    const getNotificationIcon = (type) => {
        switch (type) {
            case 'success':
                return 'FiCheckCircle';
            case 'error':
                return 'FiXCircle';
            case 'warning':
                return 'FiAlertTriangle';
            case 'info':
                return 'FiInfo';
            default:
                return 'FiBell';
        }
    };

    const getNotificationVariant = (type) => {
        switch (type) {
            case 'success':
                return 'success';
            case 'error':
                return 'error';
            case 'warning':
                return 'warning';
            case 'info':
                return 'info';
            default:
                return 'primary';
        }
    };

    return (
        <>
        <EffectsLayer />
        <div
            className={`notification-display ${className}`}
            style={getPositionStyles()}
            {...props}
        >
            <Container layout="flex-column" gap="none">
                {shown.map((notification) => (
                    <div key={notification.id} className={`notification-item ${notification.leaving ? 'notification-leaving' : ''}`} {...swipe(notification.id)}>
                    <div className="notification-fold">
                    <Card
                        className={`notification notification-${notification.type}`}
                        padding="md"
                        style={{
                            pointerEvents: 'all', // Re-enable clicks for individual notifications
                            minWidth: '300px',
                            maxWidth: '500px',
                            animation: 'slideIn 0.3s ease-out',
                            border: `1px solid var(--${getNotificationVariant(notification.type)}-color)`,
                            backgroundColor: `var(--${getNotificationVariant(notification.type)}-color-10, var(--surface-color))`,
                        }}
                    >
                        <Container layout="flex" gap="sm" align="center">
                            <Icon
                                name={getNotificationIcon(notification.type)}
                                size="md"
                                variant={getNotificationVariant(notification.type)}
                            />

                            <Container layout="flex-column" gap="xs" flexFill>
                                {notification.title && (
                                    <Typography
                                        as="h4"
                                        size="sm"
                                        weight="semibold"
                                        color={getNotificationVariant(notification.type)}
                                    >
                                        {notification.title}
                                    </Typography>
                                )}

                                <Typography
                                    as="p"
                                    size="sm"
                                >
                                    {notification.message}
                                </Typography>

                                {notification.actions?.length > 0 && (
                                    <ButtonGroup size="xs" selectable={false} wrap={false} justify="start" marginTop="xs">
                                        {notification.actions.map((action, index) => (
                                            <Button
                                                key={action.label}
                                                color={action.color || (index === 0 ? 'primary' : 'secondary')}
                                                onClick={() => {
                                                    removeNotification(notification.id);
                                                    action.onClick?.();
                                                }}
                                            >
                                                {action.label}
                                            </Button>
                                        ))}
                                    </ButtonGroup>
                                )}
                            </Container>

                            {!(notification.actions?.length > 0) && <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removeNotification(notification.id)}
                                style={{
                                    flexShrink: 0,
                                    padding: '4px',
                                    minWidth: 'unset',
                                    width: '24px',
                                    height: '24px'
                                }}
                                aria-label="Close notification"
                            >
                                <Icon name="FiX" size="xs"/>
                            </Button>}
                        </Container>
                        {notification.duration !== 0 && !(notification.actions?.length > 0) && (
                            <span className="notification-bar" style={{animationDuration: `${notification.duration || 5000}ms`}} />
                        )}
                    </Card>
                    </div>
                    </div>
                ))}
            </Container>

            <style jsx="true">{`
                @keyframes slideIn {
                    from {
                        opacity: 0;
                        transform: translateX(${position.includes('right') ? '100%' : position.includes('left') ? '-100%' : '0'});
                    }
                    to {
                        opacity: 1;
                        transform: translateX(0);
                    }
                }
                
                .notification {
                    box-shadow: var(--shadow-lg);
                    border-radius: var(--border-radius-md);
                    backdrop-filter: blur(8px);
                }
                
                .notification:hover {
                    transform: translateY(-1px);
                    box-shadow: var(--shadow-xl);
                    transition: all 0.2s ease;
                }
            `}</style>
        </div>
        </>
    );
};

export default NotificationDisplay;
