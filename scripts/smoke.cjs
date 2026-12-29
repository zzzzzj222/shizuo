'use strict'
const {spawnSync}=require('node:child_process')
const {createHash,randomUUID}=require('node:crypto')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..')
const windows=process.platform==='win32'
const hash=s=>createHash('sha256').update(s).digest('hex')
const write=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,v)}
const target=process.env.CARGO_TARGET_DIR||path.join(root,'src-tauri','target')
const mode=process.env.SHIZUO_TEST_RELEASE==='1'?'release':'debug'
const binary=path.resolve(target,mode,'shizuo'+(windows?'.exe':''))
function run(c,args,opts={}){
  const r=spawnSync(c,args,{cwd:root,stdio:'inherit',...opts})
  if(r.error)throw r.error
  if(r.status!==0)throw Error(c+' exited '+(r.status??r.signal))
  return r
}
run(process.execPath,['scripts/prepare.cjs'])
run('cargo',['build','--locked','--manifest-path','src-tauri/Cargo.toml','--features','smoke',...(mode==='release'?['--release']:[])])
const home=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'shizuo-qa-')))
try{
  const lib=path.join(home,'Documents','Codex')
  const project=path.join(lib,'2026-02-18','island')
  const outputs=path.join(project,'outputs')
  const doc=path.join(outputs,'原稿.md'),id=randomUUID()
  write(path.join(home,'fixture.marker'),'isolated')
  write(doc,'海鸥飞过海岸\n')
  write(path.join(outputs,'灯塔.svg'),fs.readFileSync(path.join(root,'src/UI/logo.svg')))
  write(path.join(outputs,'说明.txt'),'航线')
  write(path.join(outputs,'secret.txt'),'excluded')
  write(path.join(home,'.codex','session_index.jsonl'),JSON.stringify({id,thread_name:'海上航线'}))
  write(path.join(home,'.codex','sessions','2026','02','18','rollout-'+id+'.jsonl'),
    JSON.stringify({type:'session_meta',payload:{id,cwd:project,source:'cli'}})+'\n{invalid message}')
  const data=windows?'data':'Library/Application Support/local.shizuo.mac'
  const libraries=path.join(home,data,'Libraries')
  let profile=path.join(libraries,hash(lib)+'.json')
  if(windows){
    write(profile,JSON.stringify({draft:'保留旧版草稿',note:{[hash(doc)]:'来自 1.2'},stars:[hash(doc)],tray:[hash(doc)]}))
  }else{
    const fixture=path.join(home,'LegacyFixture')
    run('xcrun',['swiftc','-swift-version','5','src/Library.swift','src/Profiles.swift','Tests/LegacyFixture.swift','-o',fixture])
    run(fixture,[home],{env:{...process.env,CFFIXED_USER_HOME:home}})
    const stored=fs.readdirSync(libraries).filter(p=>p.endsWith('.json'))
    assert.equal(stored.length,1)
    profile=path.join(libraries,stored[0])
    assert(JSON.parse(fs.readFileSync(profile)).references[hash(doc)])
  }
  for(const step of ['create','review','erase','reopen']){
    const env={...process.env,SHIZUO_SMOKE_HOME:home}
    if(!windows)env.CFFIXED_USER_HOME=home
    const r=spawnSync(binary,[],{cwd:root,env,timeout:95000,encoding:'utf8',windowsHide:true})
    process.stdout.write((r.stdout||'')+(r.stderr||''))
    if(r.error)throw r.error
    assert.equal(r.status,0)
    assert((r.stderr||'').includes('SMOKE PASS '+step),'Did not receive WebView completion')
    const saved=JSON.parse(fs.readFileSync(profile))
    assert.equal(saved.draft,step==='create'?'保留旧版草稿':step==='review'?'':'退出前最后一个字')
    if(step==='review')assert.equal(saved.previousOrder,null)
    if(step==='create'){
      assert.deepEqual(saved.previousOrder,saved.tray.slice().reverse())
      const portable=JSON.parse(fs.readFileSync(path.join(home,'海岸线.shizuo'),'utf8'))
      assert.deepEqual(portable,{format:'shizuo.plan',version:1,title:'航线导出',draft:'保留旧版草稿',
        files:[{name:'原稿.md'},{name:'灯塔.svg'}]})
      assert.equal(saved.plans.length,2)
    }
    if(step==='erase')fs.renameSync(doc,path.join(outputs,'航线新稿.md'))
    console.log('PASS '+process.platform+' native desktop '+step)
  }
  if(windows&&process.env.RUNNER_ENVIRONMENT==='github-hosted'){
    run('pwsh',['-NoProfile','-File','Tests/contrast-windows.ps1','-Binary',binary],
      {env:{...process.env,SHIZUO_SMOKE_HOME:home},timeout:150000})
  }
}finally{fs.rmSync(home,{recursive:true,force:true})}
