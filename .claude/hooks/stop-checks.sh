#!/usr/bin/env bash
# Day 12: the checks CI runs, before the agent says it's done.
# Exit 2 hands the failure back to the agent, so it fixes it instead of stopping.
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

# Nothing changed since the last commit, or only Markdown: nothing to check.
changed=$( { git diff --name-only HEAD; git ls-files --others --exclude-standard; } | grep -v '\.md$' )
[ -z "$changed" ] && exit 0

{ bun run check-types && bun biome check . && bun run test; } 1>&2 || exit 2
