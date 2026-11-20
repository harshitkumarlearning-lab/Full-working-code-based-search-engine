const dashboardView = document.getElementById('dashboardView');
const navUserName = document.getElementById('navUserName');
const navUserMeta = document.getElementById('navUserMeta');
const adminTabBtn = document.getElementById('adminTabBtn');
const userCountBadge = document.getElementById('userCountBadge');
const adminUsersTableBody = document.getElementById('adminUsersTableBody');

const searchForm = document.getElementById('searchForm');
const dirInput = document.getElementById('dirInput');
const queryInput = document.getElementById('queryInput');
const repoBadge = document.getElementById('repoBadge');
const errorBox = document.getElementById('errorBox');
const successBox = document.getElementById('successBox');

const statFiles = document.getElementById('statFiles');
const statMatches = document.getElementById('statMatches');
const statMode = document.getElementById('statMode');
const statLatency = document.getElementById('statLatency');

const resultsContainer = document.getElementById('resultsContainer');
const emptyStateBox = document.getElementById('emptyStateBox');
const splitWorkspace = document.getElementById('splitWorkspace');
const resultsList = document.getElementById('resultsList');

const previewFileName = document.getElementById('previewFileName');
const previewFilePath = document.getElementById('previewFilePath');
const codeViewer = document.getElementById('codeViewer');
const fullInspectorTitle = document.getElementById('fullInspectorTitle');
const fullInspectorPath = document.getElementById('fullInspectorPath');
const fullCodeViewer = document.getElementById('fullCodeViewer');

const fileUploadInput = document.getElementById('fileUploadInput');
const folderUploadInput = document.getElementById('folderUploadInput');

let currentTerms = [];

// 1. Verify Session on Page Load
(async () => {
    try {
        const res = await fetch('/api/auth/me');
        const data = await res.json();
        if (!res.ok || !data.authenticated) {
            window.location.href = '/index.html';
            return;
        }
        navUserName.textContent = `${data.user.name} (${data.user.role.toUpperCase()})`;
        navUserMeta.textContent = `${data.user.phone} • ${data.user.email}`;

        const savedDir = sessionStorage.getItem('cse_active_dir');
        const savedLabel = sessionStorage.getItem('cse_active_label');
        if (savedDir && dirInput) {
            dirInput.value = savedDir;
            if (repoBadge) repoBadge.textContent = savedLabel || 'active_repo';
        }

        if (data.user.role === 'admin' && adminTabBtn) {
            adminTabBtn.classList.remove('hidden');
            loadAdminUsers();
        }
    } catch {
        window.location.href = '/index.html';
    }
})();

document.getElementById('logoutBtn')?.addEventListener('click', async () => {
    sessionStorage.clear();
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/index.html';
});

// 2. Admin Registered Users Loader
async function loadAdminUsers() {
    try {
        const res = await fetch('/api/admin/users');
        if (!res.ok) return;
        const data = await res.json();
        if (userCountBadge) userCountBadge.textContent = data.total_users;

        if (adminUsersTableBody) {
            adminUsersTableBody.innerHTML = data.users.map(u => `
                <tr>
                    <td><strong>${escapeHtml(u.name)}</strong></td>
                    <td>${escapeHtml(u.phone)}</td>
                    <td>${escapeHtml(u.email)}</td>
                    <td>${escapeHtml(u.organization || '-')}</td>
                    <td>${escapeHtml(u.role)}</td>
                    <td>${u.searchCount || 0}</td>
                    <td>${new Date(u.registeredAt).toLocaleString()}</td>
                </tr>
            `).join('');
        }
    } catch {}
}
document.getElementById('refreshUsersBtn')?.addEventListener('click', loadAdminUsers);

// 3. Tab Switching
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.add('hidden'));

        btn.classList.add('active');
        document.getElementById(btn.dataset.tab)?.classList.remove('hidden');
        if (btn.dataset.tab === 'adminTab') loadAdminUsers();
    });
});

// 4. Upload Files & Directory
document.getElementById('pickFilesBtn')?.addEventListener('click', () => fileUploadInput?.click());
document.getElementById('pickFolderBtn')?.addEventListener('click', () => folderUploadInput?.click());

fileUploadInput?.addEventListener('change', (e) => handleUpload(e.target.files, false));
folderUploadInput?.addEventListener('change', (e) => handleUpload(e.target.files, true));

async function handleUpload(fileList, isFolder) {
    if (!fileList || fileList.length === 0) return;
    errorBox.classList.add('hidden');
    successBox.classList.add('hidden');

    const allowedExts = ['.c', '.cpp', '.cc', '.cxx', '.h', '.hpp', '.txt', '.py', '.java', '.js'];
    const formData = new FormData();
    let validCount = 0;

    for (const file of fileList) {
        const ext = '.' + file.name.split('.').pop().toLowerCase();
        if (!allowedExts.includes(ext)) continue;

        const relPath = (isFolder && file.webkitRelativePath) ? file.webkitRelativePath : file.name;
        formData.append('relativePaths', relPath);
        formData.append('codeFiles', file, file.name);
        validCount++;
    }

    if (validCount === 0) {
        errorBox.textContent = 'No supported source files (.c, .cpp, .h, .py, .java, .js, .txt) found.';
        errorBox.classList.remove('hidden');
        return;
    }

    try {
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Upload failed.');

        const label = data.display_name || 'active_repo';
        dirInput.value = data.directory;
        repoBadge.textContent = label;
        sessionStorage.setItem('cse_active_dir', data.directory);
        sessionStorage.setItem('cse_active_label', label);

        successBox.textContent = `Uploaded ${data.uploaded_count} file(s) from "${label}". Ready to search!`;
        successBox.classList.remove('hidden');
        document.querySelector('.tab-btn[data-tab="searchTab"]')?.click();
    } catch (err) {
        errorBox.textContent = `Upload Error: ${err.message}`;
        errorBox.classList.remove('hidden');
    } finally {
        fileUploadInput.value = '';
        folderUploadInput.value = '';
    }
}

document.getElementById('clearUploadsBtn')?.addEventListener('click', async () => {
    try {
        const res = await fetch('/api/upload', { method: 'DELETE' });
        const data = await res.json();
        dirInput.value = data.directory || './src';
        sessionStorage.clear();
        updateRepoBadge();
        successBox.textContent = 'Cleared uploaded workspace folder.';
        successBox.classList.remove('hidden');
    } catch (err) {
        errorBox.textContent = `Error: ${err.message}`;
        errorBox.classList.remove('hidden');
    }
});

// 5. Sample Query Pills & Directory Presets
document.querySelectorAll('.sample-pill[data-query]').forEach(pill => {
    pill.addEventListener('click', () => {
        queryInput.value = pill.dataset.query;
        searchForm.dispatchEvent(new Event('submit'));
    });
});

document.querySelectorAll('.dir-preset').forEach(preset => {
    preset.addEventListener('click', () => {
        dirInput.value = preset.dataset.dir;
        sessionStorage.setItem('cse_active_dir', dirInput.value);
        sessionStorage.removeItem('cse_active_label');
        updateRepoBadge();
    });
});

document.getElementById('saveDirBtn')?.addEventListener('click', () => {
    sessionStorage.setItem('cse_active_dir', dirInput.value.trim());
    sessionStorage.removeItem('cse_active_label');
    updateRepoBadge();
    document.querySelector('.tab-btn[data-tab="searchTab"]')?.click();
});

function updateRepoBadge() {
    const val = dirInput.value.trim().replace(/^"(.*)"$/, '$1') || './src';
    repoBadge.textContent = val.split(/[\\/]/).filter(Boolean).pop() || val;
}

// 6. Execute Search
searchForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');
    successBox.classList.add('hidden');

    const directory = dirInput.value.trim();
    const query = queryInput.value.trim();
    if (!query) return;

    const upperTokens = query.toUpperCase().split(/\s+/);
    if (upperTokens.includes('AND')) statMode.textContent = 'AND';
    else if (upperTokens.includes('OR')) statMode.textContent = 'OR';
    else if (upperTokens.includes('NOT')) statMode.textContent = 'NOT';
    else statMode.textContent = 'Single';

    currentTerms = query
        .split(/\s+/)
        .filter(w => !['AND', 'OR', 'NOT'].includes(w.toUpperCase()) && w.length > 0);

    try {
        const res = await fetch('/api/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ directory, query })
        });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || 'Search failed.');

        statFiles.textContent = data.total_files_indexed;
        statMatches.textContent = data.total_matches;
        statLatency.textContent = `${data.latency_ms.toFixed(2)} ms`;

        renderResults(data.results);
    } catch (err) {
        errorBox.textContent = `Error: ${err.message}`;
        errorBox.classList.remove('hidden');
    }
});

function renderResults(results) {
    emptyStateBox.classList.add('hidden');
    splitWorkspace.classList.remove('hidden');
    resultsContainer.classList.add('has-results');

    if (!results || results.length === 0) {
        resultsList.innerHTML = '<p style="color:#6b5876;font-size:0.9rem;">No matching files found.</p>';
        return;
    }

    resultsList.innerHTML = '';
    results.forEach((item, index) => {
        const fileName = item.path.split(/[\\/]/).pop();
        const card = document.createElement('div');
        card.className = 'result-card';
        card.innerHTML = `
            <div class="card-top">
                <span class="rank-badge">#${index + 1} • DocID ${item.doc_id}</span>
                <span class="score-badge">TF-IDF: ${item.score.toFixed(3)}</span>
            </div>
            <div class="file-name">${escapeHtml(fileName)}</div>
            <div class="file-path">${escapeHtml(item.path)}</div>
        `;

        card.addEventListener('click', () => {
            document.querySelectorAll('.result-card').forEach(c => c.classList.remove('active'));
            card.classList.add('active');
            loadFileContent(item.path);
        });

        resultsList.appendChild(card);
        if (index === 0) card.click();
    });
}

async function loadFileContent(filePath) {
    previewFileName.textContent = 'Loading...';
    previewFilePath.textContent = filePath;

    try {
        const res = await fetch(`/api/file?path=${encodeURIComponent(filePath)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        const highlighted = highlightCode(data.content, currentTerms);
        previewFileName.textContent = data.filename;
        codeViewer.innerHTML = highlighted;
        fullInspectorTitle.textContent = data.filename;
        fullInspectorPath.textContent = data.path;
        fullCodeViewer.innerHTML = highlighted;
    } catch (err) {
        previewFileName.textContent = 'Error';
        codeViewer.textContent = `Could not load file: ${err.message}`;
    }
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function highlightCode(rawText, terms) {
    let escaped = escapeHtml(rawText);
    if (!terms.length) return escaped;
    const pattern = new RegExp(`\\b(${terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
    return escaped.replace(pattern, '<mark>$1</mark>');
}