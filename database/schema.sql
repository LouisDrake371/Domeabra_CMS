
-- ==========================================
-- DOMEABRA CHURCH MANAGEMENT SYSTEM
-- Initial Database Schema
-- PostgreSQL 18
-- ==========================================

-- 1. USER ACCOUNTS
CREATE TABLE IF NOT EXISTS users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(30) NOT NULL DEFAULT 'worker'
        CHECK (role IN (
            'admin',
            'pastor',
            'accountant',
            'secretary',
            'worker'
        )),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 2. CHURCH MEMBERS
CREATE TABLE IF NOT EXISTS members (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    membership_number VARCHAR(30) UNIQUE NOT NULL,
    first_name VARCHAR(80) NOT NULL,
    last_name VARCHAR(80) NOT NULL,
    other_names VARCHAR(100),
    gender VARCHAR(20)
        CHECK (gender IN ('male', 'female', 'other')),
    date_of_birth DATE,
    phone VARCHAR(30),
    email VARCHAR(150),
    address TEXT,
    occupation VARCHAR(100),
    marital_status VARCHAR(30),
    membership_status VARCHAR(30) DEFAULT 'active'
        CHECK (membership_status IN (
            'active',
            'inactive',
            'transferred',
            'deceased'
        )),
    joined_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. DEPARTMENTS AND MINISTRIES
CREATE TABLE IF NOT EXISTS departments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    department_name VARCHAR(120) NOT NULL UNIQUE,
    description TEXT,
    leader_id BIGINT REFERENCES members(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 4. MEMBER DEPARTMENT RELATIONSHIPS
CREATE TABLE IF NOT EXISTS member_departments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(member_id, department_id)
);

-- 5. CHURCH SERVICES
CREATE TABLE IF NOT EXISTS services (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_name VARCHAR(120) NOT NULL,
    service_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    location VARCHAR(150),
    description TEXT,
    recorded_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 6. SERVICE ATTENDANCE
CREATE TABLE IF NOT EXISTS attendance (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    service_id BIGINT NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    attendance_status VARCHAR(20) DEFAULT 'present'
        CHECK (attendance_status IN (
            'present',
            'absent',
            'excused'
        )),
    recorded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(service_id, member_id)
);

-- 7. CHURCH EVENTS
CREATE TABLE IF NOT EXISTS events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_name VARCHAR(150) NOT NULL,
    description TEXT,
    event_date DATE NOT NULL,
    start_time TIME,
    end_time TIME,
    location VARCHAR(150),
    created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 8. EVENT REGISTRATIONS
CREATE TABLE IF NOT EXISTS event_registrations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
    registration_date TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(event_id, member_id)
);

-- 9. PASTORAL CARE RECORDS
CREATE TABLE IF NOT EXISTS pastoral_care_records (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    member_id BIGINT NOT NULL REFERENCES members(id) ON DELETE RESTRICT,
    assigned_to BIGINT REFERENCES users(id) ON DELETE SET NULL,
    care_type VARCHAR(50) NOT NULL
        CHECK (care_type IN (
            'counselling',
            'prayer_request',
            'pastoral_visit',
            'follow_up',
            'other'
        )),
    description TEXT NOT NULL,
    care_date TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    follow_up_date DATE,
    status VARCHAR(30) DEFAULT 'open'
        CHECK (status IN (
            'open',
            'in_progress',
            'completed'
        )),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 10. FINANCIAL TRANSACTIONS
CREATE TABLE IF NOT EXISTS financial_transactions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transaction_reference VARCHAR(50) UNIQUE NOT NULL,
    transaction_type VARCHAR(20) NOT NULL
        CHECK (transaction_type IN ('income', 'expense')),
    category VARCHAR(80) NOT NULL,
    amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(30)
        CHECK (payment_method IN (
            'cash',
            'mobile_money',
            'bank_transfer',
            'cheque',
            'other'
        )),
    member_id BIGINT REFERENCES members(id) ON DELETE SET NULL,
    description TEXT,
    transaction_date DATE DEFAULT CURRENT_DATE,
    recorded_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 11. AUDIT LOGS
CREATE TABLE IF NOT EXISTS audit_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(100) NOT NULL,
    table_name VARCHAR(100),
    record_id BIGINT,
    details JSONB,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 12. CHURCH SETTINGS
CREATE TABLE IF NOT EXISTS church_settings (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    church_name VARCHAR(150) NOT NULL,
    address TEXT,
    phone VARCHAR(30),
    email VARCHAR(150),
    logo_url TEXT,
    currency VARCHAR(10) DEFAULT 'GHS',
    timezone VARCHAR(60) DEFAULT 'Africa/Accra',
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- DATABASE INDEXES
-- ==========================================

CREATE INDEX IF NOT EXISTS idx_members_name
ON members(last_name, first_name);

CREATE INDEX IF NOT EXISTS idx_members_phone
ON members(phone);

CREATE INDEX IF NOT EXISTS idx_attendance_service
ON attendance(service_id);

CREATE INDEX IF NOT EXISTS idx_attendance_member
ON attendance(member_id);

CREATE INDEX IF NOT EXISTS idx_transactions_date
ON financial_transactions(transaction_date);

CREATE INDEX IF NOT EXISTS idx_transactions_type
ON financial_transactions(transaction_type);

CREATE INDEX IF NOT EXISTS idx_pastoral_member
ON pastoral_care_records(member_id);

CREATE INDEX IF NOT EXISTS idx_pastoral_assigned
ON pastoral_care_records(assigned_to);

CREATE INDEX IF NOT EXISTS idx_audit_user
ON audit_logs(user_id);

-- ==========================================
-- END OF INITIAL SCHEMA
-- ==========================================
