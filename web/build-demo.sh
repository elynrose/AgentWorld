#!/bin/sh
# Builds the stand-alone hall into web/demo-dist
set -e; cd "$(dirname "$0")"; npx vite build --config vite.demo.config.ts; mv demo-dist/demo.html demo-dist/index.html; rm -f demo-dist/floor.jpg
node -e "const f=require('fs'),p='demo-dist/index.html',t='<script>self.createImageBitmap = undefined;</script>';let s=f.readFileSync(p,'utf8').replace(/ crossorigin/g,'').replace(t,'');f.writeFileSync(p,s.replace('<script type=\"module\"',()=>t+'<script type=\"module\"'))"
node pack-demo.mjs
