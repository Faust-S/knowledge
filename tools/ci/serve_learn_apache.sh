#!/usr/bin/env bash
set -euo pipefail
variant="$1"
case "$variant" in baseline|site|offline-lab) ;; *) exit 2;; esac
root="$GITHUB_WORKSPACE/private/$variant/dist"
tmp="$RUNNER_TEMP"
conf="$tmp/d01-repeat-$variant.conf"
test -f "$root/.htaccess"
access=.htaccess
if [ "${2:-full}" = cache-policy ]; then
  # Diagnostic only: apply the built cache/header/MIME/deflate rules verbatim but
  # exclude unrelated routing directives when the unmodified server fails.
  access=.d01-cache-stand
  python3 - "$root/.htaccess" "$root/$access" <<'PY'
import pathlib, sys
source=pathlib.Path(sys.argv[1]).read_text()
deflate=source.index("<IfModule mod_deflate.c>")
rewrite=source.index("<IfModule mod_rewrite.c>",deflate)
cache=source.index("<IfModule mod_setenvif.c>",rewrite)
mime=[line for line in source.splitlines() if line.startswith("AddType ")]
assert mime and "SetEnvIf Request_URI" in source[cache:] and "Header set Cache-Control" in source[cache:]
pathlib.Path(sys.argv[2]).write_text("\n".join(mime)+"\n"+source[deflate:rewrite]+source[cache:])
PY
elif [ "${2:-full}" != full ]; then
  exit 2
fi
# Use the same Apache parser and modules as a normal Ubuntu hosting installation.
cat > "$conf" <<APACHE
ServerRoot "/etc/apache2"
ServerName learn.iwxa.ru
AccessFileName $access
Listen 127.0.0.1:18443
PidFile "$tmp/d01-repeat-apache.pid"
ErrorLog "$tmp/d01-repeat-apache.log"
LogLevel warn
DefaultRuntimeDir "$tmp"
IncludeOptional /etc/apache2/mods-enabled/*.load
TypesConfig /etc/mime.types
DirectoryIndex index.html
User $(id -un)
Group $(id -gn)
<VirtualHost 127.0.0.1:18443>
    ServerName learn.iwxa.ru
    SSLEngine on
    SSLCertificateFile "$tmp/d01-tls.crt"
    SSLCertificateKeyFile "$tmp/d01-tls.key"
    DocumentRoot "$root"
    <Directory "$root">
        Options FollowSymLinks
        AllowOverride All
        Require all granted
    </Directory>
    <FilesMatch "^\.(ht|d01-)">
        Require all denied
    </FilesMatch>
</VirtualHost>
APACHE
/usr/sbin/apache2 -t -f "$conf" >"$tmp/d01-apache-config.log" 2>&1 || { echo D01_APACHE_CONFIG=FAIL; exit 1; }
exec /usr/sbin/apache2 -f "$conf" -DFOREGROUND
