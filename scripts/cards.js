// Fills Board task cards like the Details form does, then hands them to the real agents.
const fs=require("fs"),path=require("path"),Module=require("module"),orig=Module._load;Module._load=function(r,...a){return r==="vscode"?{}:orig.call(this,r,...a)};
const R=process.env.ZINGZAO_REPO+"/extension/",F=process.env.BIGDEMO_DIR+"/flask";
const swarm=require(R+"swarm"),trail=require(R+"trail"),cm=require(R+"cardmeta");
const env={ZING_SWARM_WORK:process.env.BIGDEMO_DIR+"/work",PYTHONPATH:"src",ZING_SWARM_DELAY:"0"};
const [phase,id]=process.argv.slice(2);
const TERM=["answered","finished","gave-up","failed","stopped","deployed","rejected"];
function watch(runId,approve){return new Promise((res)=>{let appr=false;const t0=Date.now(),seen=new Set();const iv=setInterval(()=>{const x=swarm.read(F,runId);
  for(const a of x.agents||[]){const k=a.agent+":"+a.status;if(!seen.has(k)){seen.add(k);console.log(((Date.now()-t0)/1000).toFixed(0)+"s",a.agent,a.status)}}
  if(x.status==="waiting"&&approve&&!appr){appr=true;const ap=x.approval||{};console.log("WAITING files:",JSON.stringify((ap.files||[]).map(f=>f.file)),"\nreview:",(ap.review||"").slice(0,600),"\ntests:",ap.tests&&ap.tests.ran,(ap.tests&&ap.tests.output||"").slice(-90).replace(/\s+/g," "),"\nchecks:",JSON.stringify(Object.keys(ap.checks||{})));swarm.decide(F,runId,"approve","",env);return}
  if(TERM.includes(x.status)||(x.status==="waiting"&&!approve)){clearInterval(iv);res(x)}},2000);
  setTimeout(()=>{clearInterval(iv);res(swarm.read(F,runId))},560000)})}
(async()=>{
 if(phase==="spec"){
  const it=trail.addPlanItem(F,{title:"Request IDs on every response",text:"Every response should carry a request id so a person reading the logs can find all lines of one request. Test file tests/test_request_id.py already exists and defines the behavior.",by:"you",contract:{acceptance:["tests/test_request_id.py passes","A new module flask/request_id.py with RequestID, RequestIDFilter and get_request_id","Documented in docs/patterns and CHANGES.rst"],files:["src/flask/request_id.py","docs/patterns/requestid.rst","docs/patterns/index.rst","CHANGES.rst"]}});
  console.log("card",it.id);
  cm.set(F,it.id,{priority:"high",model:"sonnet",debate:true,agents:["brainstorm","debate","planner","spec"],skills:["explain-codebase"],doneWhen:["A written spec exists that a builder can follow without asking questions","The spec says what to do about a bad incoming id and about error pages"],mustNot:["Change any existing test","Add a new dependency"],onlyFiles:["src/flask/request_id.py","docs/patterns/requestid.rst","docs/patterns/index.rst","CHANGES.rst"]});
  const r=swarm.give(F,it.id,"claude",env,{home:require("os").homedir()});console.log("run",r.id);
  const x=await watch(r.id,false);console.log("STATUS",x.status,x.draft,"spent",x.spent&&x.spent.toFixed(3),x.error||"");
  fs.writeFileSync(path.join(__dirname,"bd-spec.json"),JSON.stringify({card:it.id,...x},null,1));
  if(x.status==="answered"){const d=swarm.saveDraft(F,r.id);cm.attach(F,it.id,[d.rel]);console.log("saved",d.rel,d.text.length);swarm.settle(F);}
  console.log(JSON.stringify(x.perAgent.map(a=>[a.agent,a.calls,+a.usd.toFixed(3)])));
 }
 if(phase==="build"){
  cm.set(F,id,{agents:[],builders:4,rounds:3,debate:false,skills:["agent-skills:test-driven-development"].filter(Boolean),doneWhen:["tests/test_request_id.py passes","The whole test suite still passes","docs/patterns/requestid.rst exists and is in the index"]});
  const r=swarm.give(F,id,"claude",env,{home:require("os").homedir()});console.log("run",r.id);
  const x=await watch(r.id,true);console.log("STATUS",x.status,"spent",x.spent&&x.spent.toFixed(3),x.error||"");
  fs.writeFileSync(path.join(__dirname,"bd-build.json"),JSON.stringify({card:id,...x},null,1));
  console.log(JSON.stringify(x.perAgent.map(a=>[a.agent,a.calls,+a.usd.toFixed(3)])));
 }
 if(phase==="harden"){
  const it=id?{id}:trail.add(F,{kind:"bug",title:"Request ids break in edge cases",text:"tests/test_request_id_ext.py lists the cases that fail today. Fix the code, never the tests.",by:"you"});
  console.log("card",it.id);
  cm.set(F,it.id,{priority:"critical",model:"sonnet",rounds:3,agents:["planner","builder","tester","fixer","reviewer"],doneWhen:["tests/test_request_id_ext.py passes","The whole suite still passes"],mustNot:["Edit any file under tests/","Add a dependency"],onlyFiles:["src/flask/request_id.py","docs/patterns/requestid.rst","CHANGES.rst"]});
  const r=swarm.give(F,it.id,"claude",env,{home:require("os").homedir()});console.log("run",r.id);
  const x=await watch(r.id,true);console.log("STATUS",x.status,"spent",x.spent&&x.spent.toFixed(3),x.error||"");
  fs.writeFileSync(path.join(__dirname,"bd-harden.json"),JSON.stringify({card:it.id,...x},null,1));
  console.log(JSON.stringify(x.perAgent.map(a=>[a.agent,a.calls,+a.usd.toFixed(3)])));
 }
 swarm.stopAll();process.exit(0);
})().catch(e=>{console.log("ERR",e.message);swarm.stopAll();process.exit(1)});
