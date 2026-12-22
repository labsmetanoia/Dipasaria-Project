#!/usr/bin/env bash
# Netlify runs this before every build (netlify.toml → ignore). Exit 0 skips the build, exit 1 builds.
# On the free plan each production deploy costs 15 of the 300 monthly credits, so a production build runs only when
# it would change the website:
#   - a commit message with [deploy] always builds (any production branch);
#   - main builds when something the site is built from changed since the last published build
#     (src, public, netlify functions, dependencies, build config). A merge that only touches docs, tests,
#     GitHub workflows or SQL files is skipped: it costs nothing and the site stays as it is;
#   - any other production branch is skipped.
# Deploy previews of pull requests cost no credits and always build.
if [ "${CONTEXT:-}" != "production" ]; then exit 1; fi
if git log -1 --pretty=%B | grep -qF "[deploy]"; then exit 1; fi
if [ "${BRANCH:-}" != "main" ]; then
  echo "Skipped: production branch ${BRANCH:-?} builds only when the commit message contains [deploy] (saves credits)."
  exit 0
fi
# Netlify sets CACHED_COMMIT_REF to the commit of the last build it published. Without it (first build, or history
# not fetched), build: a skipped release is worse than a spent deploy.
base="${CACHED_COMMIT_REF:-}"
head="${COMMIT_REF:-HEAD}"
if [ -z "$base" ] || ! git cat-file -e "${base}^{commit}" 2>/dev/null; then exit 1; fi
SITE_PATHS="src public netlify package.json package-lock.json next.config.ts netlify.toml postcss.config.mjs tsconfig.json patches scripts/netlify-ignore.sh"
# shellcheck disable=SC2086
if git diff --quiet "$base" "$head" -- $SITE_PATHS; then
  echo "Skipped: nothing the website is built from changed since the last published build (saves 15 credits). Add [deploy] to the commit message to build anyway."
  exit 0
fi
exit 1
