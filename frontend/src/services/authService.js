import api from '../api/axios';

let user = null;

async function authenticate(path, data) {
    const response = await api.post(path, data);
    user = response.data;
    return user;
}

api.interceptors.response.use(response => response, error => {
    if (error.response?.status === 401 && user) {
        user = null;
        window.location.reload();
    }
    return Promise.reject(error);
});

export default {
    register: data => authenticate('/auth/register', data),
    login: data => authenticate('/auth/login', data),
    async restore() {
        const response = await api.get('/auth/me', { timeout: 10000 });
        user = response.data;
    },
    async logout() {
        await api.post('/auth/logout');
        user = null;
        sessionStorage.removeItem('chatWith');
    },
    getCurrentUser: () => user,
};
