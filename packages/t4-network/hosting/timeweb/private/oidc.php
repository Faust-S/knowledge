<?php
declare(strict_types=1);

use Jumbojett\OpenIDConnectClient;

// Use the pinned OIDC library for the protocol and cryptographic verification;
// narrow the pilot to Keycloak's exact configured endpoints, RS256 and PKCE S256.
final class CarrierOidc extends OpenIDConnectClient {
    private array $endpoints;
    public function __construct(private readonly array $config) {
        $issuer = $config['issuer'];
        parent::__construct($issuer, $config['client_id'], $config['client_secret']);
        $base = $issuer . '/protocol/openid-connect';
        $this->endpoints = [
            'authorization_endpoint' => $base . '/auth',
            'token_endpoint' => $base . '/token',
            'jwks_uri' => $base . '/certs',
        ];
        $this->providerConfigParam($this->endpoints + [
            'issuer' => $issuer, 'code_challenge_methods_supported' => ['S256'],
            'token_endpoint_auth_methods_supported' => ['client_secret_basic'],
        ]);
        $this->setRedirectURL($config['origin'] . '/t4/api.php?action=callback');
        $this->setCodeChallengeMethod('S256');
        $this->setIssuerValidator(fn(string $iss): bool => hash_equals($issuer, $iss));
        $this->setAllowImplicitFlow(false);
    }
    protected function requestTokens(string $code, array $headers = []) {
        $state = $_GET['state'] ?? null;
        $expected = $this->getState();
        if (!is_string($state) || !is_string($expected) || !hash_equals($expected, $state) ||
            !is_string($this->getCodeVerifier()) || strlen($this->getCodeVerifier()) < 43) {
            throw new CarrierError(401, 'OIDC_STATE_OR_PKCE');
        }
        return parent::requestTokens($code, $headers);
    }
    public function verifyJWTSignature(string $jwt): bool {
        $parts = explode('.', $jwt);
        if (count($parts) !== 3) return false;
        $header = $this->decodeJWT($jwt);
        if (!is_object($header) || ($header->alg ?? null) !== 'RS256' ||
            !is_string($header->kid ?? null) || $header->kid === '' ||
            isset($header->jwk) || isset($header->jku) || isset($header->x5u) || isset($header->crit)) return false;
        return parent::verifyJWTSignature($jwt);
    }
    protected function verifyJWTClaims($claims, ?string $accessToken = null): bool {
        $client = $this->config['client_id'];
        $aud = $claims->aud ?? null;
        $nonce = $this->getNonce();
        if (!is_object($claims) || ($claims->iss ?? null) !== $this->config['issuer'] ||
            !is_string($claims->sub ?? null) || $claims->sub === '' ||
            !is_string($nonce) || $nonce === '' ||
            !is_string($claims->nonce ?? null) || !hash_equals($nonce, $claims->nonce) ||
            !is_int($claims->exp ?? null) || $claims->exp <= time() ||
            !is_int($claims->iat ?? null) || $claims->iat > time() + 30 ||
            !($aud === $client || (is_array($aud) && in_array($client, $aud, true))) ||
            (is_array($aud) && count($aud) > 1 && ($claims->azp ?? null) !== $client) ||
            (isset($claims->azp) && $claims->azp !== $client)) return false;
        return parent::verifyJWTClaims($claims, $accessToken);
    }
    // The pinned library follows redirects by default. Do not forward client
    // credentials or trust remote keys from a redirected endpoint.
    protected function fetchURL(string $url, ?string $post_body = null, array $headers = []) {
        if (!in_array($url, [$this->endpoints['token_endpoint'], $this->endpoints['jwks_uri']], true))
            throw new CarrierError(502, 'OIDC_ENDPOINT_DENIED');
        $ch = curl_init($url);
        if ($ch === false) throw new CarrierError(502, 'OIDC_UNAVAILABLE');
        $bytes = '';
        try {
            curl_setopt_array($ch, [
                CURLOPT_FOLLOWLOCATION => false, CURLOPT_SSL_VERIFYPEER => true,
                CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 15,
                CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
                CURLOPT_WRITEFUNCTION => static function ($handle, string $chunk) use (&$bytes): int {
                    if (strlen($bytes) + strlen($chunk) > 1048576) return 0;
                    $bytes .= $chunk;
                    return strlen($chunk);
                },
            ]);
            if ($post_body !== null) {
                curl_setopt($ch, CURLOPT_POST, true);
                curl_setopt($ch, CURLOPT_POSTFIELDS, $post_body);
                $headers[] = 'Content-Type: application/x-www-form-urlencoded';
            }
            curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
            if (curl_exec($ch) === false || curl_getinfo($ch, CURLINFO_RESPONSE_CODE) !== 200)
                throw new CarrierError(502, 'OIDC_UNAVAILABLE');
            return $bytes;
        } finally { curl_close($ch); }
    }
}
