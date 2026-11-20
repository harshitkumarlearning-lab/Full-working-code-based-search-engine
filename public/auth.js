const authErrorBox = document.getElementById('authErrorBox');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const showLoginBtn = document.getElementById('showLoginBtn');
const showRegisterBtn = document.getElementById('showRegisterBtn');

// If already signed in, go straight to dashboard.html
(async () => {
    try {
        const res = await fetch('/api/auth/me');
        const data = await res.json();
        if (res.ok && data.authenticated) {
            window.location.href = '/dashboard.html';
        }
    } catch {}
})();

showLoginBtn.addEventListener('click', () => {
    authErrorBox.classList.add('hidden');
    showLoginBtn.classList.add('active');
    showRegisterBtn.classList.remove('active');
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
});

showRegisterBtn.addEventListener('click', () => {
    authErrorBox.classList.add('hidden');
    showRegisterBtn.classList.add('active');
    showLoginBtn.classList.remove('active');
    registerForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
});

document.getElementById('regPassword').addEventListener('input', (e) => {
    const val = e.target.value;
    const hint = document.getElementById('pwdStrengthText');
    const strong = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_\-+=]).{8,64}$/.test(val);
    hint.textContent = strong
        ? '✅ Strong password ready.'
        : '⚠️ Needs 8+ chars, uppercase, lowercase, number, and symbol (@#$%).';
    hint.style.color = strong ? '#166534' : '#be123c';
});

loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    authErrorBox.classList.add('hidden');

    const identifier = document.getElementById('loginIdentifier').value.trim();
    const password = document.getElementById('loginPassword').value;

    try {
        const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Login failed.');

        // Redirect to next page
        window.location.href = '/dashboard.html';
    } catch (err) {
        authErrorBox.textContent = err.message;
        authErrorBox.classList.remove('hidden');
    }
});

registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    authErrorBox.classList.add('hidden');

    const payload = {
        name: document.getElementById('regName').value.trim(),
        phone: document.getElementById('regPhone').value.trim(),
        email: document.getElementById('regEmail').value.trim(),
        organization: document.getElementById('regOrg').value.trim(),
        password: document.getElementById('regPassword').value
    };

    try {
        const res = await fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Registration failed.');

        // Redirect to next page
        window.location.href = '/dashboard.html';
    } catch (err) {
        authErrorBox.textContent = err.message;
        authErrorBox.classList.remove('hidden');
    }
});