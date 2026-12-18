import test from "node:test";
import assert from "node:assert/strict";
import { streamChat, resolveRaceContenders } from "../src/lib/llm";
import { generateRaceCandidate } from "../src/lib/race-generation";

const config = { apiKey: "test", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "configured-model", source: "custom" as const };
const valid = '<file path="src/App.tsx">import React from "react"; export default function App() { return <button>点击</button>; }</file>';
const response = (text: string, suffix = "\n\n") => new Response('data: '+JSON.stringify({ choices: [{ delta: { content: text } }] })+suffix);
const originalFetch = globalThis.fetch;
test.afterEach(() => { globalThis.fetch = originalFetch; });

test("respects configured primary model", () => {
  assert.equal(resolveRaceContenders(config)[0].model, "configured-model");
  assert.notEqual(resolveRaceContenders(config)[1].model, "glm-4-flashx");
});
test("handles fragmented UTF-8 and final SSE line without newline", async () => {
  const bytes = new TextEncoder().encode('data: '+JSON.stringify({choices:[{delta:{content:"中文"}}]}));
  globalThis.fetch = async () => new Response(new ReadableStream({start(controller) {
    for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  }}));
  assert.equal(await streamChat([], config, () => {}), "中文");
});
test("provider error events do not silently become successful empty output", async () => {
  globalThis.fetch = async () => new Response('data: {"error":{"message":"quota exhausted"}}\n\n');
  await assert.rejects(streamChat([], config, () => {}), /quota exhausted/);
});
test("truncation is reported rather than treating partial code as ready", async () => {
  globalThis.fetch = async () => new Response('data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n');
  await assert.rejects(streamChat([], config, () => {}), /长度上限/);
});
test("fallback records actual model identity", async () => {
  const models: string[] = [];
  globalThis.fetch = async (_url, init) => {
    models.push(JSON.parse(String(init?.body)).model);
    return models.length === 1 ? new Response("unavailable", {status:404}) : response(valid);
  };
  let actual = "";
  await streamChat([], config, () => {}, {onModelResolved: model => {actual = model;}});
  assert.deepEqual(models, ["configured-model", "glm-4-flash-250414"]);
  assert.equal(actual, "glm-4-flash-250414");
});
test("401 does not retry another model", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response("unauthorized", {status:401}); };
  await assert.rejects(streamChat([], config, () => {}), /401/);
  assert.equal(calls, 1);
});
test("invalid TSX triggers bounded repair and yields validated build", async () => {
  let calls = 0;
  globalThis.fetch = async () => response(++calls === 1 ? '<file path="src/App.tsx">export default function App(){ return <div>;</file>' : valid);
  const result = await generateRaceCandidate([], config, {signal: AbortSignal.timeout(10000), temperature:0.3, onProgress:()=>{}});
  assert.equal(calls, 2);
  assert.match(result.files["src/App.tsx"], /点击/);
});
test("missing imports stay failed after at most two generation attempts", async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return response('<file path="src/App.tsx">import Missing from "./missing"; export default function App(){return <Missing/>;}</file>'); };
  await assert.rejects(generateRaceCandidate([], config, {signal:AbortSignal.timeout(10000),temperature:0.3,onProgress:()=>{}}), /does not exist/);
  assert.equal(calls, 2);
});
test("lane deadline cancels stalled fetch and does not start a retry", async () => {
  let calls = 0;
  globalThis.fetch = async (_url, init) => new Promise((_resolve,reject) => {
    calls++;
    init?.signal?.addEventListener("abort",()=>reject(init.signal?.reason),{once:true});
    // Keep test alive until AbortSignal.timeout fires.
    const timer = setTimeout(()=>{},100);
    init?.signal?.addEventListener("abort",()=>clearTimeout(timer),{once:true});
  });
  await assert.rejects(generateRaceCandidate([],config,{signal:AbortSignal.timeout(25),temperature:0.3,onProgress:()=>{}}), /timeout/i);
  assert.equal(calls,1);
});
test("failure in one parallel lane leaves the successful lane usable", async () => {
  globalThis.fetch = async (_url,init) => JSON.parse(String(init?.body)).model === "broken" ? response("no code") : response(valid);
  const options = {signal:AbortSignal.timeout(10000),temperature:0.3,onProgress:()=>{}};
  const results = await Promise.allSettled([
    generateRaceCandidate([],{...config,model:"broken"},options),
    generateRaceCandidate([],{...config,model:"working"},options),
  ]);
  assert.equal(results[0].status,"rejected");
  assert.equal(results[1].status,"fulfilled");
});

import { recoverPendingRace } from "../src/lib/race-recovery";
import type { ChatMessage } from "../src/lib/types";
const historyRace: ChatMessage = {id:"race-message", projectId:"test-project", role:"agent", content:"race", createdAt:"2026-12-18T00:00:00Z", artifact:{type:"race_result",prompt:"2048",candidates:[{laneId:"A",model:"test",modelLabel:"test",styleLabelZh:"测试",styleLabelEn:"Test",status:"ready",files:{"src/App.tsx":"valid"}}]}};
test("reload restores unadopted race results instead of empty first-version preview", () => {
  const recovered = recoverPendingRace([historyRace]);
  assert.equal(recovered?.messageId,"race-message");
  assert.equal(recovered?.candidates[0].status,"ready");
});
test("adopted race does not take over current-version preview", () => {
  const adopted = {...historyRace,artifact:{...historyRace.artifact,selectedLaneId:"A"}} as ChatMessage;
  assert.equal(recoverPendingRace([adopted]),null);
});
test("later generated version supersedes old pending race", () => {
  assert.equal(recoverPendingRace([historyRace,{...historyRace,id:"new-build",versionId:"version-2",artifact:undefined}]),null);
});

import { attachSandboxErrorReporting } from "../src/lib/sandbox-errors";
import { buildRaceRetryRequest } from "../src/lib/race-retry";
test("event-handler and async runtime errors are reported and listeners are cleaned up", () => {
  const target = new EventTarget();
  const reported: string[] = [];
  const detach = attachSandboxErrorReporting(target as unknown as Window, message => reported.push(message));
  const error = Object.assign(new Event("error"), {message:"Maximum call stack size exceeded",error:new Error("recursive move")});
  target.dispatchEvent(error);
  target.dispatchEvent(Object.assign(new Event("unhandledrejection"), {reason:new Error("async failed")}));
  assert.deepEqual(reported,["Maximum call stack size exceeded","async failed"]);
  detach();
  target.dispatchEvent(error);
  assert.equal(reported.length,2);
});
test("retry carries the original requirement, failed code and runtime diagnostic", () => {
  if(historyRace.artifact?.type !== "race_result") throw new Error("bad fixture");
  const prompt=buildRaceRetryRequest("2048",historyRace.artifact.candidates[0],"Maximum call stack size exceeded","race-message");
  assert.match(prompt.prompt,/2048/);
  assert.match(prompt.repairContext.errorMessage,/Maximum call stack/);
  assert.match(prompt.repairContext.source,/valid/);
  assert.equal(prompt.repairContext.failedLaneId,"A");
  assert.equal(prompt.repairContext.sourceMessageId,"race-message");
  assert.doesNotMatch(prompt.prompt,/valid|Maximum call stack/);
});
