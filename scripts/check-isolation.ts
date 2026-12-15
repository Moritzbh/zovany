import assert from "node:assert/strict";
import {getApiKey} from "../src/lib/ai-credentials";
import {getGeminiClient, getGeminiClientForAgency} from "../src/lib/gemini";
async function check(){
  process.env.ZOVANY_LOCAL_DB="1";
  process.env.ZOVANY_ALLOW_SERVER_AI="1";
  process.env.GOOGLE_CLOUD_PROJECT="fixture";
  process.env.GOOGLE_SERVICE_ACCOUNT_KEY="{}";
  process.env.GEMINI_API_KEY="fixture";
  assert.throws(()=>getGeminiClient(),/disabled in local mode/);
  await assert.rejects(getGeminiClientForAgency("fixture"),/disabled in local mode/);
  for(const provider of ["GEMINI_API","VERTEX_AI","ANTHROPIC","OPENAI","NANOBANANA","KNIGHTVISION"] as const){
    await assert.rejects(getApiKey("fixture",provider),/No credential/);
  }
  console.log("Local credential isolation passed");
}
check().catch(()=>{console.error("Local credential isolation failed");process.exitCode=1});
