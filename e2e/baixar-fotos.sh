#!/bin/sh
set -e
cd "$(dirname "$0")/.."
D=.local/e2e-fotos
mkdir -p "$D"
UA="angrafight-e2e/1.0"
baixar() { [ -s "$D/$1" ] || curl -fsSL -A "$UA" -o "$D/$1" "https://commons.wikimedia.org/wiki/Special:FilePath/$2?width=900"; }
baixar obama-2012.jpg President_Barack_Obama.jpg
baixar obama-2009.jpg Official_portrait_of_Barack_Obama.jpg
baixar biden.jpg Joe_Biden_presidential_portrait.jpg
baixar harris.jpg Kamala_Harris_Vice_Presidential_Portrait.jpg
node e2e/montar-turma.mjs "$D"
