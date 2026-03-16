-- Create Database (Usually done via Supabase dashboard directly)
-- CREATE DATABASE IF NOT EXISTS event_system;

-- Users Table
DROP TYPE IF EXISTS user_role CASCADE;
CREATE TYPE user_role AS ENUM ('admin', 'organiser', 'participant');

CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role user_role NOT NULL,
    payment_details TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Events Table
DROP TYPE IF EXISTS event_category CASCADE;
CREATE TYPE event_category AS ENUM ('Workshop', 'Webinar', 'Hackathon', 'Seminar', 'Competition', 'Cultural Event', 'Technical Event');

CREATE TABLE IF NOT EXISTS events (
    id SERIAL PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    date DATE NOT NULL,
    time TIME NOT NULL,
    venue VARCHAR(255) NOT NULL,
    fee DECIMAL(10, 2) DEFAULT 0.00,
    event_type event_category DEFAULT 'Workshop',
    max_registrations INT DEFAULT 100,
    google_form_link VARCHAR(255),
    poster_url VARCHAR(255),
    qr_code_url VARCHAR(255),
    organiser_id INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (organiser_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Registrations Table
DROP TYPE IF EXISTS payment_status_type CASCADE;
CREATE TYPE payment_status_type AS ENUM ('pending', 'completed');

CREATE TABLE IF NOT EXISTS registrations (
    id SERIAL PRIMARY KEY,
    event_id INT NOT NULL,
    participant_id INT NOT NULL,
    payment_status payment_status_type DEFAULT 'pending',
    transaction_id VARCHAR(255),
    payment_proof_url VARCHAR(255),
    registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (participant_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE (event_id, participant_id)
);

-- Certificates Table
CREATE TABLE IF NOT EXISTS certificates (
    id SERIAL PRIMARY KEY,
    event_id INT NOT NULL,
    participant_id INT NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    original_name VARCHAR(255),
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (participant_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE (event_id, participant_id)
);

-- Queries Table
DROP TYPE IF EXISTS issue_category CASCADE;
CREATE TYPE issue_category AS ENUM ('Certificate not received', 'Registration issue', 'Other');

DROP TYPE IF EXISTS query_status CASCADE;
CREATE TYPE query_status AS ENUM ('open', 'resolved');

CREATE TABLE IF NOT EXISTS queries (
    id SERIAL PRIMARY KEY,
    event_id INT NOT NULL,
    participant_id INT NOT NULL,
    issue_type issue_category NOT NULL,
    description TEXT NOT NULL,
    reply TEXT,
    status query_status DEFAULT 'open',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    replied_at TIMESTAMP NULL,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (participant_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Notifications Table
CREATE TABLE IF NOT EXISTS notifications (
    id SERIAL PRIMARY KEY,
    user_id INT,
    message TEXT NOT NULL,
    event_id INT,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Credential Requests Table
DROP TYPE IF EXISTS credential_status CASCADE;
CREATE TYPE credential_status AS ENUM ('pending', 'accepted', 'rejected');

CREATE TABLE IF NOT EXISTS credential_requests (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL,
    password VARCHAR(255) NOT NULL,
    proof_file VARCHAR(255),
    reason TEXT,
    status credential_status DEFAULT 'pending',
    admin_message TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processed_at TIMESTAMP NULL
);

-- Insert Default Admin (Password: Tharunsai@2686)
INSERT INTO users (name, email, password, role) 
VALUES ('System Admin', 'kolluritarunsai189@gmail.com', '$2b$10$Tobcbd4IWoDH1HjWdIsQjeyPkUhn.H9gXismUeKTU6tYxulBafjIS', 'admin')
ON CONFLICT (email) DO NOTHING;
