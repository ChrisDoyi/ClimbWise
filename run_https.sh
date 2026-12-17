#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
    echo "Usage: $0 <computer's LAN IPv4 address>" >&2
    exit 2
fi
lan_ip=$1
if ! python -c 'import ipaddress, sys; ipaddress.IPv4Address(sys.argv[1])' "$lan_ip" 2>/dev/null; then
    echo "Activate the app's Python environment and enter a valid IPv4 address." >&2
    exit 2
fi

cd -- "$(dirname -- "$0")"
umask 077
tls_dir="$PWD/.dev-https"
ca_dir="$tls_dir/ca"
mkdir -p "$tls_dir"
session_dir=$(mktemp -d "$tls_dir/session.XXXXXXXX")
trap 'rm -rf -- "$session_dir"' EXIT

if [[ ! -d "$ca_dir" ]]; then
    mkdir "$session_dir/ca"
    cat > "$session_dir/ca.cnf" <<'EOF'
[req]
distinguished_name = dn
prompt = no
x509_extensions = ca
[dn]
CN = Climb Analyzer Development CA
[ca]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
EOF
    openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 1825 \
        -config "$session_dir/ca.cnf" -keyout "$session_dir/ca/root.key" \
        -out "$session_dir/ca/root.pem"
    openssl x509 -in "$session_dir/ca/root.pem" -outform DER -out "$session_dir/ca/root.cer"
    mv "$session_dir/ca" "$tls_dir/"
fi

cat > "$session_dir/server.cnf" <<EOF
[req]
distinguished_name = dn
prompt = no
[dn]
CN = $lan_ip
[server]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = IP:$lan_ip,DNS:localhost
EOF
openssl req -new -newkey rsa:2048 -nodes -config "$session_dir/server.cnf" \
    -keyout "$session_dir/server.key" -out "$session_dir/server.csr"
openssl x509 -req -sha256 -days 90 -in "$session_dir/server.csr" \
    -CA "$ca_dir/root.pem" -CAkey "$ca_dir/root.key" \
    -set_serial "0x$(openssl rand -hex 16)" -extfile "$session_dir/server.cnf" \
    -extensions server -out "$session_dir/server.pem"

printf 'Open https://%s:8443 in Safari.\nInstall and trust this certificate on the phone: %s\n' \
    "$lan_ip" "$ca_dir/root.cer"
python -m uvicorn server:app --host 0.0.0.0 --port 8443 \
    --ssl-keyfile "$session_dir/server.key" --ssl-certfile "$session_dir/server.pem"
