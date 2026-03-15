const express = require('express');
const router = express.Router();
const db = require('../config/db');
const path = require('path');
const multer = require('multer');
const { authMiddleware, roleMiddleware } = require('../middleware/authMiddleware');

// Multer config for poster uploads
const posterStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', 'public', 'uploads')),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'))
});
const uploadPoster = multer({ storage: posterStorage, limits: { fileSize: 5 * 1024 * 1024 } });

// Multer config for certificate uploads
const certStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, path.join(__dirname, '..', 'public', 'uploads', 'certificates')),
    filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'))
});
const uploadCert = multer({ storage: certStorage, limits: { fileSize: 5 * 1024 * 1024 } });

router.use(authMiddleware, roleMiddleware(['organiser']));

// ==========================================
// EVENT MANAGEMENT
// ==========================================

// Create Event
router.post('/events', uploadPoster.any(), async (req, res) => {
    const { title, description, date, time, venue, fee, event_type, max_registrations, google_form_link } = req.body;

    // Find files in req.files array
    const posterFile = req.files ? req.files.find(f => f.fieldname === 'poster') : null;
    const qrCodeFile = req.files ? req.files.find(f => f.fieldname === 'qr_code') : null;

    const poster_url = posterFile ? '/uploads/' + posterFile.filename : null;
    const qr_code_url = qrCodeFile ? '/uploads/' + qrCodeFile.filename : null;

    try {
        const [result] = await db.execute(
            `INSERT INTO events (title, description, date, time, venue, fee, event_type, max_registrations, google_form_link, poster_url, qr_code_url, organiser_id) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [title, description, date, time, venue, fee || 0, event_type || 'Workshop', max_registrations || 100, google_form_link || null, poster_url, qr_code_url, req.user.id]
        );

        // Broadcast notification to all participants individually
        const newEventId = result.insertId;
        const alertMessage = `A new ${event_type || 'Workshop'} "${title}" is now open for registration! Date: ${date}, Venue: ${venue}.`;

        // Get all participant IDs
        const [participants] = await db.execute('SELECT id FROM users WHERE role = "participant"');

        if (participants.length > 0) {
            // Build bulk insert query
            const placeholders = participants.map(() => '(?, ?, ?)').join(', ');
            const notifValues = [];
            participants.forEach(p => {
                notifValues.push(alertMessage, newEventId, p.id);
            });

            await db.execute(
                `INSERT INTO notifications (message, event_id, user_id) VALUES ${placeholders}`,
                notifValues
            );
        }

        res.status(201).json({ message: 'Event created successfully!' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error creating event' });
    }
});

// Get My Events
router.get('/events', async (req, res) => {
    try {
        const [events] = await db.execute(
            `SELECT e.*, (SELECT COUNT(*) FROM registrations WHERE event_id = e.id) as current_registrations 
             FROM events e WHERE e.organiser_id = ? ORDER BY e.date DESC`,
            [req.user.id]
        );
        res.json(events);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching events' });
    }
});

// Update Event
router.put('/events/:id', uploadPoster.any(), async (req, res) => {
    const { title, description, date, time, venue, fee, event_type, max_registrations, google_form_link } = req.body;
    let updateQuery = `UPDATE events SET title=?, description=?, date=?, time=?, venue=?, fee=?, event_type=?, max_registrations=?, google_form_link=?`;
    const params = [title, description, date, time, venue, fee, event_type, max_registrations, google_form_link];

    const posterFile = req.files ? req.files.find(f => f.fieldname === 'poster') : null;
    const qrCodeFile = req.files ? req.files.find(f => f.fieldname === 'qr_code') : null;

    if (posterFile) {
        updateQuery += `, poster_url=?`;
        params.push('/uploads/' + posterFile.filename);
    }
    if (qrCodeFile) {
        updateQuery += `, qr_code_url=?`;
        params.push('/uploads/' + qrCodeFile.filename);
    }

    updateQuery += ` WHERE id=? AND organiser_id=?`;
    params.push(req.params.id, req.user.id);

    try {
        const [result] = await db.execute(updateQuery, params);
        if (result.affectedRows === 0) return res.status(404).json({ message: 'Event not found or unauthorized' });
        res.json({ message: 'Event updated successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error updating event' });
    }
});

// Delete Event
router.delete('/events/:id', async (req, res) => {
    try {
        const [result] = await db.execute('DELETE FROM events WHERE id=? AND organiser_id=?', [req.params.id, req.user.id]);
        if (result.affectedRows === 0) return res.status(404).json({ message: 'Event not found or unauthorized' });
        res.json({ message: 'Event deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error deleting event' });
    }
});

// View Event Participants
router.get('/events/:id/participants', async (req, res) => {
    try {
        const [events] = await db.execute('SELECT id FROM events WHERE id=? AND organiser_id=?', [req.params.id, req.user.id]);
        if (events.length === 0) return res.status(404).json({ message: 'Event not found or unauthorized' });

        const [participants] = await db.execute(`
            SELECT u.id, u.name, u.email, r.payment_status, r.registered_at, r.transaction_id, r.payment_proof_url 
            FROM registrations r 
            JOIN users u ON r.participant_id = u.id 
            WHERE r.event_id = ?
        `, [req.params.id]);
        res.json(participants);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching participants' });
    }
});

// ==========================================
// CERTIFICATE MANAGEMENT
// ==========================================

// Upload Certificate for a participant
router.post('/events/:id/certificates', uploadCert.single('certificate'), async (req, res) => {
    try {
        const eventId = req.params.id;
        const { participant_id } = req.body;

        // Verify event belongs to organiser
        const [events] = await db.execute('SELECT * FROM events WHERE id=? AND organiser_id=?', [eventId, req.user.id]);
        if (events.length === 0) return res.status(404).json({ message: 'Event not found or unauthorized' });

        // Check certificate count limit (max 500)
        const [certCount] = await db.execute('SELECT COUNT(*) as cnt FROM certificates WHERE event_id = ?', [eventId]);
        if (certCount[0].cnt >= 500) {
            return res.status(400).json({ message: 'Maximum certificate limit (500) reached for this event.' });
        }

        // Verify participant is registered
        const [reg] = await db.execute('SELECT * FROM registrations WHERE event_id=? AND participant_id=?', [eventId, participant_id]);
        if (reg.length === 0) {
            return res.status(400).json({ message: 'This participant is not registered for this event.' });
        }

        if (!req.file) {
            return res.status(400).json({ message: 'Certificate file is required.' });
        }

        const file_path = '/uploads/certificates/' + req.file.filename;

        // Insert or update certificate
        await db.execute(
            `INSERT INTO certificates (event_id, participant_id, file_path, original_name) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE file_path = ?, original_name = ?, uploaded_at = CURRENT_TIMESTAMP`,
            [eventId, participant_id, file_path, req.file.originalname, file_path, req.file.originalname]
        );

        // Send notification to participant
        const [participantInfo] = await db.execute('SELECT name FROM users WHERE id = ?', [participant_id]);
        const eventTitle = events[0].title;
        await db.execute(
            'INSERT INTO notifications (user_id, message, event_id) VALUES (?, ?, ?)',
            [participant_id, `Your certificate for "${eventTitle}" has been uploaded.`, eventId]
        );

        res.json({ message: `Certificate uploaded for ${participantInfo[0].name}` });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error uploading certificate' });
    }
});

// Get certificates for an event
router.get('/events/:id/certificates', async (req, res) => {
    try {
        const [events] = await db.execute('SELECT id FROM events WHERE id=? AND organiser_id=?', [req.params.id, req.user.id]);
        if (events.length === 0) return res.status(404).json({ message: 'Event not found or unauthorized' });

        const [certs] = await db.execute(`
            SELECT c.*, u.name as participant_name, u.email as participant_email
            FROM certificates c
            JOIN users u ON c.participant_id = u.id
            WHERE c.event_id = ?
            ORDER BY c.uploaded_at DESC
        `, [req.params.id]);
        res.json(certs);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching certificates' });
    }
});

// ==========================================
// QUERY / ISSUE MANAGEMENT
// ==========================================

// Get all queries for organiser's events
router.get('/queries', async (req, res) => {
    try {
        const [queries] = await db.execute(`
            SELECT q.*, u.name as participant_name, u.email as participant_email, e.title as event_title
            FROM queries q
            JOIN users u ON q.participant_id = u.id
            JOIN events e ON q.event_id = e.id
            WHERE e.organiser_id = ?
            ORDER BY q.created_at DESC
        `, [req.user.id]);
        res.json(queries);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching queries' });
    }
});

// Reply to a query
router.put('/queries/:id/reply', async (req, res) => {
    try {
        const { reply } = req.body;

        // Verify query belongs to organiser's event
        const [queryRows] = await db.execute(`
            SELECT q.*, e.title as event_title FROM queries q 
            JOIN events e ON q.event_id = e.id 
            WHERE q.id = ? AND e.organiser_id = ?
        `, [req.params.id, req.user.id]);

        if (queryRows.length === 0) return res.status(404).json({ message: 'Query not found or unauthorized' });

        await db.execute(
            'UPDATE queries SET reply = ?, status = "resolved", replied_at = CURRENT_TIMESTAMP WHERE id = ?',
            [reply, req.params.id]
        );

        // Send notification to participant
        const query = queryRows[0];
        await db.execute(
            'INSERT INTO notifications (user_id, message, event_id) VALUES (?, ?, ?)',
            [query.participant_id, `Your query regarding "${query.event_title}" has been replied to by the organiser.`, query.event_id]
        );

        res.json({ message: 'Reply sent and query resolved' });
    } catch (error) {
        res.status(500).json({ message: 'Error replying to query' });
    }
});

module.exports = router;
