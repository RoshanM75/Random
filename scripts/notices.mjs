import {appendFileSync,readFileSync} from 'node:fs'

// Vite collects JS module notices. Include the bundled fonts and the license
// omitted from the React Three Fiber npm tarball as well.
for (const [name,path] of [
  ['Inter','node_modules/@fontsource-variable/inter/LICENSE'],
  ['IBM Plex Mono','node_modules/@fontsource/ibm-plex-mono/LICENSE'],
  ['React Three Fiber','scripts/fiber-license.txt'],
]) {
  appendFileSync('dist/THIRD-PARTY.md','\n## '+name+'\n\n'+readFileSync(path,'utf8')+'\n')
}
