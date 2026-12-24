#!/bin/sh
# Asks for the Resend key and stores it on the VPS, where only root and the appointment service can read it. It is not shown, not saved on this computer and not in any history.
# Then it sends one test email to hello@dharoonbalajii.space.
exec ssh -t vps 'bash -c '\''set -eu; umask 077; f=/etc/portfolio-appointments/resend.key
  read -rsp "Paste the Resend key and press Enter (it stays invisible): " key; echo; key=${key//[[:space:]]/}
  case $key in re_*) ;; *) echo "That does not look like a Resend key: they start with re_. Nothing was changed."; exit 1;; esac
  cp $f $f.before; printf %s "$key" > $f; unset key
  if /usr/bin/node /opt/portfolio-appointments/try.mjs $f; then rm -f $f.before; systemctl restart portfolio-appointments; sleep 1; echo "Booking is on."
  else mv $f.before $f; echo "The old setting is back, booking has not changed."; exit 1; fi'\'''
