#!/usr/bin/env bash
# Checks that dipasaria.com is connected end to end: DNS, HTTPS certificate, redirects, the shop itself and its settings.
# Run it from your own computer (macOS or Linux) after setting the DNS records and deploying:
#   own server:                   bash scripts/check-domain.sh SERVER_IP
#   Netlify, records at registrar: bash scripts/check-domain.sh 75.2.60.5
#   Netlify DNS (nameservers):     bash scripts/check-domain.sh any
# (a second argument checks another domain). Each line says ok or what to fix. It only reads; it changes nothing.
set -uo pipefail
IP="${1:-}"; DOMAIN="${2:-dipasaria.com}"
[ -n "$IP" ] || { echo "Usage: bash scripts/check-domain.sh SERVER_IP|75.2.60.5|any [domain]"; exit 2; }
fails=0
ok()  { echo "ok    $1"; }
bad() { echo "FIX   $1"; fails=$((fails + 1)); }

resolve() { # A records of a name, one per line, via dig or nslookup
  if command -v dig >/dev/null; then dig +short A "$1" | grep -E '^[0-9.]+$'
  elif command -v nslookup >/dev/null; then nslookup -type=A "$1" 2>/dev/null | awk '/^Address: /{print $2}' | grep -E '^[0-9.]+$'
  else getent ahostsv4 "$1" | awk '{print $1}' | sort -u; fi
}

echo "== DNS"
for name in "$DOMAIN" "www.$DOMAIN"; do
  got="$(resolve "$name" | sort -u | tr '\n' ' ')"
  if [ -z "$got" ]; then bad "$name does not resolve yet (check its record at the registrar, or wait for it to spread)"
  elif [ "$IP" = any ] || [ "$name" != "$DOMAIN" -a "$IP" = 75.2.60.5 ]; then ok "$name resolves (${got% })"
  elif [ "$got" = "$IP " ]; then ok "$name points to $IP"
  else bad "$name points to ${got% } instead of only $IP (remove parking or old A records)"; fi
done

echo "== HTTPS and redirects"
code="$(curl -s -o /dev/null -m 15 -w '%{http_code} %{redirect_url}' "http://$DOMAIN/")"
case "$code" in 30[18]\ https://$DOMAIN/*) ok "http://$DOMAIN sends visitors to https" ;; *) bad "http://$DOMAIN answered '$code' (expected a redirect to https; is the server up and port 80 open?)" ;; esac

if curl -s -o /dev/null -m 15 "https://$DOMAIN/api/health"; then ok "the certificate for $DOMAIN is valid"
else
  bad "no valid HTTPS on $DOMAIN yet. Caddy requests the certificate once DNS points at the server; check 'docker compose logs caddy' on the server"
fi
code="$(curl -s -o /dev/null -m 15 -w '%{http_code} %{redirect_url}' "https://www.$DOMAIN/")"
case "$code" in 30[18]\ https://$DOMAIN/*) ok "www.$DOMAIN redirects to $DOMAIN" ;; *) bad "https://www.$DOMAIN answered '$code' (expected a redirect to https://$DOMAIN)" ;; esac
hsts="$(curl -sI -m 15 "https://$DOMAIN/belanja" | tr -d '\r' | grep -i '^strict-transport-security' || true)"
[ -n "$hsts" ] && ok "browsers are told to always use https" || bad "no Strict-Transport-Security header (is Caddy in front of the app?)"

echo "== The shop"
health="$(curl -s -m 15 "https://$DOMAIN/api/health")"
case "$health" in *'"ok":true'*) ok "the shop answers and reaches the database" ;; *) bad "health check answered '$health' (database not reachable: check the Supabase keys in PRODUCTION_ENV)" ;; esac
code="$(curl -s -o /dev/null -m 15 -w '%{http_code}' "https://$DOMAIN/belanja")"
[ "$code" = 200 ] && ok "the storefront opens" || bad "https://$DOMAIN/belanja answered $code"
code="$(curl -s -o /dev/null -m 15 -w '%{http_code}' "https://$DOMAIN/tentang")"
[ "$code" = 200 ] && ok "the company website opens" || bad "https://$DOMAIN/tentang answered $code"
if curl -s -m 15 "https://$DOMAIN/sitemap.xml" | grep -q "<loc>https://$DOMAIN/"; then ok "links and the sitemap use https://$DOMAIN"
else bad "the sitemap does not use https://$DOMAIN: set the GitHub variable SITE_URL and NEXT_PUBLIC_SITE_URL in PRODUCTION_ENV to https://$DOMAIN, then deploy again"; fi

echo
if [ "$fails" -eq 0 ]; then echo "All good: https://$DOMAIN is live."; else echo "$fails item(s) to fix (see FIX lines above)."; exit 1; fi
