#!/bin/sh
# Puts the appointment service on the VPS and lets nginx pass /api/appointments to it. Safe to run again: the settings, the key and the bookings stay.
set -eu
cd "$(dirname "$0")/.."
node --test server/*.test.mjs >/dev/null || { echo "The tests fail, nothing was sent."; exit 1; }
COPYFILE_DISABLE=1 tar --no-xattrs -cf - server/index.mjs server/appointments.mjs server/mail.mjs server/slots.mjs server/try.mjs tools/server/portfolio-appointments.service tools/server/appointments.settings tools/server/portfolio.nginx.conf | ssh vps 'set -e; umask 022; n=$(mktemp -d); trap "rm -rf $n" EXIT; tar -C $n -xf - --no-same-owner --no-same-permissions
  app=/opt/portfolio-appointments; etc=/etc/portfolio-appointments; site=/etc/nginx/sites-available/portfolio; [ -e $site ] || site=$(readlink -f /etc/nginx/sites-enabled/portfolio)
  install -d -m 755 $app; install -m 644 $n/server/*.mjs $app/
  install -d -m 700 $etc; [ -e $etc/resend.key ] || install -m 600 /dev/null $etc/resend.key; [ -e $etc/settings ] || install -m 600 $n/tools/server/appointments.settings $etc/settings
  install -m 644 $n/tools/server/portfolio-appointments.service /etc/systemd/system/; systemctl daemon-reload; systemctl enable --quiet portfolio-appointments; systemctl restart portfolio-appointments
  if ! cmp -s $n/tools/server/portfolio.nginx.conf $site; then
    old=/root/portfolio.nginx.$(date +%Y%m%d-%H%M%S); cp $site $old; cat $n/tools/server/portfolio.nginx.conf > $site
    if nginx -t 2>/dev/null; then systemctl reload nginx; echo "nginx: new settings, the old ones are in $old"; else cat $old > $site; echo "nginx did not accept the new settings, the old ones are back"; exit 1; fi
  fi
  sleep 1; systemctl is-active portfolio-appointments; curl -s -o /dev/null -w "service: %{http_code}\n" http://127.0.0.1:8795/api/appointments; curl -s -o /dev/null -w "through nginx: %{http_code}\n" -H "Host: dharoonbalajii.space" http://127.0.0.1:8794/api/appointments'
echo "200 means people can book. 503 means the Resend key is still missing: run tools/set-resend-key.sh"
