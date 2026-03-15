// Base URL for API
const API_URL = `${window.location.origin}/api`;

// Utilities
function showToast(message, type = 'success') {
    // A simple alert for now, could be replaced with Bootstrap Toasts
    alert(message);
}

function getToken() {
    return localStorage.getItem('token');
}

function getRole() {
    return localStorage.getItem('role');
}

function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('role');
    localStorage.removeItem('name');
    window.location.href = '/views/login.html';
}

function checkAuth(allowedRoles) {
    const token = getToken();
    const role = getRole();
    if (!token) {
        window.location.href = '/views/login.html';
        return false;
    }
    if (allowedRoles && !allowedRoles.includes(role)) {
        showToast('Unauthorized access', 'error');
        logout();
        return false;
    }
    return true;
}

// Fetch helper with Auth Header
async function fetchApi(endpoint, options = {}) {
    const token = getToken();
    const headers = {
        'Content-Type': 'application/json',
        ...options.headers
    };
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    const url = `${API_URL}${endpoint}`;
    console.log(`📡 Fetching: ${url}`, options);

    try {
        const response = await fetch(url, {
            ...options,
            headers
        });

        console.log(`⏳ Response status: ${response.status}`);
        
        const data = await response.json();
        if (!response.ok) {
            console.error('❌ API Error:', data);
            throw new Error(data.message || 'Something went wrong');
        }
        return data;
    } catch (error) {
        console.error('🌐 Network/API Error:', error);
        throw error;
    }
}

// Initialize sidebar active link
function initSidebar() {
    const currentPath = window.location.pathname.split('/').pop();
    const links = document.querySelectorAll('.sidebar a');
    links.forEach(link => {
        if (link.getAttribute('href').includes(currentPath)) {
            link.classList.add('active');
        }
    });

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', (e) => {
            e.preventDefault();
            logout();
        });
    }
}
