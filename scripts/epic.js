const fs=require("fs"),path=require("path"),cp=require("child_process"),Module=require("module"),orig=Module._load;Module._load=function(r,...a){return r==="vscode"?{}:orig.call(this,r,...a)};
const R=process.env.ZINGZAO_REPO+"/extension/",F=process.env.BIGDEMO_DIR+"/flask";
const swarm=require(R+"swarm"),trail=require(R+"trail"),cm=require(R+"cardmeta"),beads=require(R+"beads");
const env={ZING_SWARM_WORK:process.env.BIGDEMO_DIR+"/work",PYTHONPATH:"src",ZING_SWARM_DELAY:"0"};
const IDS=path.join(__dirname,"epic-ids.json");
const SPEC="docs/specs/observability-pack.md";
const T=[
 {k:"types",title:"Fix the type errors in src/flask/request_id.py",text:"Run: mypy src/flask/request_id.py. Make it clean without changing behavior. tests/test_request_id*.py must keep passing.",after:[],card:{model:"haiku",rounds:2,agents:["planner","builder","tester","fixer","reviewer"],only:["src/flask/request_id.py"],done:["mypy src/flask/request_id.py has no errors","All tests still pass"]}},
 {k:"jsonlog",title:"JSON log formatter (flask.jsonlog)",text:"Build src/flask/jsonlog.py with JSONFormatter so tests/test_jsonlog.py passes. See "+SPEC+".",after:[0],card:{model:"haiku",rounds:3,agents:["planner","builder","tester","fixer","reviewer"],only:["src/flask/jsonlog.py"],done:["tests/test_jsonlog.py passes","ruff and mypy are clean for the file"]}},
 {k:"timing",title:"Request timing and slow request warning (flask.timing)",text:"Build src/flask/timing.py with RequestTiming so tests/test_timing.py passes. See "+SPEC+".",after:[0],card:{model:"sonnet",rounds:3,agents:["planner","builder","tester","fixer","reviewer"],only:["src/flask/timing.py"],done:["tests/test_timing.py passes","ruff and mypy are clean for the file"]}},
 {k:"health",title:"Health and readiness endpoints (flask.health)",text:"Build src/flask/health.py with Health so tests/test_health.py passes. Checks run at the same time and each is time limited. See "+SPEC+".",after:[0],card:{model:"sonnet",rounds:4,debate:true,builders:3,agents:[],only:["src/flask/health.py"],done:["tests/test_health.py passes","ruff and mypy are clean for the file"]}},
 {k:"ratelimit",title:"Rate limiter (flask.ratelimit)",text:"Build src/flask/ratelimit.py with RateLimiter so tests/test_ratelimit.py passes. It must be thread safe and bounded in memory. See "+SPEC+".",after:[0],card:{model:"opus",rounds:4,debate:true,agents:[],only:["src/flask/ratelimit.py"],done:["tests/test_ratelimit.py passes","ruff and mypy are clean for the file"]}},
 {k:"example",title:"Example app using all four pieces",text:"Build examples/observability/app.py with create_app(stream=None) so tests/test_observability.py passes. Health endpoints are exempt from limiting and logging. See "+SPEC+".",after:[1,2,3,4],card:{model:"sonnet",rounds:3,builders:3,agents:["planner","builder","tester","fixer","reviewer"],only:["examples/observability/app.py","examples/observability/README.rst"],done:["tests/test_observability.py passes","The whole suite still passes"]}},
 {k:"docs",title:"Docs and changelog for the observability pack",text:"Add docs/patterns/observability.rst (listed in docs/patterns/index.rst) and CHANGES.rst lines for jsonlog, timing, health, ratelimit. Describe only what exists in src/flask.",after:[5],card:{model:"haiku",rounds:2,agents:["planner","builder","reviewer"],only:["docs/patterns/observability.rst","docs/patterns/index.rst","CHANGES.rst"],done:["The docs name every config key the code reads","The page is in the index"]}},
];
const PY=process.env.BIGDEMO_DIR+"/venv/Scripts/python.exe";
const TESTFILE={1:"tests/test_jsonlog.py",2:"tests/test_timing.py",3:"tests/test_health.py",4:"tests/test_ratelimit.py",5:"tests/test_observability.py"};
const MODS=["src/flask/request_id.py","src/flask/jsonlog.py","src/flask/timing.py","src/flask/health.py","src/flask/ratelimit.py"];
// Only what should exist by card i is tested and type checked: the red tests of later cards must not fail this one.
function scopeGates(i){const h=JSON.parse(fs.readFileSync(F+"/.zing/harness.json","utf8"));
  const ign=Object.entries(TESTFILE).filter(([k])=>Number(k)>i).map(([,f])=>" --ignore="+f).join("");
  const mods=MODS.filter((m)=>fs.existsSync(F+"/"+m));
  for(const g of h.gates){if(g.id==="tests")g.command=PY+" -m pytest -q -p no:cacheprovider"+ign;if(g.id==="types")g.command=PY+" -m mypy "+mods.join(" ");}
  fs.writeFileSync(F+"/.zing/harness.json",JSON.stringify(h,null,2));}
const gates=()=>JSON.parse(fs.readFileSync(F+"/.zing/harness.json","utf8")).gates;
function runGate(g){try{const o=cp.execSync(g.command,{cwd:F,encoding:"utf8",env:{...process.env,PYTHONPATH:"src"},stdio:["ignore","pipe","pipe"],timeout:300000});return{ok:true,out:o.slice(-300)}}catch(e){return{ok:false,out:((e.stdout||"")+(e.stderr||"")).slice(-1500)}}}
const TERM=["answered","finished","gave-up","failed","stopped","deployed","rejected"];
function watch(runId){return new Promise((res)=>{let appr=false,lastAppr=0;const t0=Date.now(),seen=new Set();const iv=setInterval(()=>{const x=swarm.read(F,runId);
  for(const a of x.agents||[]){const k=a.agent+":"+a.status;if(!seen.has(k)){seen.add(k);console.log("   "+((Date.now()-t0)/1000).toFixed(0)+"s",a.agent,a.status)}}
  if(x.status==="waiting"&&(!appr||Date.now()-lastAppr>8000)){appr=true;lastAppr=Date.now();const ap=x.approval||{};console.log("   WAITING files:",(ap.files||[]).map(f=>f.file).join(","),"| tests ran:",ap.tests&&ap.tests.ran,"| checks:",Object.keys(ap.checks||{}).join(",")||"-");swarm.decide(F,runId,"approve","",env);return}
  if(TERM.includes(x.status)){clearInterval(iv);res(x)}},2000);setTimeout(()=>{clearInterval(iv);res(swarm.read(F,runId))},900000)})}
async function runCard(id,t,label){
  const c=t.card;cm.set(F,id,{priority:"high",model:c.model,rounds:c.rounds,debate:!!c.debate,builders:c.builders||"",agents:c.agents,skills:[],doneWhen:c.done,mustNot:["Edit any file under tests/","Add a dependency"],onlyFiles:c.only});
  try{cm.attach(F,id,[SPEC])}catch(e){}
  const r=swarm.give(F,id,"claude",env,{home:require("os").homedir()});console.log(label,id,"->",r.id,"model",c.model);
  const x=await watch(r.id);swarm.settle(F);
  console.log("   STATUS",x.status,"spent $"+(x.spent||0).toFixed(3),x.error||"");
  return x;
}
(async()=>{
 const cmd=process.argv[2];
 if(cmd==="init"){beads.setup(F);const ids=beads.plan(F,T.map(t=>({title:t.title,text:t.text,after:t.after})));fs.writeFileSync(IDS,JSON.stringify(ids));console.log("beads",ids.join(" "));return;}
 const ids=JSON.parse(fs.readFileSync(IDS,"utf8"));let total=0;const report=[];
 const only=process.argv[3]?process.argv[3].split(",").map(Number):T.map((_,i)=>i);
 for(const i of only){
  const t=T[i],id=ids[i];console.log("\n=== "+(i+1)+". "+t.title);
  scopeGates(i);let x=await runCard(id,t,"build");scopeGates(i);total+=x.spent||0;
  let state={card:id,step:t.k,status:x.status,spent:x.spent||0,gates:{}};
  for(let round=0;round<2;round++){
    let bad=null;for(const g of gates()){const r=runGate(g);state.gates[g.id]=r.ok;console.log("   gate",g.id,r.ok?"PASS":"FAIL");if(!r.ok&&!bad)bad={g,out:r.out};}
    if(!bad)break;
    // the harness loop: a failing gate becomes a bug that is given to the agents
    const b=trail.add(F,{kind:"bug",title:"Gate "+bad.g.id+" fails after "+t.k,text:"Run: "+bad.g.command+"\nOutput:\n"+bad.out.slice(-1200),by:"harness"});
    cm.set(F,b.id,{model:"sonnet",rounds:2,agents:["planner","builder","tester","fixer","reviewer"],onlyFiles:t.card.only,mustNot:["Edit any file under tests/"],doneWhen:["The "+bad.g.id+" gate passes"]});
    console.log("   repair bug",b.id);const r=swarm.give(F,b.id,"claude",env,{home:require("os").homedir()});const y=await watch(r.id);swarm.settle(F);total+=y.spent||0;console.log("   repair",y.status,"$"+(y.spent||0).toFixed(3));state.repaired=(state.repaired||0)+1;
  }
  report.push(state);fs.writeFileSync(path.join(__dirname,"epic-report.json"),JSON.stringify({total,report},null,1));
  if(!["deployed"].includes(x.status)){console.log("STOP: card did not deploy");break}
 }
 console.log("\nTOTAL $"+total.toFixed(2));console.log(JSON.stringify(report));
})().catch(e=>{console.log("ERR",e.stack||e.message)}).finally(()=>{swarm.stopAll();setTimeout(()=>process.exit(0),500)});
