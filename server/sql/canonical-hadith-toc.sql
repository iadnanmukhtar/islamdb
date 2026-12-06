CREATE TABLE IF NOT EXISTS hadith_canonical_topics (
  id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  parent_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ordinal INT UNSIGNED NOT NULL,
  title VARCHAR(512) NOT NULL,
  title_en VARCHAR(512) NOT NULL,
  FOREIGN KEY (parent_id) REFERENCES hadith_canonical_topics(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS hadith_toc_canonical (
  toc_id INT PRIMARY KEY,
  topic_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  FOREIGN KEY (toc_id) REFERENCES toc(id) ON DELETE CASCADE,
  FOREIGN KEY (topic_id) REFERENCES hadith_canonical_topics(id)
) ENGINE=InnoDB;
