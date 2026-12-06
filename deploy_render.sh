#!/usr/bin/env bash
# Deployt das CAD-KI-Backend auf Render.
# Quelle: github.com/itenhol/PowerMill-Training (Branch main)
# Env: render.env (RENDER_API_KEY), gemini-cad.env (GEMINI_API_KEY)
set -euo pipefail
source ~/.hermes/secrets/render.env
source ~/.hermes/secrets/gemini-cad.env
if [ -z "$RENDER_API_KEY" ]; then echo "FEHLER: RENDER_API_KEY fehlt"; exit 1; fi
if [ -z "$GEMINI_API_KEY" ]; then echo "FEHLER: GEMINI_API_KEY fehlt"; exit 1; fi

REPO="https://github.com/itenhol/PowerMill-Training"
BRANCH="main"
NAME="powermill-cad-ai"
API="https://api.render.com/v1"
BUILD_CMD='mv package.json package.json.bak && npm install --no-save --no-audit --no-fund express@^5.3.0 dotenv@^17.2.3 @google/genai@^3.3.0 esbuild@^0.28.2 && mv package.json.bak package.json && npx esbuild server.ts --bundle --platform=node --format=esm --packages=external --outfile=server-build.mjs'
START_CMD='node server-build.mjs'
URL="https://$NAME.onrender.com"
PY=/usr/bin/python3.12

# Services-Liste holen (fuer SID + ownerId)
SVCS=$(curl -s -H "Authorization: Bearer $RENDER_API_KEY" "$API/services?limit=100")

SID=$(echo "$SVCS" | $PY -c "
import json,sys
d=json.load(sys.stdin)
items=d if isinstance(d,list) else d.get('services',[])
for it in items:
    s=it.get('service',it)
    if s.get('name')=='$NAME':
        print(s.get('id','')); break
")

OWNER_ID=$(echo "$SVCS" | $PY -c "
import json,sys
d=json.load(sys.stdin)
items=d if isinstance(d,list) else d.get('services',[])
for it in items:
    s=it.get('service',it)
    oid=s.get('ownerId','')
    if oid: print(oid); break
")

if [ -z "$OWNER_ID" ]; then
  echo "FEHLER: ownerId nicht ermittelbar (keine bestehenden Services?)"
  exit 1
fi
echo "Team/Owner: $OWNER_ID"

if [ -z "$SID" ]; then
  echo "Lege Service $NAME an (frankfurt, free)..."
  RESP=$(curl -s -X POST -H "Authorization: Bearer $RENDER_API_KEY" -H 'Content-Type: application/json' \
    -d "{
      \"type\": \"web_service\",
      \"name\": \"$NAME\",
      \"ownerId\": \"$OWNER_ID\",
      \"repo\": \"$REPO\",
      \"branch\": \"$BRANCH\",
      \"autoDeployTrigger\": \"commit\",
      \"envVars\": [
        {\"key\": \"GEMINI_API_KEY\", \"value\": \"$GEMINI_API_KEY\"},
        {\"key\": \"NODE_ENV\", \"value\": \"production\"}
      ],
      \"serviceDetails\": {
        \"env\": \"node\",
        \"runtime\": \"node\",
        \"region\": \"frankfurt\",
        \"plan\": \"free\",
        \"healthCheckPath\": \"/api/health\",
        \"numInstances\": 1,
        \"envSpecificDetails\": {
          \"buildCommand\": \"$BUILD_CMD\",
          \"startCommand\": \"$START_CMD\"
        }
      }
    }" "$API/services")
  SID=$(echo "$RESP" | $PY -c "import json,sys; d=json.load(sys.stdin); s=d.get('service',d); print(s.get('id','') or '')")
  if [ -z "$SID" ]; then
    echo "ANLEGEN FEHLGESCHLAGEN:"; echo "$RESP" | head -c 500; exit 1
  fi
  echo "Service angelegt: $SID"
else
  echo "Service existiert: $SID — triggere Re-Deploy..."
  curl -s -X POST -H "Authorization: Bearer $RENDER_API_KEY" -H 'Content-Type: application/json' \
    -d '{}' "$API/services/$SID/deploys" | head -c 200; echo
fi

echo "Warte auf Deploy (max. 8 Min)..."
for i in $(seq 1 48); do
  sleep 10
  STATUS=$(curl -s -H "Authorization: Bearer $RENDER_API_KEY" "$API/services/$SID/deploys?limit=1" \
    | $PY -c "
import json,sys
d=json.load(sys.stdin)
items=d if isinstance(d,list) else d.get('deploys',[])
if items:
    it=items[0]
    dep=it.get('deploy',it)
    print(dep.get('status','?'))
else:
    print('?')
" 2>/dev/null || echo '?')
  echo "  [$i] Deploy-Status: $STATUS"
  case "$STATUS" in
    live) break;;
    *fail*|*error*) echo "Deploy FEHLGESCHLAGEN: $STATUS"; exit 1;;
  esac
done

echo
echo "Health-Check: $URL/api/health"
curl -s --max-time 20 "$URL/api/health" && echo || echo "Health-Check fehlgeschlagen (Free-Plan cold start moeglich)"