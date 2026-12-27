import {setTimeout as wait} from "node:timers/promises"
import {pathToFileURL} from "node:url"

// MCP_RESPONDERS=1 is for a time when only one role takes requests, such as search-b back on gw-vector1.
export async function verify(commit, request = fetch, pause = wait, rounds = 120, responders = Number(process.env.MCP_RESPONDERS || 2)) {
 if(!/^[a-f0-9]{40}$/.test(commit)) throw Error("Expected a full release commit")
 const observed={page:new Set(),search:new Set()}
 for(let round=0;round<rounds;round++){
  for(const role of Object.keys(observed)){
   const search=role==="search"
   try{
    const response=await request("https://goodwatch.app/"+(search?"mcp":"health/ready"),{
     method:search?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(8000),
     headers:{"Content-Type":"application/json","Accept":"application/json, text/event-stream"},
     body:search?JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list"}):undefined
    })
    await response.body?.cancel()
    const [sha,kind,id]=(response.headers.get("x-goodwatch-release")||"").split(".")
    if(response.status!==(search?401:200)||sha!==commit||kind!==role||!id||
       (search&&!response.headers.get("www-authenticate")?.includes("oauth-protected-resource"))){
     observed[role].clear()
    }else observed[role].add(id)
   }catch{observed[role].clear()}
  }
  console.log("Matching replicas: pages %d/2, MCP %d/%d",observed.page.size,observed.search.size,responders)
  if(observed.page.size>=2 && observed.search.size>=responders)return
  if(round+1<rounds)await pause(observed.page.size>=2?6000:12000)
 }
 throw Error("Production did not serve the expected release on both pages and the MCP roles")
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await verify(process.argv[2])
