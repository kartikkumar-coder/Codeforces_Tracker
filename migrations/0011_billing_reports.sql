CREATE TABLE IF NOT EXISTS billing_checkouts (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    live INTEGER NOT NULL CHECK (live IN (0, 1)),
    state TEXT NOT NULL CHECK (state IN ('pending', 'completed', 'expired')),
    session_id TEXT,
    checkout_url TEXT,
    UNIQUE (session_id, live)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_billing_pending_user
ON billing_checkouts(user_id, live) WHERE state = 'pending';
CREATE TABLE IF NOT EXISTS billing_purchases (
    payment_intent TEXT NOT NULL,
    user_id TEXT NOT NULL,
    session_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    live INTEGER NOT NULL CHECK (live IN (0, 1)),
    PRIMARY KEY (payment_intent, live),
    UNIQUE (session_id, live)
);
CREATE INDEX IF NOT EXISTS idx_billing_purchase_user ON billing_purchases(user_id, live);
CREATE TABLE IF NOT EXISTS billing_restrictions (
    payment_intent TEXT NOT NULL,
    live INTEGER NOT NULL CHECK (live IN (0, 1)),
    refunded INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (payment_intent, live)
);
CREATE TABLE IF NOT EXISTS billing_disputes (
    dispute_id TEXT NOT NULL,
    payment_intent TEXT NOT NULL,
    live INTEGER NOT NULL CHECK (live IN (0, 1)),
    blocked INTEGER NOT NULL,
    updated INTEGER NOT NULL,
    rank INTEGER NOT NULL,
    PRIMARY KEY (dispute_id, live)
);
CREATE INDEX IF NOT EXISTS idx_billing_dispute_intent ON billing_disputes(payment_intent, live, blocked);
CREATE TABLE IF NOT EXISTS billing_limits (
    user_id TEXT NOT NULL,
    action TEXT NOT NULL,
    window_start INTEGER NOT NULL,
    hits INTEGER NOT NULL,
    PRIMARY KEY (user_id, action)
);
CREATE TRIGGER IF NOT EXISTS remove_billing_on_account_removal
AFTER DELETE ON users BEGIN
    DELETE FROM billing_checkouts WHERE user_id = OLD.id;
    DELETE FROM billing_purchases WHERE user_id = OLD.id;
    DELETE FROM billing_limits WHERE user_id = OLD.id;
END;
