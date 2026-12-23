#!/bin/sh
# Decides whether Netlify or Vercel should build a commit.
# Exit 0 = skip the build. Exit 1 = build.
#
# A blog post is saved in steps: pictures, then the post file, then the
# GitHub Action commits the finished pages. Only that last commit needs a
# deploy, so commits that touch nothing but blog/posts or blog/images are
# skipped. Their files still go live with the next deploy.

PREV="${CACHED_COMMIT_REF:-$VERCEL_GIT_PREVIOUS_SHA}"
CURR="${COMMIT_REF:-$VERCEL_GIT_COMMIT_SHA}"

# No earlier deploy to compare with, or a redeploy of the same commit: build.
[ -z "$PREV" ] && exit 1
[ -z "$CURR" ] && exit 1
[ "$PREV" = "$CURR" ] && exit 1

# Only blog sources changed: skip. Anything else changed, or git can't
# compare the two commits (exit code 128): build.
git diff --quiet "$PREV" "$CURR" -- . ':(exclude)blog/posts' ':(exclude)blog/images'
case $? in
  0) echo "Only blog post sources or pictures changed; skipping this deploy."; exit 0 ;;
  *) exit 1 ;;
esac
