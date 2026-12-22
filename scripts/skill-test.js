const fs=require("fs"),Module=require("module"),orig=Module._load;Module._load=function(r,...a){return r==="vscode"?{}:orig.call(this,r,...a)};
const R=""+process.env.ZINGZAO_REPO+"/extension/",F=""+process.env.BIGDEMO_DIR+"/flask";
process.env.ZING_SWARM_WORK=""+process.env.BIGDEMO_DIR+"/work";
const swarm=require(R+"swarm"),trail=require(R+"trail"),cm=require(R+"cardmeta");
(async()=>{
 const it=trail.add(F,{kind:"bug",title:"Add flask.slug.slugify",text:"Make tests/test_slug.py pass with a new module src/flask/slug.py. Follow the pinned skill.",by:"you"});
 cm.set(F,it.id,{model:"haiku",rounds:2,skills:["zz-style"],agents:["planner","builder","tester","fixer","reviewer"],onlyFiles:["src/flask/slug.py"],doneWhen:["tests/test_slug.py passes"],mustNot:["Edit any file under tests/"]});
 const r=swarm.give(F,it.id,"claude",{},{home:require("os").homedir()});console.log("card",it.id,"run",r.id);
 let last=0;const t0=Date.now();
 for(;;){const s=swarm.read(F,r.id);if(s.status==="waiting"&&Date.now()-last>8000){last=Date.now();swarm.decide(F,r.id,"approve","",process.env)}
  if(["deployed","gave-up","failed","stopped","rejected"].includes(s.status)){console.log("RUN",s.status,"$"+(s.spent||0).toFixed(3));break}
  if(Date.now()-t0>400000)break;await new Promise(r=>setTimeout(r,2000))}
 swarm.settle(F);
 const f=F+"/src/flask/slug.py";if(fs.existsSync(f)){const t=fs.readFileSync(f,"utf8");console.log("first line:",JSON.stringify(t.split(/\r?\n/)[0]));
  const defs=[...t.matchAll(/def (\w+)\([^)]*\)[^:]*:\s*\n\s*(?:"""|\x27\x27\x27)(.*)/g)];console.log("functions:",defs.map(m=>m[1]+" -> "+JSON.stringify(m[2].slice(0,60))).join(" | "))}
 const s=swarm.read(F,r.id);console.log("planner summary mentions zz-style:",/zz-style/i.test(JSON.stringify(s.agents)));
 swarm.stopAll();process.exit(0)})();
