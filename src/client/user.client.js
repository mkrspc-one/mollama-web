/**
 * Direct HTTP calls to server user endpoints
 */

import { sharedAPI as api } from './app.client.js';

export const userService = {
    async getProfile() {
        return await api.get('/auth/me'); // Profile is handled by auth endpoint
    },

    async updateProfile(profileData) {
        // Get current user ID first, then update via users/:id
        const profile = await this.getProfile();
        const user = profile?.data?.user || profile?.user || {};
        return await api.put(`/users/${user._id || user.id}`, profileData);
    },

    async changePassword(userId, currentPassword, newPassword) {
        return await api.put(`/users/${userId}/password`, { currentPassword, newPassword });
    },

    async getUsers(params = {}) {
        return await api.get('/users', { params });
    },

    async getPublicUsers(params = {}) {
        return await api.get('/users/public', { params });
    },

    // Connections between accounts: one person asks, the other accepts.
    async connections(me) {
        const [connected, asking, asked] = await Promise.all([
            api.get(`/users/${me}/connections`, { params: { limit: 100 } }),
            api.get('/users/connections/pending', { params: { limit: 100 } }),
            api.get('/users/connections/sent', { params: { limit: 100 } })
        ]);
        return { connected: connected.data || [], asking: asking.data || [], asked: asked.data || [] };
    },

    async findPerson(name) {
        const typed = String(name).replace(/^@/, '').trim();
        const found = await api.get('/users/public', { params: typed.includes('@') ? { filter_email: typed.toLowerCase() } : { filter_username: typed } });
        return (found.users || [])[0] || null;
    },

    async askToConnect(userId) {
        return await api.post(`/users/${userId}/connect`, {});
    },

    async answerConnection(userId, action) {
        return await api.put(`/users/${userId}/connect`, { action });
    },

    async removeConnection(userId) {
        return await api.delete(`/users/${userId}/connect`);
    },

    async getUserById(userId) {
        return await api.get(`/users/${userId}`);
    },

    async updateUser(userId, userData) {
        return await api.put(`/users/${userId}`, userData);
    },

    async deleteUser(userId) {
        return await api.delete(`/users/${userId}`);
    },

    async getStats(params = {}) {
        return await api.get('/users/stats/overview', { params });
    },

    async getUserStatsByUserId(userId, params = {}) {
        return await api.get(`/users/${userId}/stats`, { params });
    },

    // Role request management (owner only)
    async getRoleRequests(params = {}) {
        return await api.get('/auth/roles/pending-requests', { params });
    },

    async approveRoleRequest(userId, reason = '') {
        return await api.post(`/auth/roles/approve/${userId}`, { reason });
    },

    async rejectRoleRequest(userId, reason = '') {
        return await api.post(`/auth/roles/reject/${userId}`, { reason });
    },

    async createRoleRequest(roleData) {
        return await api.post('/auth/roles/request-elevation', roleData);
    }
};

export default userService;
