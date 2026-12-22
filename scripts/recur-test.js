const fs=require("fs"),os=require("os"),path=require("path"),Module=require("module"),orig=Module._load;Module._load=function(r,...a){return r==="vscode"?{}:orig.call(this,r,...a)};
delete process.env.PYTHONPATH;process.env.ZING_SWARM_WORK=""+process.env.BIGDEMO_DIR+"/work";
const R=""+process.env.ZINGZAO_REPO+"/extension/",F=""+process.env.BIGDEMO_DIR+"/flask",id="flask-72j";
const cm=require(R+"cardmeta"),recur=require(R+"recur"),checks=require(R+"checks"),swarm=require(R+"swarm");
const home=fs.mkdtempSync(path.join(os.tmpdir(),"rc-home-")),CMD=cm.get(F,id).checkCmd;checks.approve(home,CMD);
(async()=>{
 console.log("PYTHONPATH in this process:",process.env.PYTHONPATH,"| code broken:",fs.readFileSync(F+"/src/flask/request_id.py","utf8").includes("str(uuid.uuid4())"));
 const d=recur.deps(home);const day=86400000;
 cm.edit(F,id,(c)=>{c.repeatPending="2026-12-30";c.repeatNext="2026-12-30"});
 d.reopen&&(d.isClosed(F,id)&&d.reopen(F,id));
 await Promise.all(recur.tick(F,d,Date.now()+6*day));
 await new Promise(r=>setTimeout(r,3000));
 const run=swarm.list(F).filter(r=>r.ticket===id&&["starting","running","waiting"].includes(r.status))[0];
 console.log("started by itself:",run&&run.id);if(!run){process.exit(1)}
 let last=0;const t0=Date.now();
 for(;;){const s=swarm.read(F,run.id);if(s.status==="waiting"&&Date.now()-last>8000){last=Date.now();const ap=s.approval||{};console.log("waiting; files:",(ap.files||[]).map(f=>f.file).join(","),"| tests ran:",ap.tests&&ap.tests.ran);swarm.decide(F,run.id,"approve","",process.env)}
  if(["deployed","gave-up","failed","stopped","rejected"].includes(s.status)){console.log("RUN",s.status,"$"+(s.spent||0).toFixed(3));break}
  if(Date.now()-t0>500000){console.log("timeout",s.status);break}await new Promise(r=>setTimeout(r,2000))}
 swarm.settle(F);
 await Promise.all(recur.tick(F,d,Date.now()+7*day));
 const c=cm.get(F,id);console.log("NEXT DAY closed:",d.isClosed(F,id),"checks ok:",JSON.stringify(c.checks.slice(-3).map(k=>k.ok)),"| still broken:",fs.readFileSync(F+"/src/flask/request_id.py","utf8").includes("str(uuid.uuid4())"));
 process.exit(0)})();
