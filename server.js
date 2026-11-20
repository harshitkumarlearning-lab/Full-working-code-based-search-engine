require('dotenv').config();
const express = require('express');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'harshitkumarlearning@gmail.com').toLowerCase();
const ADMIN_PHONE = (process.env.ADMIN_PHONE || '9999999999').trim();

const ENGINE_PATH = path.join(__dirname, process.platform === 'win32' ? 'search_engine.exe' : 'search_engine');
const UPLOAD_ROOT = path.join(__dirname, 'uploads');
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

let currentActiveDirectory = path.join(__dirname, 'src');

// Ensure directories & user store exist
[UPLOAD_ROOT, DATA_DIR].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});
if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify([], null, 2), 'utf8');
}

// =========================================================================
// SECURITY HEADERS & BODY LIMITS
// =========================================================================
app.disable('x-powered-by');
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self';");
    next();
});
app.use(express.json({ limit: '1mb' }));

// =========================================================================
// RATE LIMITER (Anti Brute-Force Protection)
// =========================================================================
const loginAttempts = new Map();
function authRateLimiter(req, res, next) {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const record = loginAttempts.get(ip) || { count: 0, resetAt: now + 15 * 60 * 1000 };

    if (now > record.resetAt) {
        record.count = 0;
        record.resetAt = now + 15 * 60 * 1000;
    }

    if (record.count >= 6) {
        const minsLeft = Math.ceil((record.resetAt - now) / 60000);
        return res.status(429).json({ error: `Too many failed attempts. Try again in ${minsLeft} minute(s).` });
    }

    req.rateRecord = record;
    loginAttempts.set(ip, record);
    next();
}

// =========================================================================
// CRYPTOGRAPHIC PASSWORD HASHING & SIGNED HTTP-ONLY COOKIES
// =========================================================================
function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derivedKey}`;
}

function verifyPassword(password, storedHash) {
    const [salt, key] = storedHash.split(':');
    if (!salt || !key) return false;
    const keyBuffer = Buffer.from(key, 'hex');
    const derivedBuffer = crypto.scryptSync(password, salt, 64);
    if (keyBuffer.length !== derivedBuffer.length) return false;
    return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

function signSessionToken(payloadObj) {
    const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
    return `${payloadB64}.${sig}`;
}

function verifySessionToken(token) {
    if (!token || !token.includes('.')) return null;
    const [payloadB64, sig] = token.split('.');
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    try {
        const data = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
        if (Date.now() > data.exp) return null;
        return data;
    } catch {
        return null;
    }
}

function parseCookies(req) {
    const header = req.headers.cookie;
    const cookies = {};
    if (!header) return cookies;
    header.split(';').forEach(pair => {
        const idx = pair.indexOf('=');
        if (idx > -1) {
            cookies[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
        }
    });
    return cookies;
}

function readUsers() {
    try {
        return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
    } catch {
        return [];
    }
}

function writeUsers(users) {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

// Authentication Middleware
function requireAuth(req, res, next) {
    const cookies = parseCookies(req);
    const session = verifySessionToken(cookies.cse_session);
    if (!session) {
        return res.status(401).json({ error: 'Unauthorized. Please sign in.' });
    }
    req.user = session;
    next();
}

function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Forbidden: Admin access only.' });
    }
    next();
}

// =========================================================================
// AUTHENTICATION ENDPOINTS (SIGN UP, SIGN IN, LOGOUT, SESSION CHECK)
// =========================================================================
app.post('/api/auth/register', authRateLimiter, (req, res) => {
    const { name, phone, email, organization, password } = req.body;

    if (!name || !phone || !email || !password) {
        return res.status(400).json({ error: 'Name, phone number, email, and password are required.' });
    }

    const cleanName = String(name).trim();
    const cleanPhone = String(phone).replace(/\s+/g, '');
    const cleanEmail = String(email).trim().toLowerCase();
    const cleanOrg = String(organization || 'Independent Developer').trim();

    if (cleanName.length < 2 || cleanName.length > 60) {
        return res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
    }
    if (!/^\+?[0-9]{10,15}$/.test(cleanPhone)) {
        return res.status(400).json({ error: 'Enter a valid 10-to-15 digit phone number.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_\-+=]).{8,64}$/.test(password)) {
        return res.status(400).json({
            error: 'Password must be 8+ chars with uppercase, lowercase, number, and special symbol.'
        });
    }

    const users = readUsers();
    if (users.some(u => u.phone === cleanPhone || u.email === cleanEmail)) {
        req.rateRecord.count += 1;
        return res.status(409).json({ error: 'An account with this phone number or email already exists.' });
    }

    const isAdmin = (cleanEmail === ADMIN_EMAIL || cleanPhone === ADMIN_PHONE);
    const newUser = {
        id: crypto.randomUUID(),
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail,
        organization: cleanOrg,
        role: isAdmin ? 'admin' : 'user',
        passwordHash: hashPassword(password),
        registeredAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
        searchCount: 0,
        lastIp: req.ip || req.socket.remoteAddress
    };

    users.push(newUser);
    writeUsers(users);
    req.rateRecord.count = 0;

    const sessionPayload = {
        id: newUser.id,
        name: newUser.name,
        phone: newUser.phone,
        email: newUser.email,
        role: newUser.role,
        exp: Date.now() + 24 * 60 * 60 * 1000
    };
    const token = signSessionToken(sessionPayload);

    res.setHeader('Set-Cookie', `cse_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`);
    res.status(201).json({ user: sessionPayload });
});

app.post('/api/auth/login', authRateLimiter, (req, res) => {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
        return res.status(400).json({ error: 'Phone/Email and password are required.' });
    }

    const cleanId = String(identifier).trim().toLowerCase();
    const users = readUsers();
    const user = users.find(u => u.phone === cleanId.replace(/\s+/g, '') || u.email === cleanId);

    if (!user || !verifyPassword(password, user.passwordHash)) {
        req.rateRecord.count += 1;
        return res.status(401).json({ error: 'Invalid phone/email or password.' });
    }

    req.rateRecord.count = 0;
    user.lastLoginAt = new Date().toISOString();
    user.lastIp = req.ip || req.socket.remoteAddress;
    writeUsers(users);

    const sessionPayload = {
        id: user.id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
        exp: Date.now() + 24 * 60 * 60 * 1000
    };
    const token = signSessionToken(sessionPayload);

    res.setHeader('Set-Cookie', `cse_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`);
    res.json({ user: sessionPayload });
});

app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Set-Cookie', 'cse_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    res.json({ message: 'Signed out safely.' });
});

app.get('/api/auth/me', (req, res) => {
    const cookies = parseCookies(req);
    const session = verifySessionToken(cookies.cse_session);
    if (!session) return res.status(401).json({ authenticated: false });
    res.json({ authenticated: true, user: session });
});

// =========================================================================
// ADMIN ENDPOINT: VIEW ALL REGISTERED USERS' DATA
// =========================================================================
app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
    const users = readUsers().map(({ passwordHash, ...safeUser }) => safeUser);
    res.json({ total_users: users.length, users });
});

// =========================================================================
// PROTECTED SEARCH, UPLOAD & FILE VIEWER ROUTES
// =========================================================================
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
});

app.post('/api/upload', requireAuth, upload.array('codeFiles', 500), (req, res) => {
    if (!req.files || req.files.length === 0) {
        return res.status(400).json({ error: 'No files were uploaded.' });
    }

    const activeRepoDir = path.join(UPLOAD_ROOT, 'active_repo');

    // Clear previous upload completely so old files never mix
    fs.rmSync(UPLOAD_ROOT, { recursive: true, force: true });
    fs.mkdirSync(activeRepoDir, { recursive: true });

    let relPaths = req.body.relativePaths || [];
    if (!Array.isArray(relPaths)) relPaths = [relPaths];

    let displayFolderName = 'active_repo';
    if (relPaths[0] && relPaths[0].includes('/')) {
        displayFolderName = relPaths[0].split('/')[0];
    }

    req.files.forEach((file, idx) => {
        let rawRel = relPaths[idx] || file.originalname;
        // Strip the outer uploaded root folder name so files land directly inside active_repo/
        const slashIdx = rawRel.indexOf('/');
        if (slashIdx !== -1) {
            rawRel = rawRel.slice(slashIdx + 1);
        }
        const safeRel = path.normalize(rawRel).replace(/^(\.\.(\/|\\|$))+/, '');
        const fullDest = path.join(activeRepoDir, safeRel);

        fs.mkdirSync(path.dirname(fullDest), { recursive: true });
        fs.writeFileSync(fullDest, file.buffer);
    });

    currentActiveDirectory = activeRepoDir;

    res.json({
        message: 'Files uploaded successfully.',
        uploaded_count: req.files.length,
        directory: activeRepoDir,
        display_name: displayFolderName
    });
});

app.delete('/api/upload', requireAuth, (req, res) => {
    fs.rmSync(UPLOAD_ROOT, { recursive: true, force: true });
    fs.mkdirSync(UPLOAD_ROOT, { recursive: true });
    currentActiveDirectory = path.join(__dirname, 'src');
    res.json({ message: 'Uploaded workspace cleared.', directory: currentActiveDirectory });
});

app.post('/api/search', requireAuth, (req, res) => {
    let { directory, query } = req.body;
    if (!query) {
        return res.status(400).json({ error: 'Query is required.' });
    }

    directory = (directory && directory.trim()) ? directory.trim().replace(/^"(.*)"$/, '$1') : currentActiveDirectory;
    const resolvedDir = path.resolve(directory);
    query = query.trim();

    console.log(`[SEARCH] User=${req.user.email} | Dir="${resolvedDir}" | Query="${query}"`);

    // Increment user's search telemetry counter
    const users = readUsers();
    const currentUser = users.find(u => u.id === req.user.id);
    if (currentUser) {
        currentUser.searchCount = (currentUser.searchCount || 0) + 1;
        writeUsers(users);
    }

    execFile(ENGINE_PATH, [resolvedDir, query, '--json'], { maxBuffer: 1024 * 1024 * 5 }, (error, stdout, stderr) => {
        if (error && !stdout) {
            return res.status(500).json({ error: stderr || error.message });
        }
        try {
            const parsed = JSON.parse(stdout);
            if (parsed.error) return res.status(400).json(parsed);
            res.json(parsed);
        } catch {
            res.status(500).json({ error: 'Failed to parse engine output.' });
        }
    });
});

app.get('/api/file', requireAuth, (req, res) => {
    const filePath = req.query.path;
    if (!filePath) return res.status(400).json({ error: 'File path is required.' });

    const resolvedPath = path.resolve(filePath);
    if (
        resolvedPath.startsWith(DATA_DIR) ||
        resolvedPath.endsWith('.env') ||
        resolvedPath === path.resolve(__filename)
    ) {
        return res.status(403).json({ error: 'Access to protected system file denied.' });
    }

    fs.readFile(resolvedPath, 'utf8', (err, content) => {
        if (err) return res.status(404).json({ error: 'Unable to read file.' });
        res.json({
            filename: path.basename(resolvedPath),
            path: resolvedPath,
            content
        });
    });
});

app.listen(PORT, () => {
    console.log(`Secure Code Search Dashboard running at http://localhost:${PORT}`);
});