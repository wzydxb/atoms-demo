import http from 'node:http';
import assert from 'node:assert/strict';
const code=`import React,{useState} from 'react'; export default function App(){const [n,setN]=useState(0);return <button onClick={()=>setN(n+1)}>计数 {n}</button>;}`;
let providerCalls=0;
const provider=http.createServer(async(req,res)=>{
 let raw='';for await (const chunk of req)raw+=chunk;
 const body=JSON.parse(raw);
 providerCalls++;
 const broken=body.model==='partial-failure' && body.messages[0].content.includes('视觉方案 B');
 const output=broken?'No complete application':`<version_title>接口测试</version_title><file path="src/App.tsx">${code}</file>`;
 res.writeHead(200,{'Content-Type':'text/event-stream'});
 res.end(`data: ${JSON.stringify({choices:[{delta:{content:output}}]})}\n\ndata: [DONE]\n\n`);
});
await new Promise(resolve=>provider.listen(3188,'127.0.0.1',resolve));
const root='http://localhost:3187/api/projects';
try{
 for(const model of ['two-successes','partial-failure']){
  const created=await fetch(root,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'本地接口回归 '+model})}).then(r=>r.json());
  const p=created.project;
  assert.ok(p?.id);
  const response=await fetch(`${root}/${p.id}/race`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:'做一个中文计数器',locale:'zh',customLlm:{apiKey:'test-only',baseUrl:'http://127.0.0.1:3188',model}})});
  assert.equal(response.status,200);
  const events=(await response.text()).trim().split('\n\n').map(s=>JSON.parse(s.slice(5)));
  assert.equal(events.at(-1).type,'done');
  const result=events.find(e=>e.type==='message_saved'&&e.message.artifact?.type==='race_result').message;
  const candidates=result.artifact.candidates;
  assert.equal(candidates.filter(c=>c.status==='ready').length,model==='two-successes'?2:1);
  const chosen=candidates.find(c=>c.status==='ready');
  const selected=await fetch(`${root}/${p.id}/race/select`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({candidate:chosen,messageId:result.id,locale:'zh'})});
  assert.equal(selected.status,200);
  const saved=await selected.json();
  assert.match(saved.version.files['src/App.tsx'],/计数/);
  const reopened=saved.project.messages.find(m=>m.id===result.id).artifact;
  assert.equal(reopened.selectedLaneId,chosen.laneId);
  console.log(`PASS ${model}: lane results, persisted candidates, winner selection and history verified`);
  if(model==='two-successes'){
   const before=providerCalls;
   const repairedResponse=await fetch(`${root}/${p.id}/race`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:'修复 B 方案',locale:'zh',customLlm:{apiKey:'test-only',baseUrl:'http://127.0.0.1:3188',model},repairContext:{errorMessage:'event handler failed',source:code,failedLaneId:'B',sourceMessageId:result.id}})});
   const repairedEvents=(await repairedResponse.text()).trim().split('\n\n').map(s=>JSON.parse(s.slice(5)));
   const repaired=repairedEvents.find(e=>e.type==='message_saved'&&e.message.artifact?.type==='race_result').message.artifact;
   assert.equal(providerCalls-before,1);
   assert.deepEqual(repaired.candidates.find(c=>c.laneId==='A'),candidates.find(c=>c.laneId==='A'));
   assert.equal(repaired.candidates.find(c=>c.laneId==='B').status,'ready');
   console.log('PASS repair: only failed lane regenerated; successful lane preserved unchanged');
  }

 }
}finally{provider.close();}
