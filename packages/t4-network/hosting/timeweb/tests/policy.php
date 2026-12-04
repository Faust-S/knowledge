<?php
declare(strict_types=1);
require __DIR__ . '/../private/storage.php';
$passed=0;
function check(bool $ok): void { global $passed; if (!$ok) throw new RuntimeException('assertion'); $passed++; }
function reject(callable $fn,int $status,string $code): void {
    try { $fn(); } catch(CarrierError $e) { check($e->status===$status && $e->getMessage()===$code); return; }
    throw new RuntimeException('expected refusal');
}
$a=carrierOwner('TEST','https://id.test/realms/iwxa','a');
check(strlen($a)===64);
check($a===carrierOwner('TEST','https://id.test/realms/iwxa','a'));
check($a!==carrierOwner('TEST','https://id.test/realms/iwxa','b'));
check($a!==carrierOwner('PRODUCTION','https://id.test/realms/iwxa','a'));
check($a!==carrierOwner('TEST','https://other.test/realms/iwxa','a'));
reject(fn()=>carrierOwner('TEST','http://id.test','a'),401,'IDENTITY_REQUIRED');
$slot=str_repeat('a',32);
check(carrierSlot($slot)===$slot);
reject(fn()=>carrierSlot('../x'),400,'INVALID_SLOT');
check(carrierExpected(null,'*')===null);
check(carrierExpected('"'.$slot.'"',null)===$slot);
reject(fn()=>carrierExpected(null,null),428,'REVISION_REQUIRED');
reject(fn()=>carrierExpected('"'.$slot.'"','*'),428,'REVISION_REQUIRED');
reject(fn()=>carrierExpected('W/"'.$slot.'"',null),428,'REVISION_REQUIRED');
check(carrierFilename('Заказ.iwxa')==='Заказ.iwxa');
reject(fn()=>carrierFilename('../x.iwxa'),400,'INVALID_FILENAME');
reject(fn()=>carrierFilename("x\ny.iwxa"),400,'INVALID_FILENAME');
reject(fn()=>carrierFilename('x.zip'),400,'INVALID_FILENAME');
$bytes="PK\x03\x04sample";
check(carrierPayload($bytes,100)===['size_bytes'=>strlen($bytes),'sha256'=>hash('sha256',$bytes)]);
reject(fn()=>carrierPayload($bytes,2),413,'PACKAGE_SIZE');
reject(fn()=>carrierPayload('html',100),400,'PACKAGE_FORMAT');
carrierQuota(31,50,0,5,true,32,100);check(true);
carrierQuota(32,90,20,30,false,32,100);check(true);
reject(fn()=>carrierQuota(32,10,0,1,true,32,100),413,'ACCOUNT_QUOTA');
reject(fn()=>carrierQuota(1,99,0,2,true,32,100),413,'ACCOUNT_QUOTA');
echo "$passed policy checks PASS\n";
