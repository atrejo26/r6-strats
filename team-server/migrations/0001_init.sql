-- A team strat book, end-to-end encrypted: the browser encrypts every strat before it is sent
-- (src/model/team-crypto.ts), so this database, and whoever runs it, holds only the values below.
-- It can't read a team's name, PIN, recovery code or any strat.
CREATE TABLE teams (
  account TEXT PRIMARY KEY,       -- SHA-256 of the team's name, made in the browser
  proof_hash TEXT NOT NULL,       -- hash of a value derived from the PIN; it can't decrypt anything
  recovery_hash TEXT NOT NULL,    -- the same for the recovery code
  key_pin TEXT NOT NULL,          -- the team key, encrypted in the browser with the PIN
  key_recovery TEXT NOT NULL,     -- the team key, encrypted in the browser with the recovery code
  revision INTEGER NOT NULL DEFAULT 0  -- goes up by one with every change to the book
);
CREATE TABLE strats (
  account TEXT NOT NULL REFERENCES teams(account) ON DELETE CASCADE,
  id TEXT NOT NULL,               -- a random id made in the browser
  data TEXT,                      -- the strat, compressed and encrypted; NULL once deleted
  revision INTEGER NOT NULL,      -- the book's revision when this strat last changed
  PRIMARY KEY (account, id)
);
CREATE INDEX strats_since ON strats(account, revision);
CREATE TABLE sessions (
  token TEXT PRIMARY KEY,         -- a hash of the session token, never the token
  account TEXT NOT NULL REFERENCES teams(account) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions(expires);
CREATE TABLE attempts (key TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
