"""Compara los hallazgos de un escáner con la línea base aceptada. Falla si hay nuevos."""
import hashlib
import json
import pathlib
import re
import sys
from urllib.parse import urlsplit

RESOURCE_ID = re.compile(r"(?<=/)(\d+|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})(?=/|$)")


def digest(text):
    return hashlib.sha256(" ".join(text.split()).encode()).hexdigest()[:12]


def gitleaks_key(finding):
    # El Fingerprint incluye el commit: el mismo hallazgo en otro commit no es el aceptado.
    return finding.get("Fingerprint") or f"{finding['RuleID']}|{finding['File']}|{finding['StartLine']}"


def gitleaks(data):
    for f in data or []:
        yield gitleaks_key(f), "ALTA", f"{f['RuleID']} {f['File']}:{f['StartLine']}"


def semgrep(data):
    for r in data.get("results", []):
        path, rule = r["path"], r["check_id"]
        source = pathlib.Path(sys.argv[3]).parents[2] / path
        try:
            line = source.read_text(errors="ignore").splitlines()[r["start"]["line"] - 1]
        except (OSError, IndexError):
            line = str(r["start"]["line"])
        level = r.get("extra", {}).get("severity", "?")
        yield f"{rule}|{path}|{digest(line)}", level, f"{rule.split('.')[-1]} {path}:{r['start']['line']}"


def dependency_check(data):
    for dep in data.get("dependencies", []):
        for v in dep.get("vulnerabilities", []):
            key = f"{v['name']}|{dep['fileName']}"
            yield key, v.get("severity", "?"), f"{v['name']} {dep['fileName']}"


def zap(data):
    """Una clave por alerta, método, ruta y parámetro: aceptar un caso no oculta los demás."""
    for site in data.get("site", []):
        for a in site.get("alerts", []):
            if str(a.get("riskcode")) == "0":  # informativo: no es una vulnerabilidad
                continue
            for i in a.get("instances") or [{}]:
                path = RESOURCE_ID.sub("{id}", urlsplit(i.get("uri", "")).path)
                where = f"{i.get('method', '')} {path}".strip()
                key = f"{a['pluginid']}|{a['alert']}|{where}|{i.get('param', '')}"
                yield key, a.get("riskdesc", "?"), f"{a['alert']} {where}"


PARSERS = {"gitleaks": gitleaks, "semgrep": semgrep, "dependency-check": dependency_check, "zap": zap}


def main():
    tool, report, baseline, out = sys.argv[1:5]
    findings = {k: (level, label) for k, level, label in PARSERS[tool](json.loads(pathlib.Path(report).read_text()))}
    base = pathlib.Path(baseline)
    accepted = set(base.read_text().split("\n")) if base.exists() else set()
    pathlib.Path(out, f"{tool}.claves").write_text("".join(f"{k}\n" for k in sorted(findings)))
    new = [v for k, v in findings.items() if k not in accepted]
    print(f"  {len(findings)} hallazgos, {len(new)} nuevos")
    for level, label in sorted(new)[:40]:
        print(f"    [{level}] {label}"[:200])
    sys.exit(1 if new else 0)


main()
