import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@contexts/AuthContext';
import { useNotification } from '@contexts/NotificationContext';
import { deviceService, useDeviceLink } from '../client/ai.client';

const RECHECK_MS = 30000;
const RECHECK_PROBLEM_MS = 5000;

export const OllamaWatcher = () => {
    const { user } = useAuth();
    const { warning, success } = useNotification();
    const [problem, setProblem] = useState(null);
    useDeviceLink();

    const lastState = useRef(null);

    const check = useCallback(async () => {
        let found = null;
        try {
            // Whether a computer is connected is never announced: a chat says so itself when it needs one. This only
            // notices that a computer came or went, so the pages can read their lists again.
            const status = await deviceService.getSetupStatus();
            const account = status.account || status.ollama;
            found = account?.available ? null : { quiet: true };
        } catch (error) {
            const data = error?.response?.data;
            if (data?.code === 'DATABASE_DOWN') {
                found = { message: data.message, action: data.action };
            } else if (!error?.response) {
                found = {
                    message: 'Mollama is not answering.',
                    action: 'Check that its server is running and that this device is online.'
                };
            }
        } finally {
            setProblem(found);
            const state = found ? found.message || 'down' : 'up';
            if (lastState.current !== state) {
                // Only the server or its database being down is worth a word; a computer that is not connected is not.
                if (found && !found.quiet) {
                    warning(`${found.message} ${found.action || ''}`, { duration: 10000 });
                } else if (!found && lastState.current !== null && lastState.current !== 'down') {
                    success('Mollama is answering again.');
                }
                if (lastState.current !== null) window.dispatchEvent(new CustomEvent('ollama-availability-changed'));
            }
            lastState.current = state;
        }
    }, [warning, success]);

    useEffect(() => {
        if (!user) {
            setProblem(null);
            lastState.current = null;
            return undefined;
        }
        check();
        window.addEventListener('ollama-status-changed', check);
        window.addEventListener('online', check);
        window.addEventListener('offline', check);
        return () => {
            window.removeEventListener('ollama-status-changed', check);
            window.removeEventListener('online', check);
            window.removeEventListener('offline', check);
        };
    }, [user, check]);

    const showing = Boolean(problem);
    useEffect(() => {
        if (!user) return undefined;
        const timer = setInterval(check, showing ? RECHECK_PROBLEM_MS : RECHECK_MS);
        return () => clearInterval(timer);
    }, [user, check, showing]);

    return null;
};

export default OllamaWatcher;
