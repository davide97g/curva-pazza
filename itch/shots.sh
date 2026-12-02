#!/usr/bin/env bash
# Copertina itch (630x500) + screenshot (960x720), audio muto. Usa agent-browser (headless) sulla build locale.
# Uscita: itch/cover.png, itch/out/screenshots/*.png
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="$PWD/itch/out/screenshots"
rm -rf "$OUT"; mkdir -p "$OUT"
bun run build >/dev/null
bunx serve dist -l 5188 >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null; agent-browser close >/dev/null 2>&1 || true' EXIT
until curl -s -o /dev/null localhost:5188/; do sleep 0.5; done
ab() { agent-browser "$@" >/dev/null; }
U=http://localhost:5188/

# copertina: logo e curva che esulta, niente interfaccia
ab set viewport 630 500
ab open "$U"
ab eval 'localStorage.setItem("cp-muted","1"); localStorage.setItem("cp-team","0"); 1'
ab open "$U?shot"
sleep 4
ab eval 'const s=document.createElement("style"); s.textContent="#hud,.tag,.cta,.picker,#title-board,#padbar{display:none!important} .logo{margin-top:6px!important}"; document.head.append(s); document.activeElement.blur(); 1'
sleep 0.5
ab screenshot "$PWD/itch/cover.png"

ab set viewport 960 720
ab open "$U?shot&team=3"
sleep 4
ab eval 'document.activeElement.blur(); 1'
ab screenshot "$OUT/01-titolo.png"
shot() { ab open "$U?shot&bot&$1"; sleep "$2"; ab screenshot "$OUT/$3.png"; }
shot "level=2&t=6" 3 02-porte
shot "level=4&t=14" 3 03-curva
shot "level=5&t=20" 3 04-scontro
shot "level=3&t=40" 4 05-arbitro
# gradoni: aspetta che la curva arrivi alla scalinata
ab open "$U?shot&bot&level=2&t=40"
for _ in $(seq 1 80); do [ "$(agent-browser eval 'cp.run.mode')" = '"stairs"' ] && break; sleep 0.5; done
sleep 2.5
ab screenshot "$OUT/06-gradoni.png"
ls "$OUT"
