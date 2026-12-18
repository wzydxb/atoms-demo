// Run against an isolated local production server on port 3187. No production data is used.
import http from 'node:http';
import assert from 'node:assert/strict';
const root='http://localhost:3187/api/projects';
let fusionCalls=0;
const code=marker=>`import React,{useState} from 'react'; export default function App(){const [n,setN]=useState(0);return <main><h1>${marker}</h1><button onClick={()=>setN(n+1)}>加一 {n}</button></main>;}`;
const provider=http.createServer(async(req,res)=>{
 let raw=''; for await(const chunk of req) raw+=chunk;
 const body=JSON.parse(raw);
 const fusion=body.messages[0].content.includes('application synthesis engineer');
 let output;
 if(fusion){
  fusionCalls++;
  const context=body.messages.map(message=>message.content).join('\n');
  assert.match(context,/SOURCE A/); assert.match(context,/SOURCE B/);
  assert.match(context,/"visual": "B"/); assert.match(context,/统计卡片/);
  output=body.model==='bad-fusion'?'no complete code':`<version_title>计数器融合 C</version_title><summary>A布局与交互，B视觉与统计卡片</summary><file path="src/App.tsx">${code('FUSION_C')}</file>`;
 }else{
  output=`<file path="src/App.tsx">${code(body.messages[0].content.includes('视觉方案 B')?'SOURCE_B':'SOURCE_A')}</file>`;
 }
 res.writeHead(200,{'Content-Type':'text/event-stream'});
 res.end(`data: ${JSON.stringify({choices:[{delta:{content:output}}]})}\n\ndata: [DONE]\n\n`);
});
await new Promise(resolve=>provider.listen(3188,'127.0.0.1',resolve));
const customLlm={apiKey:'test-only',baseUrl:'http://127.0.0.1:3188',model:'fixture'};
const recipe={layout:'A',visual:'B',behavior:'A',regions:[{source:'B',description:'统计卡片'}],instruction:'保持中文'};
const post=(url,body)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const events=async response=>(await response.text()).trim().split('\n\n').map(line=>JSON.parse(line.slice(5)));
const detail=async id=>(await fetch(`${root}/${id}`).then(r=>r.json())).project;
try{
 const project=(await post(root,{title:'Fusion integration'}).then(r=>r.json())).project;
 const raceEvents=await events(await post(`${root}/${project.id}/race`,{prompt:'中文计数器',locale:'zh',customLlm}));
 const source=raceEvents.find(event=>event.type==='message_saved'&&event.message.artifact?.type==='race_result').message;
 const a=source.artifact.candidates.find(candidate=>candidate.laneId==='A');
 const adoptedA=await post(`${root}/${project.id}/race/select`,{candidate:a,messageId:source.id,locale:'zh'}).then(r=>r.json());
 const currentBefore=adoptedA.version.id;
 const sourceBefore=JSON.stringify((await detail(project.id)).messages.find(message=>message.id===source.id).artifact);
 assert.equal((await post(`${root}/${project.id}/fusion`,{sourceMessageId:'foreign-message',recipe,customLlm})).status,400);
 assert.equal((await post(`${root}/${project.id}/fusion`,{sourceMessageId:source.id,recipe:{...recipe,layout:'C'},customLlm})).status,400);
 console.log('PASS source ownership and recipe validation');
 const failed=await events(await post(`${root}/${project.id}/fusion`,{sourceMessageId:source.id,recipe,customLlm:{...customLlm,model:'bad-fusion'}}));
 assert.ok(failed.some(event=>event.type==='error'));
 assert.equal(fusionCalls,2);
 assert.equal((await detail(project.id)).currentVersionId,currentBefore);
 assert.equal((await detail(project.id)).messages.filter(message=>message.artifact?.type==='fusion_result').length,0);
 console.log('PASS failed generation never saves a broken C or changes current version');
 const generated=await events(await post(`${root}/${project.id}/fusion`,{sourceMessageId:source.id,recipe,locale:'zh',customLlm}));
 const saved=generated.find(event=>event.type==='fusion_saved').message;
 assert.equal(generated.at(-1).type,'done');
 assert.deepEqual(saved.artifact.recipe,recipe);
 assert.match(saved.artifact.files['src/App.tsx'],/FUSION_C/);
 const after=await detail(project.id);
 assert.equal(after.currentVersionId,currentBefore);
 assert.equal(after.versions.length,1);
 assert.equal(JSON.stringify(after.messages.find(message=>message.id===source.id).artifact),sourceBefore);
 console.log('PASS independent C draft, recipe persistence and unchanged A/B/current');
 const foreign=(await post(root,{title:'Other project'}).then(r=>r.json())).project;
 assert.equal((await post(`${root}/${foreign.id}/fusion/select`,{messageId:saved.id})).status,404);
 const adoptedResponse=await post(`${root}/${project.id}/fusion/select`,{messageId:saved.id,locale:'zh',files:{'src/App.tsx':'forged client code'}});
 assert.equal(adoptedResponse.status,200);
 const adopted=await adoptedResponse.json();
 assert.match(adopted.version.files['src/App.tsx'],/FUSION_C/);
 assert.equal(adopted.project.currentVersionId,adopted.version.id);
 assert.equal(adopted.project.versions.length,2);
 assert.equal(adopted.project.messages.find(message=>message.id===saved.id).artifact.selectedVersionId,adopted.version.id);
 const again=await post(`${root}/${project.id}/fusion/select`,{messageId:saved.id}).then(r=>r.json());
 assert.equal(again.alreadyAdopted,true); assert.equal(again.project.versions.length,2);
 console.log('PASS adoption uses server-saved C, rejects foreign drafts and avoids repeat snapshots');
 const reverted=await post(`${root}/${project.id}/revert`,{versionId:currentBefore,locale:'zh'}).then(r=>r.json());
 assert.equal(reverted.project.currentVersionId,currentBefore);
 assert.equal(JSON.stringify(reverted.project.messages.find(message=>message.id===source.id).artifact),sourceBefore);
 assert.equal(reverted.project.messages.find(message=>message.id===saved.id).artifact.files['src/App.tsx'],saved.artifact.files['src/App.tsx']);
 console.log('PASS rollback restores A while C and original race remain recoverable');
}finally{provider.close();}
