#!/bin/sh
set -eu

# A mounted disk hides the image directory and may have a root-owned mount point.
if [ "${QUEST_DATA_DIR:-}" = /var/data ]; then
    mkdir -p /var/data
    chown meyu:meyu /var/data
    chmod u+rwx /var/data
    if ! mountpoint -q /var/data; then
        printf '%s\n' 'WARNING: /var/data is using ephemeral storage. Data may be lost on restart or redeploy.' >&2
    fi
fi

exec setpriv --reuid=meyu --regid=meyu --init-groups --no-new-privs \
    java -XX:MaxRAMPercentage="${QUEST_HEAP_PERCENT:-45}" -Djava.awt.headless=true -jar /app/meyu.jar
