-- Access codes and owner commands that have been used (src/access.ts): each works once. Only a
-- random id is kept, never the code, and the row goes once the code would have expired anyway.
CREATE TABLE spent (id TEXT PRIMARY KEY, until INTEGER NOT NULL);
CREATE INDEX spent_expiry ON spent(until);
