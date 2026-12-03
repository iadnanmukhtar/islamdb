import {pool} from "../../../db.js";
let schemaPromise: Promise<void> | null = null;

async function ensureSchema() {
	if (schemaPromise) return schemaPromise;
	schemaPromise = pool.query(`CREATE TABLE IF NOT EXISTS hdith_toc_sharh (
		id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
		toc_id INT NOT NULL,
		book_id INT NULL,
		ordinal SMALLINT UNSIGNED NULL,
		source_id INT NOT NULL,
		source_entry_id INT NOT NULL,
		page_num INT NULL,
		title VARCHAR(255) NULL,
		title_en VARCHAR(255) NULL,
		text LONGTEXT NOT NULL,
		text_en LONGTEXT NULL,
		format VARCHAR(8) NOT NULL DEFAULT 'md',
		source_url VARCHAR(512) NOT NULL DEFAULT '',
		UNIQUE KEY hdith_toc_sharh_entry (toc_id, source_id, source_entry_id),
		KEY hdith_toc_sharh_source (source_id),
		CONSTRAINT hdith_toc_sharh_toc_fk FOREIGN KEY (toc_id) REFERENCES toc(id) ON DELETE CASCADE ON UPDATE CASCADE,
		CONSTRAINT hdith_toc_sharh_source_fk FOREIGN KEY (source_id) REFERENCES hdith_sharh_sources(id) ON DELETE CASCADE ON UPDATE CASCADE
	) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`).then(() => {}).catch(err => {
		schemaPromise = null;
		throw err;
	});
	return schemaPromise;
}

export default {ensureSchema};
