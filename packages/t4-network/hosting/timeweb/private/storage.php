<?php
declare(strict_types=1);

final class CarrierError extends RuntimeException {
    public function __construct(public readonly int $status, string $code) {
        parent::__construct($code);
    }
}
function carrierOwner(string $environment, string $issuer, string $subject): string {
    if (!in_array($environment, ['TEST', 'PRODUCTION'], true) ||
        !str_starts_with($issuer, 'https://') || $subject === '' || strlen($subject) > 255) {
        throw new CarrierError(401, 'IDENTITY_REQUIRED');
    }
    return hash('sha256', json_encode([$environment, $issuer, $subject], JSON_THROW_ON_ERROR));
}
function carrierSlot(mixed $value): string {
    if (!is_string($value) || preg_match('/\A[a-f0-9]{32}\z/D', $value) !== 1) {
        throw new CarrierError(400, 'INVALID_SLOT');
    }
    return $value;
}
function carrierExpected(mixed $match, mixed $noneMatch): ?string {
    if ($match === null && $noneMatch === '*') return null;
    if ($noneMatch === null && is_string($match) &&
        preg_match('/\A"([a-f0-9]{32})"\z/D', $match, $m) === 1) return $m[1];
    throw new CarrierError(428, 'REVISION_REQUIRED');
}
function carrierFilename(mixed $value): string {
    if (!is_string($value) || strlen($value) > 200 || !preg_match('//u', $value) ||
        !str_ends_with(strtolower($value), '.iwxa') ||
        preg_match('~[\x00-\x1f\x7f/\\\\]~', $value)) {
        throw new CarrierError(400, 'INVALID_FILENAME');
    }
    return $value;
}
function carrierPayload(string $bytes, int $maxBytes): array {
    $size = strlen($bytes);
    if ($size === 0 || $size > $maxBytes) throw new CarrierError(413, 'PACKAGE_SIZE');
    // A transport check only. Original Exchange validates the archive on import.
    if (!str_starts_with($bytes, "PK\x03\x04")) throw new CarrierError(400, 'PACKAGE_FORMAT');
    return ['size_bytes' => $size, 'sha256' => hash('sha256', $bytes)];
}
function carrierQuota(int $slots, int $total, int $prior, int $next, bool $isNew, int $maxSlots, int $maxTotal): void {
    if ($slots + ($isNew ? 1 : 0) > $maxSlots || $total - $prior + $next > $maxTotal) {
        throw new CarrierError(413, 'ACCOUNT_QUOTA');
    }
}

final class CarrierStorage {
    public function __construct(
        private readonly PDO $db, private readonly int $maxBytes,
        private readonly int $maxTotal, private readonly int $maxSlots
    ) {}
    private function row(string $owner, string $slot, bool $payload = false): ?array {
        $q = $this->db->prepare('SELECT slot_id, revision, sha256, filename, size_bytes, updated_at' .
            ($payload ? ', payload' : '') . ' FROM t4_archive WHERE owner_key=? AND slot_id=?');
        $q->execute([$owner, $slot]);
        $row = $q->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }
    public function list(string $owner): array {
        $q = $this->db->prepare('SELECT slot_id, revision, sha256, filename, size_bytes, updated_at
            FROM t4_archive WHERE owner_key=? ORDER BY updated_at DESC, slot_id LIMIT ' . $this->maxSlots);
        $q->execute([$owner]);
        return $q->fetchAll(PDO::FETCH_ASSOC);
    }
    public function get(string $owner, string $slot): array {
        $row = $this->row($owner, carrierSlot($slot), true);
        if ($row === null) throw new CarrierError(404, 'NOT_FOUND');
        if (strlen($row['payload']) !== (int)$row['size_bytes'] ||
            !hash_equals($row['sha256'], hash('sha256', $row['payload']))) {
            throw new CarrierError(500, 'STORED_BYTES_MISMATCH');
        }
        return $row;
    }
    public function save(string $owner, string $slot, ?string $expected, string $filename, string $bytes): array {
        $slot = carrierSlot($slot);
        $filename = carrierFilename($filename);
        $metadata = carrierPayload($bytes, $this->maxBytes);
        $this->db->beginTransaction();
        try {
            // Serialize only this account's uploads, not the whole domain.
            $q = $this->db->prepare('INSERT INTO t4_archive_namespace(owner_key) VALUES (?)
                ON DUPLICATE KEY UPDATE owner_key=owner_key');
            $q->execute([$owner]);
            $q = $this->db->prepare('SELECT owner_key FROM t4_archive_namespace WHERE owner_key=? FOR UPDATE');
            $q->execute([$owner]); $q->fetchColumn(); $q->closeCursor();
            $old = $this->row($owner, $slot);
            if (($old === null && $expected !== null) ||
                ($old !== null && ($expected === null || !hash_equals($old['revision'], $expected)))) {
                throw new CarrierError(409, 'REVISION_CONFLICT');
            }
            if ($old !== null && hash_equals($old['sha256'], $metadata['sha256']) &&
                $old['filename'] === $filename) {
                $persisted = $this->get($owner, $slot);
                unset($persisted['payload']);
                $this->db->commit();
                return $persisted;
            }
            $q = $this->db->prepare('SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes),0) AS total
                FROM t4_archive WHERE owner_key=?');
            $q->execute([$owner]); $usage = $q->fetch(PDO::FETCH_ASSOC);
            carrierQuota((int)$usage['n'], (int)$usage['total'], (int)($old['size_bytes'] ?? 0),
                $metadata['size_bytes'], $old === null, $this->maxSlots, $this->maxTotal);
            $revision = bin2hex(random_bytes(16));
            if ($old === null) {
                $q = $this->db->prepare('INSERT INTO t4_archive
                    (owner_key,slot_id,revision,sha256,filename,size_bytes,payload) VALUES (?,?,?,?,?,?,?)');
                $q->execute([$owner,$slot,$revision,$metadata['sha256'],$filename,$metadata['size_bytes'],$bytes]);
            } else {
                $q = $this->db->prepare('UPDATE t4_archive SET revision=?,sha256=?,filename=?,size_bytes=?,
                    payload=?,updated_at=CURRENT_TIMESTAMP(6) WHERE owner_key=? AND slot_id=? AND revision=?');
                $q->execute([$revision,$metadata['sha256'],$filename,$metadata['size_bytes'],$bytes,$owner,$slot,$expected]);
                if ($q->rowCount() !== 1) throw new CarrierError(409, 'REVISION_CONFLICT');
            }
            $saved = $this->get($owner, $slot);
            if ($saved['revision'] !== $revision || !hash_equals($metadata['sha256'],$saved['sha256'])) {
                throw new CarrierError(500, 'READBACK_FAILED');
            }
            unset($saved['payload']);
            $this->db->commit();
            return $saved;
        } catch (Throwable $e) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $e;
        }
    }
    public function remove(string $owner, string $slot, string $expected): void {
        $slot = carrierSlot($slot);
        // The same account lock orders removals with saves and quota checks.
        $this->db->beginTransaction();
        try {
            $q = $this->db->prepare('SELECT owner_key FROM t4_archive_namespace WHERE owner_key=? FOR UPDATE');
            $q->execute([$owner]); $q->fetchColumn(); $q->closeCursor();
            $row = $this->row($owner, $slot);
            if ($row === null) throw new CarrierError(404, 'NOT_FOUND');
            if (!hash_equals($row['revision'], $expected)) throw new CarrierError(409, 'REVISION_CONFLICT');
            $q = $this->db->prepare('DELETE FROM t4_archive WHERE owner_key=? AND slot_id=? AND revision=?');
            $q->execute([$owner,$slot,$expected]);
            if ($q->rowCount() !== 1 || $this->row($owner,$slot) !== null)
                throw new CarrierError(500, 'DELETE_READBACK_FAILED');
            $this->db->commit();
        } catch (Throwable $e) {
            if ($this->db->inTransaction()) $this->db->rollBack();
            throw $e;
        }
    }
}
