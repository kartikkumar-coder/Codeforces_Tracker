-- Public derived indexes. Source changes invalidate generations, including writes from older Workers.
CREATE TABLE IF NOT EXISTS practice_catalog_generation (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    generation TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS practice_catalog_index (
    filter_key TEXT PRIMARY KEY,
    generation TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at REAL NOT NULL
);

CREATE TRIGGER IF NOT EXISTS practice_catalog_source_insert AFTER INSERT ON cache
WHEN NEW.key = 'cf:problemset.problems:{}' BEGIN
    DELETE FROM practice_catalog_index;
    INSERT OR REPLACE INTO practice_catalog_generation (id, generation)
    VALUES (1, lower(hex(randomblob(16))));
END;

CREATE TRIGGER IF NOT EXISTS practice_catalog_source_update AFTER UPDATE ON cache
WHEN OLD.key = 'cf:problemset.problems:{}' OR NEW.key = 'cf:problemset.problems:{}' BEGIN
    DELETE FROM practice_catalog_index;
    DELETE FROM practice_catalog_generation WHERE id = 1;
    INSERT OR REPLACE INTO practice_catalog_generation (id, generation)
    SELECT 1, lower(hex(randomblob(16))) WHERE NEW.key = 'cf:problemset.problems:{}';
END;

CREATE TRIGGER IF NOT EXISTS practice_catalog_source_delete AFTER DELETE ON cache
WHEN OLD.key = 'cf:problemset.problems:{}' BEGIN
    DELETE FROM practice_catalog_index;
    DELETE FROM practice_catalog_generation WHERE id = 1;
END;

INSERT OR IGNORE INTO practice_catalog_generation (id, generation)
SELECT 1, lower(hex(randomblob(16))) FROM cache WHERE key = 'cf:problemset.problems:{}';