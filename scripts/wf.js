const Module=require("module"),orig=Module._load;Module._load=function(r,...a){return r==="vscode"?{}:orig.call(this,r,...a)};
const R=process.env.ZINGZAO_REPO+"/extension/",F=process.env.BIGDEMO_DIR+"/flask";
const swarm=require(R+"swarm"),wf=require(R+"workflows");
wf.save(F,{name:"risk-then-test",steps:[{type:"think",do:"Read src/flask/request_id.py and tests/test_request_id*.py. List the three most likely ways request ids could still go wrong in production."},{type:"test",do:""}]});
const env={ZING_SWARM_WORK:process.env.BIGDEMO_DIR+"/work",PYTHONPATH:"src",ZING_SWARM_DELAY:"0"};
const r=swarm.start(F,"Check the request id feature for production risks, then run the tests.","claude",env,{workflow:"risk-then-test",cardModel:"haiku",home:require("os").homedir()});
const t0=Date.now(),iv=setInterval(()=>{const x=swarm.read(F,r.id);if(["answered","finished","failed","gave-up","stopped","waiting","deployed"].includes(x.status)||Date.now()-t0>300000){clearInterval(iv);console.log(x.status,x.error||"",x.spent);console.log(x.agents.map(a=>a.agent+":"+a.status+" "+(a.summary||"").slice(0,500)).join("\n"));swarm.stopAll();process.exit(0)}},2000);
