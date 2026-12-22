const Module=require("module"),orig=Module._load;Module._load=function(r,...a){return r==="vscode"?{}:orig.call(this,r,...a)};
const trail=require(""+process.env.ZINGZAO_REPO+"/extension/trail"),F=""+process.env.BIGDEMO_DIR+"/flask";
console.log("hooks",trail.installHooks(F),"guard",trail.installGuardHook(F),"observe",trail.installObserveHook(F));
try{console.log("pushgate",trail.installPushGate(F))}catch(e){console.log("pushgate:",e.message)}
console.log("enforce",trail.setEnforce(F,true));
