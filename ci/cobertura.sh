#!/usr/bin/env bash
# Part of Beecomb Agents (Apache-2.0); see NOTICE.
# Runs the three test suites at once and leaves their coverage in coverage/*.info.
set -uo pipefail
cd "$(dirname "$0")/.."
rm -rf coverage; mkdir -p coverage
suite() {
  local name=$1; shift
  node_modules/.bin/tsx --experimental-test-coverage --test-reporter=lcov --test-reporter-destination="coverage/$name.info" \
    --test-reporter=spec --test-reporter-destination="coverage/$name.log" "$@"
}
suite extension --test 'extension/test/**/*.test.ts' & a=$!
suite web --tsconfig web/tsconfig.json --test 'web/hooks/**/*.test.ts' 'web/lib/**/*.test.ts' & b=$!
suite scripts --test 'scripts/**/*.test.ts' 'app/src/**/*.test.ts' & c=$!
code=0
wait $a || code=1; wait $b || code=1; wait $c || code=1
grep -hE '^ℹ (pass|fail) ' coverage/*.log
[ $code -eq 0 ] || grep -hA 25 'failing tests' coverage/*.log
exit $code
