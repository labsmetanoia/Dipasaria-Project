#!/usr/bin/env bash
# Netlify runs this before every build (netlify.toml → ignore). Exit 0 skips the build, exit 1 builds.
# On the free plan each production deploy costs 15 of the 300 monthly credits, so a production build runs only for
# main, or for another production branch when the latest commit message contains [deploy]. Deploy previews of pull
# requests cost no credits and always build.
if [ "${CONTEXT:-}" != "production" ]; then exit 1; fi
if [ "${BRANCH:-}" = "main" ]; then exit 1; fi
if git log -1 --pretty=%B | grep -qF "[deploy]"; then exit 1; fi
echo "Skipped: production branch ${BRANCH:-?} builds only when the commit message contains [deploy] (saves credits)."
exit 0
