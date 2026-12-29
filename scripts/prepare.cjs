'use strict'
// Tauri packages a closed set of local files. Build the same UI for both
// platforms and only include the offline OCR worker on Windows.
const fs=require('node:fs')
const path=require('node:path')
const zlib=require('node:zlib')
const root=path.resolve(__dirname,'..')
const ui=path.join(root,'src','UI')
const assets=[
  ['tesseract.js/dist/tesseract.min.js','client.js'],
  ['tesseract.js/dist/worker.min.js','worker.js'],
  ['tesseract.js-core/tesseract-core.wasm.js','core.js'],
  ['tesseract.js/LICENSE.md','license.txt'],
  ['tesseract.js-core/LICENSE','core-license.txt'],
  ['tesseract.js/dist/worker.min.js.LICENSE.txt','worker-license.txt'],
  ['tesseract.js/dist/tesseract.min.js.LICENSE.txt','client-license.txt'],
  ...['eng','chi_sim'].map(lang=>['@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz',lang+'.traineddata'])
]
const files=['index.html','logo.svg','main.css','platform.js','app.js','icons.js','previews.js',
  'recovery.js','references.js','library.js','transfer.js','search.js','selection.js','storage.js','tray.js','window.js']

// Do not bundle stray files or write through symlinks in a reused build directory.
function check(folder,names,subdir){
  if(!fs.existsSync(folder)){fs.mkdirSync(folder,{recursive:true});return}
  if(!fs.lstatSync(folder).isDirectory())throw Error('Invalid frontend staging directory')
  for(const item of fs.readdirSync(folder,{withFileTypes:true})){
    if(item.name===subdir&&item.isDirectory())continue
    if(!item.isFile()||!names.includes(item.name)||fs.lstatSync(path.join(folder,item.name)).nlink!==1)
      throw Error('Unexpected build output in '+folder+': '+item.name)
  }
}

function prepare(out,platform){
  const windows=['win32','windows'].includes(platform)
  const target=path.join(out,'ocr')
  check(out,files,'ocr')
  if(windows||fs.existsSync(target))check(target,assets.map(([,name])=>name))
  for(const file of files){
    const src=path.join(ui,file),dest=path.join(out,file)
    if(file!=='index.html'){fs.copyFileSync(src,dest);continue}
    // Tauri injects its own CSP, including the local IPC endpoint.
    const html=fs.readFileSync(src,'utf8').replace(/<meta http-equiv="Content-Security-Policy".*?>\r?\n/,'')
    fs.writeFileSync(dest,html)
  }
  if(windows){
    for(const [input,name] of assets){
      const bytes=fs.readFileSync(path.join(root,'node_modules',input))
      fs.writeFileSync(path.join(target,name),input.endsWith('.gz')?zlib.gunzipSync(bytes):bytes)
    }
  }else if(fs.existsSync(target)){
    for(const [,name] of assets)fs.rmSync(path.join(target,name),{force:true})
    fs.rmdirSync(target)
  }
  console.log('Prepared Shizuo for '+platform+(windows?' with offline Chinese and English OCR':''))
}
if(require.main===module)prepare(path.join(root,'desktop-ui'),process.env.SHIZUO_TARGET||process.env.TAURI_ENV_PLATFORM||process.platform)
module.exports=prepare
