const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const path = require('path');
const multer = require('multer');
const fs = require('fs');

// Ensure proofs upload directory exists
const proofsDir = path.resolve(__dirname, '..', 'public', 'uploads', 'proofs');
if (!fs.existsSync(proofsDir)) fs.mkdirSync(proofsDir, { recursive: true });

// Multer config for proof uploads
const proofStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, proofsDir),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'))
});
const uploadProof = multer({ storage: proofStorage, limits: { fileSize: 5 * 1024 * 1024 } });

// Register
router.post('/register', async (req, res) => {
    const { name, email, password, role } = req.body;

    try {
        // Validate emails
        if (role === 'admin' && email !== 'kolluritarunsai189@gmail.com') {
            return res.status(400).json({ message: 'Invalid admin email.' });
        }
        if (role === 'participant' && !email.endsWith('@klu.ac.in')) {
            return res.status(400).json({ message: 'Participants must use @klu.ac.in email.' });
        }
        if (role === 'organiser') {
            return res.status(400).json({ message: 'Organisers must be created by Admin. Use the "Request Credentials" form.' });
        }

        const users = await db.sql`SELECT * FROM users WHERE email = ${email}`;
        if (users.length > 0) return res.status(400).json({ message: 'User already exists.' });

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        await db.sql`INSERT INTO users (name, email, password, role) VALUES (${name}, ${email}, ${hashedPassword}, ${role})`;

        res.status(201).json({ message: 'User registered successfully!' });
    } catch (error) {
        console.error('Registration error details:', {
            message: error.message,
            stack: error.stack,
            code: error.code,
            detail: error.detail
        });
        res.status(500).json({ message: 'Server error' });
    }
});

// Login
router.post('/login', async (req, res) => {
    const { email, password } = req.body;
    console.log(`Login attempt for: ${email}`);
    try {
        const users = await db.sql`SELECT * FROM users WHERE email = ${email}`;
        if (users.length === 0) {
            console.warn(`Login failed: User not found (${email})`);
            return res.status(400).json({ message: 'Invalid credentials.' });
        }

        const user = users[0];
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            console.warn(`Login failed: Incorrect password (${email})`);
            return res.status(400).json({ message: 'Invalid credentials.' });
        }

        const token = jwt.sign({ id: user.id, role: user.role, name: user.name }, process.env.JWT_SECRET, { expiresIn: '1d' });

        console.log(`Login successful: ${email} (${user.role})`);
        res.json({ token, role: user.role, name: user.name });
    } catch (error) {
        console.error('Login error details:', {
            message: error.message,
            stack: error.stack,
            code: error.code,
            detail: error.detail
        });
        res.status(500).json({ message: 'Server error' });
    }
});

// ==========================================
// ORGANISER CREDENTIAL REQUEST SYSTEM
// ==========================================

// Submit credential request (public, with proof file upload)
router.post('/request-credentials', uploadProof.single('proof'), async (req, res) => {
    try {
        const { name, email, password, reason } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({ message: 'Name, email, and password are required.' });
        }

        // Check if email already exists as a user
        const existingUser = await db.sql`SELECT id FROM users WHERE email = ${email}`;
        if (existingUser.length > 0) {
            return res.status(400).json({ message: 'An account with this email already exists.' });
        }

        // Check if there's already a pending request for this email
        const existingReq = await db.sql`
            SELECT id FROM credential_requests WHERE email = ${email} AND status = 'pending'
        `;
        if (existingReq.length > 0) {
            return res.status(400).json({ message: 'A request with this email is already pending. Please wait for admin review.' });
        }

        // Hash the password for storage
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        const proof_file = req.file ? '/uploads/proofs/' + req.file.filename : null;

        await db.sql`
            INSERT INTO credential_requests (name, email, password, proof_file, reason) VALUES (${name}, ${email}, ${hashedPassword}, ${proof_file}, ${reason || null})
        `;

        res.status(201).json({ message: 'Your credential request has been submitted! You will be notified upon admin review.' });
    } catch (error) {
        console.error('Credential request error:', error);
        res.status(500).json({ message: 'Error submitting request.' });
    }
});

// Check request status by email (public, used on login page for notifications)
router.get('/request-status', async (req, res) => {
    try {
        const { email } = req.query;
        if (!email) return res.json([]);

        const requests = await db.sql`
            SELECT id, name, status, admin_message, created_at, processed_at 
            FROM credential_requests 
            WHERE email = ${email} 
            ORDER BY created_at DESC LIMIT 5
        `;
        res.json([...requests]);
    } catch (error) {
        console.error('Request status error details:', {
            message: error.message,
            stack: error.stack,
            code: error.code,
            detail: error.detail
        });
        res.status(500).json({ message: 'Error fetching request status.' });
    }
});

module.exports = router;
