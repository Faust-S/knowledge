import java.nio.file.*;
import java.security.*;
import java.security.spec.*;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

/** Research CLI for ephemeral fixture keys only. Reuses the qualified RFC provider. */
public final class AccessCompositeProbe {
  static final int MAX = 262144;
  static final Base64.Encoder ENC = Base64.getUrlEncoder().withoutPadding();
  static final Base64.Decoder DEC = Base64.getUrlDecoder();
  static void require(boolean ok) { if (!ok) throw new IllegalArgumentException("invalid fixture input"); }
  static byte[] decode(String s, int len) {
    byte[] b = DEC.decode(s);
    require(b.length == len && ENC.encodeToString(b).equals(s));
    return b;
  }
  static byte[] message() throws Exception {
    byte[] b = System.in.readNBytes(MAX + 1);
    require(b.length > 0 && b.length <= MAX);
    return b;
  }
  public static void main(String[] args) throws Exception {
    Security.addProvider(CompositeProbe.BC);
    require(args.length >= 2);
    switch (args[0]) {
      case "gen": {
        require(args.length == 2);
        KeyPair key = KeyPairGenerator.getInstance(CompositeProbe.ALG, CompositeProbe.BC).generateKeyPair();
        byte[] pub = CompositeProbe.raw(key.getPublic());
        require(CompositeProbe.OID.equals(CompositeProbe.oid(key.getPublic())) && pub.length == CompositeProbe.PK);
        Files.write(Path.of(args[1]), key.getPrivate().getEncoded(), StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
        System.out.println(ENC.encodeToString(pub));
        break;
      }
      case "sign": {
        require(args.length == 3);
        PrivateKey key = KeyFactory.getInstance(CompositeProbe.ALG, CompositeProbe.BC).generatePrivate(new PKCS8EncodedKeySpec(Files.readAllBytes(Path.of(args[1]))));
        byte[] sig = CompositeProbe.sign(key, message(), args[2].getBytes(StandardCharsets.UTF_8));
        require(sig.length == CompositeProbe.SIG);
        System.out.println(ENC.encodeToString(sig));
        break;
      }
      case "verify": {
        require(args.length == 4);
        PublicKey key = CompositeProbe.parse(decode(args[1], CompositeProbe.PK));
        boolean ok = CompositeProbe.verify(key, message(), args[2].getBytes(StandardCharsets.UTF_8), decode(args[3], CompositeProbe.SIG));
        System.out.println(ok ? "VALID" : "INVALID");
        break;
      }
      default: throw new IllegalArgumentException("invalid fixture operation");
    }
  }
}
