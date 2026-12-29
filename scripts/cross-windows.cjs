'use strict'
// Optional macOS -> Windows fallback for maintainers with llvm-mingw and NSIS.
// The native Windows job builds MSVC packages, including MSI, separately.
const path=require('node:path')
const fs=require('node:fs')
const {spawnSync}=require('node:child_process')
const root=path.resolve(__dirname,'..')
const target='x86_64-pc-windows-gnullvm'
const targetDir=process.env.CARGO_TARGET_DIR||path.join(root,'src-tauri','target')
const release=path.resolve(targetDir,target,'release')
const loader=path.join(release,'WebView2Loader.dll')
function tauri(...args){
  const command=path.join(root,'node_modules','@tauri-apps','cli','tauri.js')
  const run=spawnSync(process.execPath,[command,...args],{
    cwd:root,stdio:'inherit',env:{...process.env,SHIZUO_TARGET:'windows'}
  })
  if(run.error)throw run.error
  if(run.status!==0)process.exit(run.status||1)
}
tauri('build','--ci','--target',target,'--no-bundle','--','--locked')
if(!fs.existsSync(loader))throw Error('Missing WebView2Loader.dll')
const config=JSON.stringify({bundle:{resources:{[loader]:'WebView2Loader.dll'}}})
tauri('bundle','--ci','--target',target,'--bundles','nsis','--config',config)
const script=fs.readFileSync(path.join(release,'nsis','x64','installer.nsi'),'utf8')
if(!/^\s*File .*WebView2Loader\.dll/m.test(script))throw Error('NSIS package is missing the WebView2 loader')
