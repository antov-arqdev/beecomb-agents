# CI local (ci/run.sh): se ejecuta sobre el último commit, en un clon limpio.
.PHONY: ci seguridad sonar todo integrar publicar linea-base

ci seguridad sonar todo integrar publicar linea-base:
	@bash ci/run.sh $@
