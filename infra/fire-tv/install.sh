#!/bin/bash
# install.sh installa | ripristina — run by fire-tv.ps1 inside the container.
set -euo pipefail
PACKAGE=app.qg.screen
DREAM=$PACKAGE/$PACKAGE.ScreenDream
export HOME=/state # adb keeps here the key the TV is asked to trust
SAVED=/state/salvaschermo-di-prima.txt

read -rp 'Indirizzo IP della Fire TV: ' IP
[[ $IP =~ ^[0-9]+(\.[0-9]+){3}$ ]] || { echo 'Non è un indirizzo IP.'; exit 1; }
DEVICE=$IP:5555
adb connect "$DEVICE" > /dev/null
echo 'Se sulla TV compare una richiesta, scegli «Consenti sempre».'
for _ in $(seq 1 30); do
  [ "$(adb -s "$DEVICE" get-state 2> /dev/null || true)" = device ] && break
  adb connect "$DEVICE" > /dev/null 2>&1 || true
  sleep 2
done
[ "$(adb -s "$DEVICE" get-state 2> /dev/null || true)" = device ] || {
  echo 'La Fire TV non risponde: controlla IP, stessa rete e «Debug ADB» attivo.'
  exit 1
}
tv() { adb -s "$DEVICE" shell "$@" < /dev/null | tr -d '\r'; }

if [ "${1:-}" = ripristina ]; then
  [ -f "$SAVED" ] || { echo 'Non ho salvato il salvaschermo di prima.'; exit 1; }
  tv "settings put secure screensaver_components '$(cat "$SAVED")'"
  adb -s "$DEVICE" uninstall "$PACKAGE" > /dev/null || true
  echo 'Fatto: è tornato il salvaschermo di Amazon e l’app è stata tolta.'
  exit 0
fi

echo "Modello: $(tv getprop ro.product.model) · Android $(tv getprop ro.build.version.release)"
[ -f /state/qg-schermo.apk ] || bash build.sh
adb -s "$DEVICE" install -r /state/qg-schermo.apk

read -rsp 'Incolla il link dello schermo (non si vede mentre lo incolli) e premi Invio: ' LINK
echo
[[ $LINK =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?/schermo#[A-Za-z0-9_-]+$ ]] || {
  echo 'Il link deve essere intero: https://…/schermo#codice'
  exit 1
}
tv "am broadcast --include-stopped-packages -n $PACKAGE/.LinkReceiver --es link '$LINK'" \
  | grep -q 'result=1' || { echo 'La TV non ha salvato il link.'; exit 1; }

BEFORE=$(tv settings get secure screensaver_components)
[ "$BEFORE" = "$DREAM" ] || [ "$BEFORE" = null ] || echo "$BEFORE" > "$SAVED"
tv "settings put secure screensaver_components $DREAM"
tv 'settings put secure screensaver_enabled 1'
[ "$(tv settings get secure screensaver_components)" = "$DREAM" ] || {
  echo 'Questa Fire TV non accetta un altro salvaschermo.'
  exit 1
}
echo 'Impostato. Apro la schermata per prova: guarda la TV, poi chiudila con Indietro.'
# Fire OS has no command to start the screensaver itself: the same page opens as an app.
tv "am start -n $PACKAGE/.ScreenActivity" > /dev/null
