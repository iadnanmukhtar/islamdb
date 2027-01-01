-- Apply before starting readers with native fourth-level support.
-- Physical and virtual reports retain their leaf via tocId.
ALTER TABLE toc ADD COLUMN h4 DECIMAL(10,2) NULL INVISIBLE, ALGORITHM=INSTANT;
