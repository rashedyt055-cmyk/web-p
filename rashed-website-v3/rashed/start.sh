#!/bin/sh
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js 22.13+ required: https://nodejs.org"; exit 1; }
(sleep 1; (xdg-open http://localhost:3000 || open http://localhost:3000) >/dev/null 2>&1) &
echo "RASHED website: http://localhost:3000  (admin: /gogorashed)"
exec node server.js
