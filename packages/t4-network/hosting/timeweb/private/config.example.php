<?php
declare(strict_types=1);
// Copy to config.php OUTSIDE the document root. Never commit real credentials.
return [
    'enabled' => false,
    'environment' => 'TEST',
    'issuer' => 'https://id.example.test/realms/iwxa',
    'origin' => 'https://domain.example.test',
    'client_id' => 'replace-after-registration',
    'client_secret' => '',
    'db_name' => '',
    'db_user' => '',
    'db_password' => '',
    'max_bytes' => 8388608,
    'max_total_bytes' => 67108864,
    'max_slots' => 32,
];
