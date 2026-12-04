#!/bin/sh
set -eu

# A fresh Render disk can be owned by root. Only initialize the mount directory itself.
if [ "${QUEST_DATA_DIR:-}" = /var/data ] && [ -d /var/data ]; then
    chown meyu:meyu /var/data
fi

exec setpriv --reuid=meyu --regid=meyu --init-groups --no-new-privs \
    java -Djava.awt.headless=true -jar /app/meyu.jar
