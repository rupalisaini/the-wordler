#!/usr/bin/env bash
set -e

git add results.json
if git diff --cached --quiet; then
  echo "No changes to commit."
  exit 0
fi

git commit -m "Update wordle bot results"

echo "Committed results.json."

if [ "$1" = "push" ]; then
  git push
  echo "Pushed commit to origin."
fi
