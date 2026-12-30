# Beecomb Agents

## Flujo de ramas

`feature/<nombre>` → `develop` → `master`. Manda sobre cualquier otra convención de ramas.

- Toda rama de trabajo sale de `develop`, se llama `feature/<nombre>` y vuelve a `develop`.
- **`master` nunca va por delante de `develop`**: solo recibe commits que `develop` ya tiene. Nunca se commitea directo en ninguna de las dos.
- Las `feature` se integran con `make integrar` (nunca con `git merge`): ejecuta el CI local completo (pruebas, secretos, OWASP y SonarQube, este solo sobre los archivos nuestros) y solo avanza `develop` si pasa. El hook `pre-push` rechaza un commit que no haya pasado.
- `develop` pasa a `master` con `make publicar` (no desde la web): abre el pull request, espera el CI de GitHub, pide confirmación y avanza `master` al mismo commit.
- Integrar en `develop` o en `master`, y hacer push, requiere aprobación explícita del usuario. El repositorio es público.

## Privacidad

Nada de telemetría ni de conexiones fuera del equipo: `scripts/stays-local.test.ts` lo comprueba y no se relaja.
