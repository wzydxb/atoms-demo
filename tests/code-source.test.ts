import test from "node:test";
import assert from "node:assert/strict";
import { resolveCodeSource, shouldCompareCode } from "../src/lib/code-source";
import type { RaceCandidate } from "../src/lib/types";
const makeCandidate = (laneId: "A" | "B", files?: Record<string,string>): RaceCandidate => ({laneId,model:"test",modelLabel:"test",styleLabelZh:"测试",styleLabelEn:"Test",status:files?"ready":"streaming",files});
const a=makeCandidate("A",{"src/App.tsx":"export default function A() {}"});
const b=makeCandidate("B",{"src/App.tsx":"export default function B() {}","src/App.css":"body {}"});

test("unadopted race exposes its generated source even without a current version",()=>{
 const view=resolveCodeSource(undefined,[a,b],null);
 assert.equal(view.files,a.files);
 assert.equal(view.candidate?.laneId,"A");
 assert.equal(view.readOnly,true);
});
test("switching source lane selects that candidate's complete file set",()=>{
 const view=resolveCodeSource(undefined,[a,b],"B");
 assert.equal(view.files,b.files);
 assert.equal(Object.keys(view.files).length,2);
 assert.equal(view.readOnly,true);
});
test("current version remains editable independently of candidate source",()=>{
 const current={"src/App.tsx":"current source"};
 const view=resolveCodeSource(current,[a,b],"current");
 assert.equal(view.files,current);
 assert.equal(view.readOnly,false);
});
test("before all lanes finish, a ready lane's code is immediately available",()=>{
 const view=resolveCodeSource(undefined,[makeCandidate("A"),b],null);
 assert.equal(view.candidate?.laneId,"B");
 assert.equal(view.files,b.files);
});
test("empty project has a stable empty file set rather than a fake App.tsx",()=>{
 const view=resolveCodeSource(undefined,undefined,null);
 assert.deepEqual(view.files,{});
 assert.equal(view.files,resolveCodeSource(undefined,undefined,null).files);
});

test("two available candidates open in comparison layout by default",()=>{
 assert.equal(shouldCompareCode([a,b],null),true);
 assert.equal(shouldCompareCode([a,b],"compare",false),true);
});
test("single-candidate and current-version selections exit comparison layout",()=>{
 assert.equal(shouldCompareCode([a,b],"A"),false);
 assert.equal(shouldCompareCode([a,b],"B"),false);
 assert.equal(shouldCompareCode([a,b],"current"),false);
 assert.equal(shouldCompareCode([a,b],null,false),false);
});
test("comparison waits for both code file sets instead of showing an empty lane",()=>{
 assert.equal(shouldCompareCode([a,makeCandidate("B")],"compare"),false);
});
