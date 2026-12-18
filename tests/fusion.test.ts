import test from "node:test";
import assert from "node:assert/strict";
import { buildFusionMessages, FusionInputError, parseFusionRecipe } from "../src/lib/fusion";
import type { RaceArtifact, FusionRecipe } from "../src/lib/types";
const recipe: FusionRecipe = { layout:"A",visual:"B",behavior:"A",regions:[{source:"B",description:"统计卡片"}],instruction:"保持中文" };
const race: RaceArtifact = {type:"race_result",prompt:"中文计数器",candidates:(["A","B"] as const).map(laneId=>({laneId,model:`model-${laneId}`,modelLabel:`Model ${laneId}`,styleLabelZh:"测试",styleLabelEn:"Test",status:"ready",files:{"src/App.tsx":`export default function App(){return <div>${laneId}</div>}`}}))};
test("fusion recipe preserves explicit source choices and trims descriptions",()=>{
 assert.deepEqual(parseFusionRecipe({...recipe,regions:[{source:"B",description:"  统计卡片  "}]}),recipe);
});
test("unknown lanes are rejected rather than silently substituting sources",()=>{
 assert.throws(()=>parseFusionRecipe({...recipe,layout:"C"}),FusionInputError);
});
test("component rules require descriptions and have a bounded count",()=>{
 assert.throws(()=>parseFusionRecipe({...recipe,regions:[{source:"A",description:" "}]}),/区域|region/);
 assert.throws(()=>parseFusionRecipe({...recipe,regions:Array(5).fill({source:"A",description:"card"})}),/4|four/);
});
test("additional instructions and region descriptions have explicit size limits",()=>{
 assert.throws(()=>parseFusionRecipe({...recipe,instruction:"x".repeat(1201)}),/1200/);
 assert.throws(()=>parseFusionRecipe({...recipe,regions:[{source:"A",description:"x".repeat(301)}]}),/300/);
});
test("fusion prompt includes both complete sources, recipe and semantic-reimplementation contract",()=>{
 const messages=buildFusionMessages(race,recipe,"zh");
 assert.match(messages[0].content,/SEMANTICALLY REIMPLEMENTING/);
 assert.match(messages[0].content,/never concatenate/);
 assert.match(messages[1].content,/SOURCE A \(Model A\)/);
 assert.match(messages[1].content,/SOURCE B \(Model B\)/);
 assert.match(messages[1].content,/统计卡片/);
 assert.match(messages[1].content,/"visual": "B"/);
});
test("creating a fusion prompt does not mutate either candidate",()=>{
 const snapshot=JSON.stringify(race);
 buildFusionMessages(race,recipe,"en");
 assert.equal(JSON.stringify(race),snapshot);
});
test("fusion rejects missing or failed source candidates",()=>{
 assert.throws(()=>buildFusionMessages({...race,candidates:[race.candidates[0]]},recipe,"zh"),/候选|candidates/);
 assert.throws(()=>buildFusionMessages({...race,candidates:[race.candidates[0],{...race.candidates[1],status:"error"}]},recipe,"zh"),/候选|candidates/);
});
test("oversized source context is rejected without silently truncating selected components",()=>{
 const large={...race,candidates:race.candidates.map(candidate=>({...candidate,files:{"src/App.tsx":"x".repeat(61000)}}))};
 assert.throws(()=>buildFusionMessages(large,recipe,"zh"),/过大|limit/);
});
