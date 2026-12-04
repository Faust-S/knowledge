<?php
declare(strict_types=1);
ini_set('display_errors', '0');
header('Cache-Control: no-store, private');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('X-Robots-Tag: noindex, nofollow');
$private = dirname(__DIR__, 2) . '/t4-private';
require $private . '/storage.php';
function reply(array $value, int $status = 200): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}
try {
    $c = require $private . '/config.php';
    if (($c['enabled'] ?? false) !== true || ($c['environment'] ?? '') !== 'TEST') {
        throw new CarrierError(503, 'PILOT_DISABLED');
    }
    if (!is_string($c['origin']) || !preg_match('~\Ahttps://[a-z0-9.-]+\z~D', $c['origin']) ||
        !is_string($c['issuer']) || !preg_match('~\Ahttps://[a-z0-9.-]+/realms/[a-zA-Z0-9_-]+\z~D', $c['issuer']) ||
        !is_string($c['client_id']) || $c['client_id'] === '' ||
        !is_string($c['client_secret']) || $c['client_secret'] === '' ||
        !is_int($c['max_bytes']) || $c['max_bytes'] < 1 || $c['max_bytes'] > 8388608 ||
        !is_int($c['max_slots']) || $c['max_slots'] < 1 || $c['max_slots'] > 32 ||
        !is_int($c['max_total_bytes']) || $c['max_total_bytes'] < $c['max_bytes'] || $c['max_total_bytes'] > 67108864)
        throw new CarrierError(503, 'CONFIG_INVALID');
    if (($_SERVER['HTTPS'] ?? '') !== 'on' || ('https://' . ($_SERVER['HTTP_HOST'] ?? '')) !== $c['origin'])
        throw new CarrierError(400, 'ORIGIN_REQUIRED');
    ini_set('session.use_strict_mode','1');
    ini_set('session.use_only_cookies','1');
    session_name('__Host-iwxa_t4');
    session_set_cookie_params(['lifetime'=>0,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
    session_start();
    $action = $_GET['action'] ?? 'session';
    $method = $_SERVER['REQUEST_METHOD'] ?? '';
    $owner = null;
    if (is_array($_SESSION['carrier'] ?? null) && ($_SESSION['carrier']['expires'] ?? 0) > time() &&
        ($_SESSION['carrier']['issuer'] ?? '') === $c['issuer'] &&
        ($_SESSION['carrier']['client'] ?? '') === $c['client_id']) {
        $owner = carrierOwner($c['environment'],$c['issuer'],$_SESSION['carrier']['sub']);
    }
    if ($method === 'GET' && in_array($action, ['login','callback'], true)) {
        require $private . '/vendor/autoload.php';
        require $private . '/oidc.php';
        $oidc = new CarrierOidc($c);
        // Ignore cookies/POST fields as protocol parameters.
        $_REQUEST = $_GET;
        if ($action === 'login') {
            if (isset($_GET['code']) || isset($_GET['id_token']) || isset($_GET['error'])) throw new CarrierError(400,'LOGIN_QUERY');
            $_SESSION = [];
            session_regenerate_id(true);
            $_SESSION['login_started'] = time();
            $oidc->authenticate();
            throw new CarrierError(502,'OIDC_REDIRECT_FAILED');
        }
        if (!is_int($_SESSION['login_started'] ?? null) || time() - $_SESSION['login_started'] > 300 ||
            !is_string($_GET['code'] ?? null) || !is_string($_GET['state'] ?? null))
            throw new CarrierError(401,'LOGIN_EXPIRED');
        try {
            if (!$oidc->authenticate()) throw new CarrierError(401,'LOGIN_FAILED');
            $claims = $oidc->getVerifiedClaims();
            carrierOwner($c['environment'],$c['issuer'],$claims->sub);
            $_SESSION = [];
            session_regenerate_id(true);
            $_SESSION['carrier'] = ['issuer'=>$c['issuer'],'client'=>$c['client_id'],'sub'=>$claims->sub,
                'expires'=>min($claims->exp,time()+900),'csrf'=>bin2hex(random_bytes(32))];
            header('Location: /t4/', true, 303);
            exit;
        } catch (Throwable $e) {
            $_SESSION = [];
            throw new CarrierError(401,'LOGIN_FAILED');
        }
    }
    if ($method === 'GET' && $action === 'session') {
        reply(['authenticated'=>$owner!==null,'csrf'=>$owner!==null?$_SESSION['carrier']['csrf']:null,
            'max_bytes'=>$c['max_bytes']]);
    }
    if ($owner === null) throw new CarrierError(401,'LOGIN_REQUIRED');
    // Every authenticated request is bound to the session observed by this tab.
    // Reads need the same binding: a different account can sign in in another tab.
    if (in_array($method,['PUT','POST','DELETE'],true) || ($method === 'GET' && in_array($action,['list','download'],true))) {
        $csrf = $_SERVER['HTTP_X_IWXA_CSRF'] ?? '';
        if (($method !== 'GET' && ($_SERVER['HTTP_ORIGIN'] ?? '') !== $c['origin']) ||
            !is_string($csrf) || !hash_equals($_SESSION['carrier']['csrf'],$csrf))
            throw new CarrierError(403,'CSRF');
    }
    if ($method === 'POST' && $action === 'logout') {
        $_SESSION = [];
        session_destroy();
        setcookie(session_name(),'', ['expires'=>1,'path'=>'/','secure'=>true,'httponly'=>true,'samesite'=>'Lax']);
        reply(['authenticated'=>false]);
    }
    session_write_close();
    $db = new PDO('mysql:host=localhost;dbname=' . $c['db_name'] . ';charset=utf8mb4',
        $c['db_user'],$c['db_password'],[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES=>false]);
    $store = new CarrierStorage($db,$c['max_bytes'],$c['max_total_bytes'],$c['max_slots']);
    if ($method === 'GET' && $action === 'list') reply(['packages'=>$store->list($owner)]);
    if ($method === 'GET' && $action === 'download') {
        $row = $store->get($owner,carrierSlot($_GET['slot'] ?? null));
        header('Content-Type: application/octet-stream');
        header('Content-Disposition: attachment; filename="workspace.iwxa"; filename*=UTF-8\'\'' . rawurlencode($row['filename']));
        header('ETag: "' . $row['revision'] . '"');
        header('X-IWXA-SHA256: ' . $row['sha256']);
        header('Content-Length: ' . $row['size_bytes']);
        echo $row['payload']; exit;
    }
    if ($method === 'PUT' && $action === 'save') {
        if (($_SERVER['CONTENT_TYPE'] ?? '') !== 'application/octet-stream')
            throw new CarrierError(415,'CONTENT_TYPE');
        $expected = carrierExpected($_SERVER['HTTP_IF_MATCH'] ?? null,$_SERVER['HTTP_IF_NONE_MATCH'] ?? null);
        $rawName = $_SERVER['HTTP_X_IWXA_FILENAME'] ?? '';
        $filename = carrierFilename(rawurldecode($rawName));
        $bytes = file_get_contents('php://input',false,null,0,$c['max_bytes']+1);
        if ($bytes === false) throw new CarrierError(400,'READ_FAILED');
        reply($store->save($owner,carrierSlot($_GET['slot'] ?? null),$expected,$filename,$bytes));
    }
    if ($method === 'DELETE' && $action === 'remove') {
        $expected = carrierExpected($_SERVER['HTTP_IF_MATCH'] ?? null,$_SERVER['HTTP_IF_NONE_MATCH'] ?? null);
        if ($expected === null) throw new CarrierError(428,'REVISION_REQUIRED');
        $store->remove($owner,carrierSlot($_GET['slot'] ?? null),$expected);
        reply(['removed'=>true]);
    }
    throw new CarrierError(405,'METHOD_NOT_ALLOWED');
} catch (CarrierError $e) {
    reply(['error'=>$e->getMessage()],$e->status);
} catch (Throwable $e) {
    // No tokens, DB connection strings, archive contents or personal details.
    reply(['error'=>'SERVICE_UNAVAILABLE'],503);
}
