<?php
declare(strict_types=1);
require __DIR__ . '/../private/storage.php';
// Execute only against the dedicated blank TEST domain database after schema.sql.
$c = require $argv[1] ?? __DIR__ . '/../private/config.php';
if (($c['environment'] ?? '') !== 'TEST') throw new RuntimeException('TEST_ONLY');
$db = new PDO('mysql:host=localhost;dbname='.$c['db_name'].';charset=utf8mb4',$c['db_user'],$c['db_password'],
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_EMULATE_PREPARES=>false]);
$store = new CarrierStorage($db,1024,4096,2);
$a = hash('sha256',random_bytes(32));$b=hash('sha256',random_bytes(32));
$slot=bin2hex(random_bytes(16));$slot2=bin2hex(random_bytes(16));$slot3=bin2hex(random_bytes(16));
$bytes="PK\x03\x04fixture-a";$changed="PK\x03\x04fixture-b";$count=0;
function verify(bool $ok):void{global $count;if(!$ok)throw new RuntimeException('assertion');$count++;}
function blocked(callable $fn,int $status):void{try{$fn();}catch(CarrierError $e){verify($e->status===$status);return;}throw new RuntimeException('expected refusal');}
try{
    $r=$store->save($a,$slot,null,'one.iwxa',$bytes);
    verify($r['sha256']===hash('sha256',$bytes));
    verify($store->get($a,$slot)['payload']===$bytes);
    verify(count($store->list($a))===1);
    verify($store->list($b)===[]);
    blocked(fn()=>$store->get($b,$slot),404);
    blocked(fn()=>$store->save($b,$slot,$r['revision'],'one.iwxa',$changed),409);
    $same=$store->save($a,$slot,$r['revision'],'one.iwxa',$bytes);
    verify($same['revision']===$r['revision']);
    $next=$store->save($a,$slot,$r['revision'],'one.iwxa',$changed);
    verify($next['revision']!==$r['revision']);
    blocked(fn()=>$store->save($a,$slot,$r['revision'],'one.iwxa',$bytes),409);
    verify($store->get($a,$slot)['payload']===$changed);
    $other=$store->save($b,$slot,null,'other.iwxa',$bytes);
    verify($store->get($b,$slot)['payload']===$bytes);
    $r2=$store->save($a,$slot2,null,'two.iwxa',$bytes);
    blocked(fn()=>$store->save($a,$slot3,null,'three.iwxa',$bytes),413);
    blocked(fn()=>$store->remove($a,$slot,$r['revision']),409);
    $store->remove($a,$slot,$next['revision']);
    blocked(fn()=>$store->get($a,$slot),404);
    verify($store->get($b,$slot)['revision']===$other['revision']);
    $store->save($a,$slot3,null,'three.iwxa',$bytes);
    verify(count($store->list($a))===2);
    echo "$count MySQL carrier checks PASS\n";
}finally{
    $q=$db->prepare('DELETE FROM t4_archive WHERE owner_key IN (?,?)');$q->execute([$a,$b]);
    $q=$db->prepare('DELETE FROM t4_archive_namespace WHERE owner_key IN (?,?)');$q->execute([$a,$b]);
}
