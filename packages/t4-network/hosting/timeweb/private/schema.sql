-- Private archive transport only. No original Kernel objects or grants.
CREATE TABLE IF NOT EXISTS t4_archive_namespace (
  owner_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  PRIMARY KEY (owner_key)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS t4_archive (
  owner_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  slot_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  revision CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  filename VARCHAR(200) CHARACTER SET utf8mb4 NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  payload LONGBLOB NOT NULL,
  updated_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (owner_key, slot_id),
  CONSTRAINT t4_archive_namespace_fk FOREIGN KEY (owner_key)
    REFERENCES t4_archive_namespace(owner_key)
) ENGINE=InnoDB;
