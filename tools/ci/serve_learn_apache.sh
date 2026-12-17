#!/usr/bin/env bash
set -euo pipefail
variant="$1"
case "$variant" in baseline|site) ;; *) exit 2;; esac
root="$GITHUB_WORKSPACE/private/$variant/dist"
tmp="$RUNNER_TEMP"
conf="$tmp/d01-repeat-$variant.conf"
test -f "$root/.htaccess"
# Use the same Apache parser and modules as a normal Ubuntu hosting installation.
cat > "$conf" <<APACHE
ServerRoot "/etc/apache2"
ServerName learn.iwxa.ru
Listen 127.0.0.1:18443
PidFile "$tmp/d01-repeat-apache.pid"
ErrorLog "$tmp/d01-repeat-apache.log"
LogLevel warn
DefaultRuntimeDir "$tmp"
IncludeOptional /etc/apache2/mods-enabled/*.load
TypesConfig /etc/mime.types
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
    <FilesMatch "^\.ht">
        Require all denied
    </FilesMatch>
</VirtualHost>
APACHE
/usr/sbin/apache2 -t -f "$conf" >"$tmp/d01-apache-config.log" 2>&1 || { echo D01_APACHE_CONFIG=FAIL; exit 1; }
exec /usr/sbin/apache2 -f "$conf" -DFOREGROUND
