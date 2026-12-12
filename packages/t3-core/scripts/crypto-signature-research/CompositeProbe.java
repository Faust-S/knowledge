import java.nio.file.*;
import java.security.*;
import java.security.spec.*;
import java.security.cert.*;
import java.io.*;
import java.util.*;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.bouncycastle.jcajce.spec.ContextParameterSpec;
import org.bouncycastle.asn1.ASN1ObjectIdentifier;
import org.bouncycastle.asn1.x509.AlgorithmIdentifier;
import org.bouncycastle.asn1.x509.SubjectPublicKeyInfo;
import org.bouncycastle.asn1.pkcs.PrivateKeyInfo;

public final class CompositeProbe {
 static final String ALG="MLDSA65-Ed25519-SHA512", OID="1.3.6.1.5.5.7.6.48";
 static final int PK=1984, SIG=3373, SPLIT_PK=1952, SPLIT_SIG=3309;
 static final Provider BC=new BouncyCastleProvider();
 static int checks=0;
 static void check(String name,boolean ok){if(!ok)throw new AssertionError(name);checks++;System.out.println("PASS "+name);}
 static byte[] load(Path dir,String name)throws Exception{return Files.readAllBytes(dir.resolve(name));}
 static byte[] mutate(byte[] b,int i){byte[] c=b.clone();c[i]^=1;return c;}
 static byte[] splice(byte[] a,byte[] b,int offset){byte[] c=a.clone();System.arraycopy(b,offset,c,offset,c.length-offset);return c;}
 static String oid(PublicKey k)throws Exception{return SubjectPublicKeyInfo.getInstance(k.getEncoded()).getAlgorithm().getAlgorithm().getId();}
 static byte[] raw(PublicKey k)throws Exception{return SubjectPublicKeyInfo.getInstance(k.getEncoded()).getPublicKeyData().getBytes();}
 static PublicKey parse(byte[] raw)throws Exception{
   if(raw.length!=PK)throw new InvalidKeySpecException("bad composite public key length");
   return KeyFactory.getInstance(ALG,BC).generatePublic(new X509EncodedKeySpec(new SubjectPublicKeyInfo(new AlgorithmIdentifier(new ASN1ObjectIdentifier(OID)),raw).getEncoded()));
 }
 static boolean verify(PublicKey k,byte[] msg,byte[] ctx,byte[] sig)throws Exception{
   Signature v=Signature.getInstance(ALG,BC);v.initVerify(k);v.setParameter(new ContextParameterSpec(ctx));v.update(msg);
   try{return v.verify(sig);}catch(SignatureException e){return false;}
 }
 static byte[] sign(PrivateKey k,byte[] msg,byte[] ctx)throws Exception{
   Signature s=Signature.getInstance(ALG,BC);s.initSign(k,new SecureRandom());s.setParameter(new ContextParameterSpec(ctx));s.update(msg);return s.sign();
 }
 static void rejectContext(PublicKey k,byte[] msg,byte[] sig)throws Exception{
   try{verify(k,msg,new byte[256],sig);throw new AssertionError("oversized context accepted");}catch(InvalidAlgorithmParameterException|IllegalArgumentException expected){check("oversized context rejected",true);}
 }
 public static void main(String[] args)throws Exception{
   Security.addProvider(BC);
   System.out.println("PROVIDER "+BC.getName()+" "+BC.getInfo());
   KeyPairGenerator gen=KeyPairGenerator.getInstance(ALG,BC);KeyPair a=gen.generateKeyPair(),b=gen.generateKeyPair();
   System.out.println("GENERATED_OID "+oid(a.getPublic()));
   System.out.println("GENERATED_RAW_KEY_BYTES "+raw(a.getPublic()).length);
   byte[] msg="iwxa synthetic signature probe".getBytes(java.nio.charset.StandardCharsets.UTF_8),ctx="IWXA-RESEARCH-ONLY".getBytes(java.nio.charset.StandardCharsets.UTF_8);
   byte[] s=sign(a.getPrivate(),msg,ctx);
   check("generated composite roundtrip",verify(a.getPublic(),msg,ctx,s));
   check("changed message rejected",!verify(a.getPublic(),mutate(msg,0),ctx,s));
   check("changed context rejected",!verify(a.getPublic(),msg,mutate(ctx,0),s));
   check("wrong composite key rejected",!verify(b.getPublic(),msg,ctx,s));
   if(args.length==1&&args[0].equals("--inspect")){System.out.println("LOCAL_INSPECTION_ONLY checks="+checks+" finalOid="+OID.equals(oid(a.getPublic()))+" signatureBytes="+s.length);return;}
   if(args.length!=1)throw new IllegalArgumentException("expected vector directory");
   Path dir=Path.of(args[0]);byte[] m=load(dir,"m.bin"),c=load(dir,"ctx.bin"),pk=load(dir,"pk.bin"),s0=load(dir,"s.bin"),sc=load(dir,"sWithContext.bin"),empty=new byte[0];
   check("generated RFC OID",OID.equals(oid(a.getPublic()))&&OID.equals(oid(b.getPublic())));
   check("exact RFC fixed lengths",raw(a.getPublic()).length==PK&&raw(b.getPublic()).length==PK&&s.length==SIG&&pk.length==PK&&s0.length==SIG&&sc.length==SIG);
   PublicKey k=parse(pk);
   check("RFC public key byte-for-byte",Arrays.equals(raw(k),pk)&&OID.equals(oid(k)));
   check("official signature empty context",verify(k,m,empty,s0));
   check("official signature nonempty context",verify(k,m,c,sc));
   check("official signature changed message denied",!verify(k,mutate(m,0),empty,s0));
   check("official context omitted denied",!verify(k,m,empty,sc));
   check("official wrong context denied",!verify(k,m,mutate(c,0),sc));
   check("official extra context denied",!verify(k,m,c,s0));
   check("ML-DSA signature component changed denied",!verify(k,m,empty,mutate(s0,0)));
   check("Ed25519 signature component changed denied",!verify(k,m,empty,mutate(s0,SPLIT_SIG)));
   check("truncated signature denied",!verify(k,m,empty,Arrays.copyOf(s0,SIG-1)));
   check("extended signature denied",!verify(k,m,empty,Arrays.copyOf(s0,SIG+1)));
   check("only ML-DSA signature denied",!verify(k,m,empty,Arrays.copyOf(s0,SPLIT_SIG)));
   check("only Ed25519 signature denied",!verify(k,m,empty,Arrays.copyOfRange(s0,SPLIT_SIG,SIG)));
   check("valid signatures mixed across contexts denied",!verify(k,m,empty,splice(s0,sc,SPLIT_SIG)));
   check("valid signatures mixed across contexts reversed denied",!verify(k,m,c,splice(s0,sc,SPLIT_SIG)));
   check("wrong public key denied",!verify(a.getPublic(),m,empty,s0));
   check("mixed public key Ed25519 denied",!verify(parse(splice(pk,raw(a.getPublic()),SPLIT_PK)),m,empty,s0));
   check("mixed public key ML-DSA denied",!verify(parse(splice(raw(a.getPublic()),pk,SPLIT_PK)),m,empty,s0));
   try{parse(Arrays.copyOf(pk,PK-1));throw new AssertionError("short key accepted");}catch(InvalidKeySpecException expected){check("short key rejected",true);}
   rejectContext(k,m,s0);
   PrivateKey vk=KeyFactory.getInstance(ALG,BC).generatePrivate(new PKCS8EncodedKeySpec(load(dir,"sk_pkcs8.bin")));
   check("RFC private key import exact OID",OID.equals(PrivateKeyInfo.getInstance(vk.getEncoded()).getPrivateKeyAlgorithm().getAlgorithm().getId()));
   check("new signature with official key empty context",verify(k,m,empty,sign(vk,m,empty)));
   check("new signature with official key nonempty context",verify(k,m,c,sign(vk,m,c)));
   X509Certificate cert=(X509Certificate)CertificateFactory.getInstance("X.509",BC).generateCertificate(new ByteArrayInputStream(load(dir,"x5c.bin")));
   check("official certificate key and algorithm",OID.equals(cert.getSigAlgOID())&&Arrays.equals(raw(cert.getPublicKey()),pk));
   cert.verify(cert.getPublicKey(),BC);check("official self-signed certificate verified",true);
   check("official message verified with certificate public key",verify(cert.getPublicKey(),m,empty,s0));
   System.out.println("COMPOSITE_RFC10073_RESULT=PASS checks="+checks+" publicKeyBytes="+PK+" signatureBytes="+SIG+" actualProvider=true productAccepted=false");
 }
}
