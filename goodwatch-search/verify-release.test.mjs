import test from "node:test"
import assert from "node:assert/strict"
import {verify} from "./verify-release.mjs"
const commit="a".repeat(40)
function pair(sequence){
 let step=0
 return async url=>{
 const search=url.endsWith("mcp")
 const id=sequence[step++]
 return new Response(null,{status:search?401:200,headers:{"x-goodwatch-release":commit+"."+(search?"search":"page")+"."+id,"www-authenticate":"Bearer oauth-protected-resource"}})
 }
}
test("both replicas of both routes must answer",async()=>{
 await verify(commit,pair("ababcd"),()=>{},3)
 await assert.rejects(verify(commit,pair("abcb"),()=>{},2),/Production/)
 await assert.rejects(verify("b".repeat(40),pair("abcd"),()=>{},2),/Production/)
})
