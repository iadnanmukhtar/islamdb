CREATE TABLE IF NOT EXISTS hadith_canonical_nodes (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  parent_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ordinal INT UNSIGNED NOT NULL UNIQUE,
  title VARCHAR(512) NOT NULL,
  title_en VARCHAR(512) NOT NULL,
  FOREIGN KEY (parent_id) REFERENCES hadith_canonical_nodes(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hadith_canonical_assignments (
  toc_id INT PRIMARY KEY,
  topic_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  FOREIGN KEY (toc_id) REFERENCES toc(id) ON DELETE CASCADE,
  FOREIGN KEY (topic_id) REFERENCES hadith_canonical_nodes(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS hadith_canonical_sources (
  book_id INT PRIMARY KEY,
  ordinal INT UNSIGNED NOT NULL UNIQUE,
  heading_digest CHAR(64) CHARACTER SET ascii NOT NULL,
  FOREIGN KEY (book_id) REFERENCES books(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS hadith_canonical_revisions (
  id TINYINT PRIMARY KEY,
  revision BIGINT UNSIGNED NOT NULL
) ENGINE=InnoDB;

CREATE TRIGGER IF NOT EXISTS canonical_nodes_insert AFTER INSERT ON hadith_canonical_nodes
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;

CREATE TRIGGER IF NOT EXISTS canonical_nodes_update AFTER UPDATE ON hadith_canonical_nodes
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;

CREATE TRIGGER IF NOT EXISTS canonical_nodes_delete AFTER DELETE ON hadith_canonical_nodes
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;

CREATE TRIGGER IF NOT EXISTS canonical_sources_insert AFTER INSERT ON hadith_canonical_sources
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;

CREATE TRIGGER IF NOT EXISTS canonical_sources_update AFTER UPDATE ON hadith_canonical_sources
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;

CREATE TRIGGER IF NOT EXISTS canonical_sources_delete AFTER DELETE ON hadith_canonical_sources
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;

CREATE TRIGGER IF NOT EXISTS canonical_assignments_insert AFTER INSERT ON hadith_canonical_assignments
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;

CREATE TRIGGER IF NOT EXISTS canonical_assignments_update AFTER UPDATE ON hadith_canonical_assignments
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;

CREATE TRIGGER IF NOT EXISTS canonical_assignments_delete AFTER DELETE ON hadith_canonical_assignments
FOR EACH ROW UPDATE hadith_canonical_revisions SET revision=revision+1 WHERE id=1;
