#!/usr/bin/env bash
# CI local, independiente del stack. Cada proyecto declara sus comandos en ci/ci.conf.
# Uso: ci/run.sh ci|seguridad|zap|sonar|todo|integrar|publicar|linea-base|prepush
set -uo pipefail

ROOT=$(git rev-parse --show-toplevel)
STATE=$(cd "$ROOT" && cd "$(git rev-parse --git-common-dir)" && pwd)
CACHE="$HOME/.cache/devteam-ci/$(basename "$ROOT")"
WORK="$CACHE/clon"
OUT="$CACHE/informes"
SONAR_ENV="$HOME/.config/devteam-ci/sonar.env"
SONAR_URL=http://localhost:9100
NVD_ENV="$HOME/.config/devteam-ci/nvd.env"

CI_BASE=develop
CI_ESTABLE=master
CI_PROTEGIDAS="develop master main"
CI_ENVOLTORIO=""
CI_PASOS=()
CI_OPENAPI=""
CI_API_ARRIBA=""
CI_API_SALUD=""
CI_API_ABAJO=""
CI_ZAP_DESTINO=""
CI_SESION_CMD=""
CI_ZAP_EXCLUIR=""
CI_SONAR_ARGS=""
CI_PROYECTO=""
CI_SESION_COMPROBACION=""
CI_SESION_TTL_SEGUNDOS=900
CI_INTENTOS_COMPROBACIONES=12
CI_ESPERA_COMPROBACIONES=10
NVD_OBLIGATORIO=0

die() { echo "✗ $*" >&2; exit 1; }
step() { echo; echo "▸ $*"; }
load_conf() { [ -f "$1/ci/ci.conf" ] || die "falta ci/ci.conf (ver el ejemplo del kit)"; . "$1/ci/ci.conf"; }
sh_run() { if [ -n "$CI_ENVOLTORIO" ]; then $CI_ENVOLTORIO "$1"; else bash -c "$1"; fi; }
need() { command -v "$1" >/dev/null 2>&1 || die "falta $1: ejecuta el instalar.sh del kit de CI"; }
docker_up() { docker info >/dev/null 2>&1 || die "Docker no responde: arráncalo"; }

# Clon limpio del último commit: lo que no está commiteado no cuenta.
prepare_clone() {
  rm -rf "$WORK" "$OUT"; mkdir -p "$CACHE" "$OUT"
  git clone -q "$ROOT" "$WORK" || die "no se pudo clonar"
  git -C "$WORK" checkout -q "$(git -C "$ROOT" rev-parse HEAD)"
  load_conf "$WORK"
}

run_checks() {
  local entry name cmd
  for entry in "${CI_PASOS[@]}"; do
    name=${entry%%::*}; cmd=${entry#*::}
    step "$name"
    (cd "$WORK" && sh_run "$cmd") || die "falló el paso «${name}»"
  done
}

gate() { python3 "$WORK/ci/hallazgos.py" "$1" "$2" "$WORK/ci/baseline/$1.txt" "$OUT"; }

scan_secrets() {
  step "secretos (gitleaks)"; need gitleaks
  (cd "$WORK" && gitleaks git --log-opts=HEAD --redact --no-banner -f json -r "$OUT/gitleaks.json" --exit-code 0 -l error .) || die "gitleaks no se ejecutó"
  gate gitleaks "$OUT/gitleaks.json"
}

scan_code() {
  step "código inseguro (Semgrep, OWASP Top 10)"; need semgrep
  (cd "$WORK" && semgrep scan --config p/owasp-top-ten --metrics=off --quiet --json -o "$OUT/semgrep.json" .) || die "semgrep no se ejecutó"
  gate semgrep "$OUT/semgrep.json"
}

scan_dependencies() {
  step "dependencias (OWASP Dependency-Check)"; docker_up
  [ -f "$NVD_ENV" ] && . "$NVD_ENV"
  if [ -z "${NVD_API_KEY:-}" ]; then
    [ "$NVD_OBLIGATORIO" = 1 ] && die "Dependency-Check requiere NVD_API_KEY en $NVD_ENV (https://nvd.nist.gov/developers/request-an-api-key)"
    echo "  AVISO: omitido. Sin NVD_API_KEY la primera descarga tarda horas (https://nvd.nist.gov/developers/request-an-api-key)."
    return 0
  fi
  docker run --rm -v devteam-dc-data:/usr/share/dependency-check/data -v "$WORK:/src:ro" -v "$OUT:/report" \
    owasp/dependency-check:latest --scan /src --format JSON --out /report/dependency-check.json \
    --project "$(basename "$ROOT")" --nvdApiKey "$NVD_API_KEY" || die "Dependency-Check no se ejecutó"
  gate dependency-check "$OUT/dependency-check.json"
}

api_down() {
  [ -n "${API_PID:-}" ] && kill -TERM -- "-$API_PID" 2>/dev/null
  API_PID=""
  [ -n "$CI_API_ABAJO" ] && (cd "$WORK" && sh_run "$CI_API_ABAJO") >/dev/null 2>&1
}

scan_api() {
  step "API en ejecución (OWASP ZAP)"
  if [ -z "$CI_API_ARRIBA" ]; then echo "  sin API declarada en ci.conf: no aplica"; return 0; fi
  docker_up
  curl -s -o /dev/null "$CI_API_SALUD" && die "ya hay algo respondiendo en $CI_API_SALUD: detenlo antes"
  set -m; (cd "$WORK" && sh_run "$CI_API_ARRIBA") >> "$OUT/api.log" 2>&1 & API_PID=$!; set +m
  trap api_down EXIT
  local i
  for i in $(seq 1 180); do
    curl -sf -o /dev/null "$CI_API_SALUD" && break
    kill -0 "$API_PID" 2>/dev/null || die "la API no arrancó (ver $OUT/api.log)"
    sleep 2
  done
  curl -sf -o /dev/null "$CI_API_SALUD" || die "la API no respondió a tiempo (ver $OUT/api.log)"
  cp "$WORK/$CI_OPENAPI" "$OUT/openapi.json"; chmod 777 "$OUT"
  if [ -n "$CI_SESION_CMD" ]; then
    local sesion
    sesion=$(cd "$WORK" && sh_run "$CI_SESION_CMD" 2>"$OUT/token.log" | tail -1)
    [ -n "$sesion" ] || die "no se obtuvo el token de prueba (ver $OUT/token.log)"
    # Segunda pasada con sesión, sin las rutas que la cerrarían o la cambiarían.
    python3 - "$OUT/openapi.json" "$OUT/openapi-sesion.json" "$CI_ZAP_EXCLUIR" <<'PY'
import json, re, sys
src, dst, excluded = sys.argv[1:]
spec = json.load(open(src))
spec["paths"] = {p: v for p, v in spec["paths"].items() if not (excluded and re.search(excluded, p))}
json.dump(spec, open(dst, "w"))
PY
    echo "=== CON SESIÓN ===" >> "$OUT/api.log"
    ZAP_AUTH_HEADER_VALUE="Bearer $sesion" zap_pass openapi-sesion.json zap-sesion.json
    verificar_token_sesion "$sesion"
  else
    echo "  AVISO: sin CI_SESION_CMD solo se prueba lo accesible sin sesión"
  fi
  # La anónima va al final: agota los límites de login y la sesión no se podría crear.
  zap_pass openapi.json zap-anonimo.json
  api_down; trap - EXIT
  python3 - "$OUT" <<'PY'
import json, pathlib, sys
out = pathlib.Path(sys.argv[1])
sites = [s for f in sorted(out.glob("zap-*.json")) for s in json.loads(f.read_text()).get("site", [])]
(out / "zap.json").write_text(json.dumps({"site": sites}))
PY
  gate zap "$OUT/zap.json"
}

zap_pass() {
  docker run --rm --add-host host.docker.internal:host-gateway -v "$OUT:/zap/wrk" -e ZAP_AUTH_HEADER_VALUE \
    ghcr.io/zaproxy/zaproxy:stable zap-api-scan.py -t "$1" -f openapi -O "$CI_ZAP_DESTINO" -J "$2" -I >> "$OUT/zap.log" 2>&1
  [ -f "$OUT/$2" ] || die "ZAP no generó informe (ver $OUT/zap.log)"
}

# La URL es del proyecto (ci.conf): un endpoint autenticado que responde 401 si el token caducó o se revocó.
verificar_token_sesion() {
  [ -n "$CI_SESION_COMPROBACION" ] || die "falta CI_SESION_COMPROBACION en ci.conf: no se puede comprobar que el token de sesión siga vivo"
  curl -sf -H "Authorization: Bearer $1" "$CI_SESION_COMPROBACION" >/dev/null \
    || die "el token de sesión ya no es válido tras la pasada con sesión (vigencia ${CI_SESION_TTL_SEGUNDOS} s): la pasada con sesión pudo quedar incompleta"
}

sonar_setup() {
  docker_up
  docker start devteam-sonar >/dev/null 2>&1 || docker run -d --name devteam-sonar -p 127.0.0.1:9100:9000 \
    -v devteam-sonar-data:/opt/sonarqube/data -v devteam-sonar-ext:/opt/sonarqube/extensions sonarqube:community >/dev/null
  local i
  for i in $(seq 1 120); do curl -s "$SONAR_URL/api/system/status" | grep -q '"UP"' && break; sleep 3; done
  curl -s "$SONAR_URL/api/system/status" | grep -q '"UP"' || die "SonarQube no arrancó"
  [ -f "$SONAR_ENV" ] && return 0
  # Primer arranque: cambia la clave por defecto y guarda un token fuera del repositorio.
  local pass token
  pass="Ci-$(openssl rand -hex 16)-9a!"
  mkdir -p "$(dirname "$SONAR_ENV")"
  # Clave por defecto de SonarQube, usada una sola vez para reemplazarla por una aleatoria.
  local first=admin:admin # gitleaks:allow
  curl -sf -u "$first" -X POST "$SONAR_URL/api/users/change_password" \
    --data-urlencode login=admin --data-urlencode previousPassword=admin --data-urlencode "password=$pass" \
    || die "SonarQube ya tiene otra clave de admin: borra el volumen devteam-sonar-data o crea $SONAR_ENV"
  token=$(curl -sf -u "admin:$pass" -X POST "$SONAR_URL/api/user_tokens/generate" -d name=ci -d type=GLOBAL_ANALYSIS_TOKEN |
    python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])') || die "no se pudo crear el token"
  (umask 077; printf 'SONAR_ADMIN_PASSWORD=%s\nSONAR_TOKEN=%s\n' "$pass" "$token" > "$SONAR_ENV")
}

scan_quality() {
  step "calidad (SonarQube)"; sonar_setup; . "$SONAR_ENV"
  local key; key=${CI_PROYECTO:-$(basename "$ROOT")}
  # Mismo camino dentro y fuera del contenedor: los informes de cobertura traen rutas absolutas.
  docker run --rm --add-host host.docker.internal:host-gateway -v "$WORK:$WORK" -w "$WORK" \
    -e SONAR_HOST_URL=http://host.docker.internal:9100 -e SONAR_TOKEN="$SONAR_TOKEN" \
    sonarsource/sonar-scanner-cli:latest -Dsonar.projectKey="$key" -Dsonar.qualitygate.wait=true $CI_SONAR_ARGS \
    > "$OUT/sonar.log" 2>&1
  local code=$?
  grep -E 'QUALITY GATE|ANALYSIS SUCCESSFUL|ERROR' "$OUT/sonar.log" | head -8
  echo "  tablero: $SONAR_URL/dashboard?id=$key"
  [ $code -eq 0 ] || die "SonarQube: la puerta de calidad no pasó (ver $OUT/sonar.log)"
}

scanners() {
  local failed="" s
  for s in "$@"; do ("$s") || failed="$failed ${s#scan_}"; done
  [ -z "$failed" ] || die "revisiones con hallazgos o errores:$failed"
}

all_stages() { run_checks; scanners scan_secrets scan_code scan_dependencies scan_api scan_quality; }

# Pasa el CI local y lleva la rama a la base por pull request. La base está bloqueada en GitHub:
# solo se integra con todos los análisis en verde y la aprobación del dueño.
integrate() {
  need gh; gh auth status >/dev/null 2>&1 || die "inicia sesión con: gh auth login"
  local branch sha pr
  branch=$(git -C "$ROOT" branch --show-current); sha=$(git -C "$ROOT" rev-parse HEAD)
  [ -n "$branch" ] && ! is_protected "$branch" || die "ejecútalo desde una rama de trabajo"
  [ -z "$(git -C "$ROOT" status --porcelain)" ] || die "hay cambios sin commit"
  git -C "$ROOT" fetch -q origin || die "no se pudo consultar GitHub"
  git -C "$ROOT" merge-base --is-ancestor "origin/$CI_BASE" HEAD || die "tu rama no contiene origin/$CI_BASE: actualízala primero"
  is_locked "$CI_BASE" || die "$CI_BASE no está bloqueada en GitHub con tu aprobación: no se integra sin ella"
  if grep -qx "$sha" "$STATE/ci-ok" 2>/dev/null; then echo "✓ ${sha:0:7} ya pasó el CI local"; else
    prepare_clone; all_stages
    echo "$sha" >> "$STATE/ci-ok"
  fi
  git -C "$ROOT" push -q origin "$sha:refs/heads/$branch" || die "no se pudo subir $branch"
  (cd "$ROOT" && gh api "repos/{owner}/{repo}/statuses/$sha" -f state=success -f context="ci local" \
    -f description="Pruebas, secretos, OWASP y SonarQube" >/dev/null) || die "no se pudo informar el CI local"
  pr=$(open_pr "$CI_BASE" "$branch") || die "no se pudo abrir el pull request"
  step "pull request #$pr: análisis de GitHub y tu aprobación"
  ask_approval "$pr" "$CI_BASE"
  echo "  Si cierras esto, repite el comando: no vuelve a pasar el CI local."
  wait_approval "$pr" || die "el pull request #$pr no pasó o no se aprobó"
  (cd "$ROOT" && gh pr merge "$pr" --merge --match-head-commit "$sha") || die "no se pudo integrar"
  git -C "$ROOT" fetch -q origin; sync_branch "$CI_BASE"
  echo; echo "✓ integrado en $CI_BASE"
}

# Sin el bloqueo y sin un revisor, el paso de aprobación saldría en verde solo.
is_locked() {
  local checks reviewers
  checks=$(cd "$ROOT" && gh api "repos/{owner}/{repo}/branches/$1/protection" --jq '[.required_status_checks.contexts[], (.enforce_admins.enabled|tostring)]|join(",")' 2>/dev/null) || return 1
  case ",$checks," in *,approval,*true,) ;; *) return 1 ;; esac
  reviewers=$(cd "$ROOT" && gh api "repos/{owner}/{repo}/environments/$1" --jq '[.protection_rules[]?|select(.type=="required_reviewers")|.reviewers[]]|length' 2>/dev/null) || return 1
  [ "$reviewers" -gt 0 ]
}

ask_approval() {
  echo "  Cuando terminen los análisis, apruébalo en: $(cd "$ROOT" && gh pr view "$1" --json url --jq .url)/checks"
  echo "  (Review deployments → $2 → Approve and deploy)"
}

# La aprobación aparece al final, cuando GitHub termina: hasta entonces los demás pueden estar en verde.
wait_approval() {
  local state
  while :; do
    (cd "$ROOT" && gh pr checks "$1" --watch --fail-fast >/dev/null 2>&1) || return 1
    state=$(cd "$ROOT" && gh pr checks "$1" --json name,bucket --jq '.[]|select(.name=="approval").bucket' 2>/dev/null)
    case "$state" in pass) return 0 ;; fail|cancel|skipping) return 1 ;; esac
    sleep "$CI_ESPERA_COMPROBACIONES"
  done
}

# Número del pull request abierto de una rama a otra; lo abre si no existe.
open_pr() {
  local pr
  pr=$(find_pr "$1" "$2")
  [ -n "$pr" ] || { (cd "$ROOT" && gh pr create --base "$1" --head "$2" --fill >/dev/null) || return 1; pr=$(find_pr "$1" "$2"); }
  [ -n "$pr" ] && printf '%s\n' "$pr"
}

find_pr() { (cd "$ROOT" && gh pr list --base "$1" --head "$2" --state open --json number --jq '.[0].number'); }

is_zero_sha() {
  case "$1" in ''|*[!0]*) return 1 ;; *) return 0 ;; esac
}

is_protected() {
  case " $CI_PROTEGIDAS " in *" $1 "*) return 0 ;; *) return 1 ;; esac
}

is_fast_forward() {
  is_zero_sha "$1" || git -C "$ROOT" merge-base --is-ancestor "$1" "$2" 2>/dev/null
}

# Hook pre-push: la base solo cambia por pull request y la estable solo recibe lo que la base ya tiene.
prepush() {
  local local_ref sha remote_ref remote_sha name
  while read -r local_ref sha remote_ref remote_sha; do
    name=${remote_ref#refs/heads/}
    is_protected "$name" || continue
    is_zero_sha "$sha" && die "$name: no se puede borrar una rama protegida"
    is_fast_forward "$remote_sha" "$sha" || die "$name (${sha:0:7}) no es fast-forward desde ${remote_sha:0:7}: actualiza la rama antes de subirla"
    # La estable nunca va por delante de la base: solo recibe lo que la base del remoto ya tiene.
    if [ "$name" = "$CI_ESTABLE" ]; then
      git -C "$ROOT" merge-base --is-ancestor "$sha" "refs/remotes/origin/$CI_BASE" 2>/dev/null \
        || die "$CI_ESTABLE no puede ir por delante de $CI_BASE: sube primero $CI_BASE"
    fi
    [ "$name" = "$CI_ESTABLE" ] && continue
    die "$name solo recibe pull requests: usa 'make integrar' desde tu rama"
  done
}

wait_pr_checks() {
  local pr=$1 i count
  for i in $(seq 1 "$CI_INTENTOS_COMPROBACIONES"); do
    count=$(cd "$ROOT" && gh pr view "$pr" --json statusCheckRollup --jq '.statusCheckRollup | length')
    [ "$count" -gt 0 ] && return 0
    sleep "$CI_ESPERA_COMPROBACIONES"
  done
  die "el pull request #$pr no registró comprobaciones en GitHub: abortado, no se integra sin CI remoto"
}

pr_head_sha() {
  local sha
  sha=$(cd "$ROOT" && gh pr view "$1" --json headRefOid --jq '.headRefOid') || return 1
  [ -n "$sha" ] || return 1
  printf '%s\n' "$sha"
}

# Avance rápido en vez de merge commit: la estable queda en el mismo commit que la base y nunca
# por delante, ni un momento. GitHub marca el pull request como integrado al ver el commit.
merge_pr() {
  git -C "$ROOT" fetch -q origin
  [ "$(git -C "$ROOT" rev-parse "origin/$CI_BASE")" = "$2" ] || die "$CI_BASE cambió durante el CI del pull request #$1: vuelve a publicar"
  git -C "$ROOT" push -q origin "$2:refs/heads/$CI_ESTABLE" || die "no se pudo integrar"
}

# Lleva la rama base a la estable por pull request y deja ambas iguales.
publish() {
  need gh; gh auth status >/dev/null 2>&1 || die "inicia sesión con: gh auth login"
  git -C "$ROOT" fetch -q origin
  local pr head_sha
  [ "$(git -C "$ROOT" rev-list --count "origin/$CI_ESTABLE..origin/$CI_BASE")" -gt 0 ] || die "$CI_BASE no tiene nada nuevo para $CI_ESTABLE"
  is_locked "$CI_ESTABLE" || die "$CI_ESTABLE no está bloqueada en GitHub con tu aprobación: no se publica sin ella"
  pr=$(open_pr "$CI_ESTABLE" "$CI_BASE") || die "no se pudo abrir el pull request"
  step "pull request #$pr: análisis de GitHub y tu aprobación"
  ask_approval "$pr" "$CI_ESTABLE"
  head_sha=$(pr_head_sha "$pr") || die "no se pudo obtener el SHA del head del pull request #$pr"
  wait_pr_checks "$pr"
  wait_approval "$pr" || die "el pull request #$pr no pasó o no se aprobó"
  merge_pr "$pr" "$head_sha"
  git -C "$ROOT" fetch -q origin
  sync_branch "$CI_ESTABLE"; sync_branch "$CI_BASE"
  echo "✓ publicado: $CI_ESTABLE y $CI_BASE quedan iguales"
}

sync_branch() {
  if [ "$(git -C "$ROOT" branch --show-current)" = "$1" ]; then
    git -C "$ROOT" merge -q --ff-only "origin/$1"
  else
    git -C "$ROOT" fetch -q . "origin/$1:$1"
  fi
}

baseline() {
  [ -d "$OUT" ] || die "primero ejecuta las revisiones"
  mkdir -p "$ROOT/ci/baseline"
  local f
  for f in "$OUT"/*.claves; do [ -f "$f" ] && cp "$f" "$ROOT/ci/baseline/$(basename "${f%.claves}").txt"; done
  echo "Línea base escrita en ci/baseline/. Revísala antes de hacer commit: son hallazgos que se aceptan."
}

load_conf "$ROOT"
case "${1:-}" in
  ci) prepare_clone; run_checks ;;
  seguridad) prepare_clone; scanners scan_secrets scan_code scan_dependencies ;;
  zap) prepare_clone; (cd "$WORK" && for e in "${CI_PASOS[@]}"; do case ${e%%::*} in instalar|compilar) sh_run "${e#*::}" || exit 1 ;; esac; done) && scan_api ;;
  sonar) prepare_clone; run_checks; scan_quality ;;
  todo) NVD_OBLIGATORIO=1; prepare_clone; all_stages ;;
  integrar) NVD_OBLIGATORIO=1; integrate ;;
  publicar) publish ;;
  prepush) prepush ;;
  linea-base) baseline ;;
  *) sed -n '2,3p' "$0"; exit 2 ;;
esac
