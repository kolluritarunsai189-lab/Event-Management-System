const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { authMiddleware, roleMiddleware } = require('../middleware/authMiddleware');

router.use(authMiddleware, roleMiddleware(['admin']));

// Get Dashboard Analytics
router.get('/analytics', async (req, res) => {
    try {
        const [users] = await db.execute('SELECT role, COUNT(*) as count FROM users GROUP BY role');
        const [events] = await db.execute('SELECT COUNT(*) as count FROM events');
        const [pendingReqs] = await db.execute('SELECT COUNT(*) as count FROM credential_requests WHERE status = "pending"');

        const stats = { organisers: 0, participants: 0, events: events[0].count, pendingRequests: pendingReqs[0].count };
        users.forEach(u => {
            if (u.role === 'organiser') stats.organisers = u.count;
            if (u.role === 'participant') stats.participants = u.count;
        });

        res.json(stats);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching analytics' });
    }
});

// ==========================================
// CREDENTIAL REQUEST MANAGEMENT
// ==========================================

// Get all credential requests
router.get('/credential-requests', async (req, res) => {
    try {
        const [requests] = await db.execute(
            'SELECT * FROM credential_requests ORDER BY FIELD(status, "pending", "accepted", "rejected"), created_at DESC'
        );
        res.json(requests);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching credential requests' });
    }
});

// Accept credential request → create organiser account
router.put('/credential-requests/:id/accept', async (req, res) => {
    try {
        const { admin_message } = req.body;

        // Get the request
        const [requests] = await db.execute('SELECT * FROM credential_requests WHERE id = ?', [req.params.id]);
        if (requests.length === 0) return res.status(404).json({ message: 'Request not found' });

        const request = requests[0];
        if (request.status !== 'pending') {
            return res.status(400).json({ message: 'This request has already been processed.' });
        }

        // Check if user already exists
        const [existing] = await db.execute('SELECT id FROM users WHERE email = ?', [request.email]);
        if (existing.length > 0) {
            return res.status(400).json({ message: 'A user with this email already exists.' });
        }

        // Create the organiser account (password is already hashed from the request)
        await db.execute(
            'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, "organiser")',
            [request.name, request.email, request.password]
        );

        // Update request status
        await db.execute(
            'UPDATE credential_requests SET status = "accepted", admin_message = ?, processed_at = CURRENT_TIMESTAMP WHERE id = ?',
            [admin_message || 'Your request has been approved. You can now login with your credentials.', req.params.id]
        );

        res.json({ message: `Organiser account created for ${request.name}` });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error accepting request' });
    }
});

// Reject credential request
router.put('/credential-requests/:id/reject', async (req, res) => {
    try {
        const { admin_message } = req.body;

        const [requests] = await db.execute('SELECT * FROM credential_requests WHERE id = ?', [req.params.id]);
        if (requests.length === 0) return res.status(404).json({ message: 'Request not found' });

        if (requests[0].status !== 'pending') {
            return res.status(400).json({ message: 'This request has already been processed.' });
        }

        await db.execute(
            'UPDATE credential_requests SET status = "rejected", admin_message = ?, processed_at = CURRENT_TIMESTAMP WHERE id = ?',
            [admin_message || 'Your request has been rejected.', req.params.id]
        );

        res.json({ message: 'Request rejected' });
    } catch (error) {
        res.status(500).json({ message: 'Error rejecting request' });
    }
});

// ==========================================
// EXISTING ADMIN ROUTES
// ==========================================

// Add Organiser
router.post('/add-organiser', async (req, res) => {
    const { name, email, password } = req.body;
    try {
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        await db.execute('INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
            [name, email, hashedPassword, 'organiser']);
        res.json({ message: 'Organiser added successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error adding organiser, might already exist' });
    }
});

// Manage (View) Organisers
router.get('/organisers', async (req, res) => {
    try {
        const [organisers] = await db.execute('SELECT id, name, email FROM users WHERE role = "organiser"');
        res.json(organisers);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching organisers' });
    }
});

// Delete Organiser
router.delete('/organisers/:id', async (req, res) => {
    try {
        await db.execute('DELETE FROM users WHERE id = ? AND role = "organiser"', [req.params.id]);
        res.json({ message: 'Organiser deleted' });
    } catch (error) {
        res.status(500).json({ message: 'Error deleting organiser' });
    }
});

// View All Events
router.get('/events', async (req, res) => {
    try {
        const [events] = await db.execute(`
            SELECT e.*, u.name as organiser_name 
            FROM events e 
            JOIN users u ON e.organiser_id = u.id
            ORDER BY e.created_at DESC
        `);
        res.json(events);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching events' });
    }
});

// View Participants
router.get('/participants', async (req, res) => {
    try {
        const [participants] = await db.execute('SELECT id, name, email FROM users WHERE role = "participant"');
        res.json(participants);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching participants' });
    }
});

// View Payments
router.get('/payments', async (req, res) => {
    try {
        const [payments] = await db.execute(`
            SELECT r.id, r.transaction_id, r.payment_status, e.title as event_title, e.fee, u.name as participant_name
            FROM registrations r
            JOIN events e ON r.event_id = e.id
            JOIN users u ON r.participant_id = u.id
            WHERE e.fee > 0
            ORDER BY r.registered_at DESC
        `);
        res.json(payments);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching payments' });
    }
});

// View All Registrations
router.get('/all-registrations', async (req, res) => {
    try {
        const [registrations] = await db.execute(`
            SELECT r.id, r.registered_at, r.payment_status, r.transaction_id,
                   e.title as event_title, u.name as participant_name, u.email as participant_email
            FROM registrations r
            JOIN events e ON r.event_id = e.id
            JOIN users u ON r.participant_id = u.id
            ORDER BY r.registered_at DESC
        `);
        res.json(registrations);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching all registrations' });
    }
});

module.exports = router;
