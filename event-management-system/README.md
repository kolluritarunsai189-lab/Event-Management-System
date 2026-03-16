# KLU Event Management System

A full-stack web application for managing college events at KL University. It supports three user roles — Admin, Organiser, and Participant — each with their own dashboard and capabilities.

---

## Tech Stack

- **Backend:** Node.js, Express.js
- **Database:** MySQL (mysql2 with connection pooling)
- **Auth:** JWT (jsonwebtoken) + bcryptjs
- **File Uploads:** Multer (posters, QR codes, payment proofs, certificates)
- **Payments:** Razorpay integration
- **Frontend:** Vanilla HTML, Bootstrap 5.3, plain CSS + JS

---

## Project Structure

```
event-management-system/
├── config/
│   └── db.js                  # MySQL connection pool
├── middleware/
│   └── authMiddleware.js      # JWT auth + role-based access control
├── routes/
│   ├── auth.js                # Login, register, organiser credential requests
│   ├── admin.js               # Admin-only routes
│   ├── organiser.js           # Organiser-only routes
│   └── participant.js         # Participant routes (some public)
├── views/
│   ├── login.html             # Login page (entry point)
│   ├── register.html          # Participant self-registration
│   ├── emailConsole.html      # Organiser credential request form
│   ├── adminDashboard.html    # Admin panel
│   ├── organiserDashboard.html# Organiser panel
│   └── participantDashboard.html # Participant panel
├── public/
│   ├── css/style.css          # Global styles
│   ├── js/main.js             # Shared JS utilities (fetchApi, auth, logout)
│   └── uploads/               # Uploaded files (gitignored)
│       ├── proofs/            # Payment proof images
│       └── certificates/      # Participant certificates
├── schema.sql                 # Full MySQL schema + default admin seed
├── server.js                  # Express app entry point
├── .env                       # Environment variables (not committed)
├── .env.example               # Env variable template
├── .gitignore
├── Procfile                   # For Render/Railway/Heroku deployment
└── package.json
```

---

## Roles & Features

### Admin
- Dashboard analytics (total events, organisers, participants, pending requests)
- Review and approve/reject organiser credential requests
- Directly add or delete organisers
- View all events, participants, registrations, and payment records

### Organiser
- Create events with poster, QR code, type, fee, venue, date/time, max capacity
- Optional Google Form link for external registration flow
- Edit and delete own events
- View registered participants with payment proof
- Upload certificates per participant (max 500 per event, max 5MB per file)
- Reply to and resolve participant queries
- Notifications sent to all participants on new event creation

### Participant
- Self-register with `@klu.ac.in` email only
- Browse and filter events by type (Workshop, Webinar, Hackathon, etc.)
- View event capacity bar and registration status
- Register for free events directly or paid events with transaction ID + proof upload
- View registered events and payment status
- Download certificates uploaded by organiser
- Raise issues/queries to organiser (certificate not received, registration issue, other)
- In-app notifications with unread badge count

---

## API Endpoints

### Auth — `/api/auth`
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/register` | Register participant (requires `@klu.ac.in` email) |
| POST | `/login` | Login for all roles, returns JWT |
| POST | `/request-credentials` | Submit organiser credential request with proof file |
| GET | `/request-status?email=` | Check credential request status (used on login page) |

### Admin — `/api/admin` *(JWT + admin role required)*
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/analytics` | Dashboard stats |
| GET | `/credential-requests` | All organiser requests |
| PUT | `/credential-requests/:id/accept` | Accept request → creates organiser account |
| PUT | `/credential-requests/:id/reject` | Reject request |
| POST | `/add-organiser` | Directly create organiser |
| GET | `/organisers` | List all organisers |
| DELETE | `/organisers/:id` | Delete organiser |
| GET | `/events` | All events with organiser name |
| GET | `/participants` | All participants |
| GET | `/payments` | All payment records |
| GET | `/all-registrations` | All event registrations |

### Organiser — `/api/organiser` *(JWT + organiser role required)*
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/events` | Create event (multipart: poster, qr_code) |
| GET | `/events` | Get own events |
| PUT | `/events/:id` | Update event |
| DELETE | `/events/:id` | Delete event |
| GET | `/events/:id/participants` | View registered participants |
| POST | `/events/:id/certificates` | Upload certificate for a participant |
| GET | `/events/:id/certificates` | List uploaded certificates |
| GET | `/queries` | View all participant queries for own events |
| PUT | `/queries/:id/reply` | Reply to a query (marks as resolved) |

### Participant — `/api/participant`
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| GET | `/events` | Public | Browse events (optional `?type=` filter) |
| GET | `/my-registrations` | Required | My registered events |
| POST | `/register/:eventId` | Required | Register for event (multipart: payment_proof) |
| GET | `/my-certificates` | Required | My certificates |
| GET | `/certificates/:id/download` | Required | Download certificate |
| POST | `/queries` | Required | Raise an issue |
| GET | `/my-queries` | Required | My submitted queries |
| GET | `/notifications` | Required | My notifications |
| GET | `/notifications/unread-count` | Required | Unread notification count |
| PUT | `/notifications/:id/read` | Required | Mark one as read |
| PUT | `/notifications/read-all` | Required | Mark all as read |

---

## Database Schema

Six tables: `users`, `events`, `registrations`, `certificates`, `queries`, `notifications`.

Run `schema.sql` to set up the database. It also seeds the default admin account.

```sql
mysql -u root -p < schema.sql
```

---

## Setup & Running Locally

**1. Clone and install dependencies**
```bash
git clone <repo-url>
cd event-management-system
npm install
```

**2. Create your `.env` file**
```bash
copy .env.example .env
```
Fill in your MySQL credentials and secrets (see `.env.example`).

**3. Set up the database**
```bash
mysql -u root -p < schema.sql
```

**4. Start the server**
```bash
npm start
```

Visit `http://localhost:5000`

For development with auto-restart:
```bash
npm run dev
```
*(requires `nodemon` — install with `npm install -D nodemon`)*

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `PORT` | Server port (default: 5000) |
| `NODE_ENV` | `development` or `production` |
| `DB_HOST` | MySQL host |
| `DB_USER` | MySQL username |
| `DB_PASSWORD` | MySQL password |
| `DB_NAME` | Database name (`event_system`) |
| `JWT_SECRET` | Secret key for signing JWTs |
| `RAZORPAY_KEY_ID` | Razorpay key ID |
| `RAZORPAY_KEY_SECRET` | Razorpay key secret |
| `ALLOWED_ORIGIN` | CORS allowed origin (production) |

---

## Deployment

The project includes a `Procfile` for platforms like Render, Railway, or Heroku.

**Steps:**
1. Push code to GitHub
2. Create a new web service on your platform pointing to the repo
3. Set all environment variables from `.env.example` in the platform dashboard
4. Use a cloud MySQL provider (PlanetScale, Railway MySQL, Aiven, etc.)
5. Run `schema.sql` against your cloud database once to initialize tables

The `start` script (`node server.js`) is used automatically by the platform.

---

## Default Admin Account

After running `schema.sql`, the default admin is seeded:

- **Email:** `kolluritarunsai189@gmail.com`
- **Password:** `Tharunsai@2686`

> Change this password immediately after first login in production.

---

## Notes

- Participants must register with a `@klu.ac.in` email address
- Organisers cannot self-register — they must submit a credential request and wait for admin approval
- Uploaded files are stored in `public/uploads/` and are excluded from version control via `.gitignore`
- JWT tokens expire after 1 day
- Certificate upload limit: 500 per event, 5MB per file
- Payment proof upload limit: 5MB per file
