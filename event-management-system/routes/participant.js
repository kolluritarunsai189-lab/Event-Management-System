const express = require('express');
const router = express.Router();
const db = require('../config/db');
const path = require('path');
const multer = require('multer');
const { authMiddleware, roleMiddleware } = require('../middleware/authMiddleware');

// Multer config for payment proof uploads
const proofStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', 'public', 'uploads', 'proofs')),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'))
});
const uploadProof = multer({ storage: proofStorage, limits: { fileSize: 5 * 1024 * 1024 } });

// ==========================================
// PUBLIC ROUTES (no auth needed)
// ==========================================

// Browse Events (with optional type filter)
router.get('/events', async (req, res) => {
    try {
        const { type } = req.query;
        let query = `SELECT e.*, u.name as organiser_name, u.payment_details,
                     (SELECT COUNT(*) FROM registrations WHERE event_id = e.id) as current_registrations 
                     FROM events e JOIN users u ON e.organiser_id = u.id`;
        const params = [];

        if (type && type !== 'All') {
            query += ' WHERE e.event_type = ?';
            params.push(type);
        }

        query += ' ORDER BY e.date ASC';
        const [events] = await db.execute(query, params);
        res.json(events);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching events' });
    }
});

// ==========================================
// PROTECTED ROUTES (participant only)
// ==========================================
router.use(authMiddleware, roleMiddleware(['participant']));

// Get Notifications (targeted to this user + broadcast)
router.get('/notifications', async (req, res) => {
    try {
        const [notifications] = await db.execute(
            `SELECT * FROM notifications 
             WHERE user_id = ? OR user_id IS NULL 
             ORDER BY created_at DESC LIMIT 30`,
            [req.user.id]
        );
        res.json(notifications);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching notifications' });
    }
});

// Get unread notification count
router.get('/notifications/unread-count', async (req, res) => {
    try {
        const [result] = await db.execute(
            `SELECT COUNT(*) as count FROM notifications 
             WHERE (user_id = ? OR user_id IS NULL) AND is_read = FALSE`,
            [req.user.id]
        );
        res.json({ count: result[0].count });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching unread count' });
    }
});

// Mark notification as read
router.put('/notifications/:id/read', async (req, res) => {
    try {
        await db.execute('UPDATE notifications SET is_read = TRUE WHERE id = ?', [req.params.id]);
        res.json({ message: 'Notification marked as read' });
    } catch (error) {
        res.status(500).json({ message: 'Error updating notification' });
    }
});

// Mark all notifications as read
router.put('/notifications/read-all', async (req, res) => {
    try {
        await db.execute(
            'UPDATE notifications SET is_read = TRUE WHERE user_id = ? OR user_id IS NULL',
            [req.user.id]
        );
        res.json({ message: 'All notifications marked as read' });
    } catch (error) {
        res.status(500).json({ message: 'Error updating notifications' });
    }
});

// Get My Registrations
router.get('/my-registrations', async (req, res) => {
    try {
        const [registrations] = await db.execute(`
            SELECT r.*, e.title, e.date, e.time, e.venue, e.event_type
            FROM registrations r 
            JOIN events e ON r.event_id = e.id 
            WHERE r.participant_id = ?
            ORDER BY r.registered_at DESC
        `, [req.user.id]);
        res.json(registrations);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching registrations' });
    }
});

// Register for an event (with capacity check)
router.post('/register/:eventId', uploadProof.single('payment_proof'), async (req, res) => {
    try {
        const eventId = req.params.eventId;
        const participantId = req.user.id;
        const { transaction_id } = req.body;

        // Check if already registered
        const [existing] = await db.execute(
            'SELECT * FROM registrations WHERE event_id=? AND participant_id=?',
            [eventId, participantId]
        );
        if (existing.length > 0) return res.status(400).json({ message: 'Already registered' });

        // Get Event Details
        const [events] = await db.execute('SELECT * FROM events WHERE id=?', [eventId]);
        if (events.length === 0) return res.status(404).json({ message: 'Event not found' });
        const event = events[0];

        // Check registration limit
        const [regCount] = await db.execute(
            'SELECT COUNT(*) as cnt FROM registrations WHERE event_id = ?',
            [eventId]
        );
        if (regCount[0].cnt >= event.max_registrations) {
            return res.status(400).json({
                message: 'Max limit reached, thank you for showing interest in our event.'
            });
        }

        const fee = parseFloat(event.fee);

        if (fee > 0) {
            if (!transaction_id) {
                return res.status(400).json({ message: 'Payment Transaction ID is required for paid events.' });
            }
            if (!req.file) {
                return res.status(400).json({ message: 'Payment proof image is required.' });
            }

            const payment_proof_url = '/uploads/proofs/' + req.file.filename;

            await db.execute(
                'INSERT INTO registrations (event_id, participant_id, payment_status, transaction_id, payment_proof_url) VALUES (?, ?, "completed", ?, ?)',
                [eventId, participantId, transaction_id, payment_proof_url]
            );
            res.json({ message: 'Successfully registered! Payment marked as completed.' });

        } else {
            await db.execute(
                'INSERT INTO registrations (event_id, participant_id, payment_status) VALUES (?, ?, "completed")',
                [eventId, participantId]
            );
            res.json({ message: 'Successfully registered for free event!' });
        }
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error during registration' });
    }
});

// ==========================================
// CERTIFICATES
// ==========================================

// Get My Certificates
router.get('/my-certificates', async (req, res) => {
    try {
        const [certs] = await db.execute(`
            SELECT c.*, e.title as event_title, e.date as event_date, e.event_type
            FROM certificates c
            JOIN events e ON c.event_id = e.id
            WHERE c.participant_id = ?
            ORDER BY c.uploaded_at DESC
        `, [req.user.id]);
        res.json(certs);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching certificates' });
    }
});

// Download Certificate
router.get('/certificates/:id/download', async (req, res) => {
    try {
        const [certs] = await db.execute(
            'SELECT * FROM certificates WHERE id = ? AND participant_id = ?',
            [req.params.id, req.user.id]
        );
        if (certs.length === 0) return res.status(404).json({ message: 'Certificate not found' });

        const cert = certs[0];
        const filePath = path.join(__dirname, '..', 'public', cert.file_path);
        res.download(filePath, cert.original_name || 'certificate.pdf');
    } catch (error) {
        res.status(500).json({ message: 'Error downloading certificate' });
    }
});

// ==========================================
// QUERIES / ISSUES
// ==========================================

// Raise a query
router.post('/queries', async (req, res) => {
    try {
        const { event_id, issue_type, description } = req.body;

        // Verify event exists
        const [events] = await db.execute('SELECT * FROM events WHERE id = ?', [event_id]);
        if (events.length === 0) return res.status(404).json({ message: 'Event not found' });

        await db.execute(
            'INSERT INTO queries (event_id, participant_id, issue_type, description) VALUES (?, ?, ?, ?)',
            [event_id, req.user.id, issue_type, description]
        );

        res.status(201).json({ message: 'Query submitted successfully!' });
    } catch (error) {
        res.status(500).json({ message: 'Error submitting query' });
    }
});

// Get My Queries
router.get('/my-queries', async (req, res) => {
    try {
        const [queries] = await db.execute(`
            SELECT q.*, e.title as event_title
            FROM queries q 
            JOIN events e ON q.event_id = e.id
            WHERE q.participant_id = ?
            ORDER BY q.created_at DESC
        `, [req.user.id]);
        res.json(queries);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching queries' });
    }
});

module.exports = router;
