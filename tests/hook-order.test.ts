import test from "node:test";
import assert from "node:assert/strict";
import { findHookDeclarationOrderIssues } from "../src/lib/hook-order-validator";
import { validateGeneratedProject } from "../src/lib/code-validator";
const check=(body:string)=>findHookDeclarationOrderIssues(`import React,{useEffect,useCallback,useMemo,useState} from 'react'; export default function App(){${body} return <div/>;}`,"src/App.tsx");
test("effect dependency cannot read a callback declared later",()=>{
 assert.match(check('useEffect(()=>{ window.addEventListener("keydown",move); },[move]); const move=useCallback(()=>{},[]);').join(),/move.*before/);
});
test("callbacks declared before effects are accepted",()=>{
 assert.deepEqual(check('const move=useCallback(()=>{},[]);useEffect(()=>{window.addEventListener("keydown",move);},[move]);'),[]);
});
test("hoisted function declarations may be referenced by earlier effects",()=>{
 assert.deepEqual(check('useEffect(()=>{},[move]);function move(){}'),[]);
});
test("references inside deferred effect bodies are not mistaken for eagerly evaluated dependencies",()=>{
 assert.deepEqual(check('useEffect(()=>move(),[]);const move=()=>{};'),[]);
});
test("destructured state members declared after a dependency are rejected",()=>{
 assert.match(check('useEffect(()=>{},[state.board]);const [state,setState]=useState({board:[]});').join(),/state.*before/);
});
test("earlier declarations in the same statement are not false positives",()=>{
 assert.deepEqual(check('const first=1,memo=useMemo(()=>first,[first]);'),[]);
});
test("declaration checks are integrated into generated-project preflight",()=>{
 const code='import React,{useEffect,useCallback} from "react"; export default function App(){useEffect(()=>{},[move]);const move=useCallback(()=>{},[]);return <div/>;}';
 assert.match(validateGeneratedProject({'src/App.tsx':code}).join(),/dependency "move"/);
});
