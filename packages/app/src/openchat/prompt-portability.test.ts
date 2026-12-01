import {expect,test} from "bun:test"
import {expandPrompt, promptVariables, exportTemplates, importTemplates} from "./prompt-library-data"
test("variables are literal and required",()=>{
  expect(promptVariables("{{topic}} {{topic}} {{lang}}")).toEqual(["topic","lang"])
  expect(expandPrompt("{{topic}}",{})).toBeUndefined()
  expect(expandPrompt("{{topic}}",{topic:"$& {{other}}"})).toBe("$& {{other}}")
})
test("backup imports without overwriting or preserving identities",()=>{
  const saved=[{id:"original",title:"Title",text:"Content"}]
  const raw=exportTemplates(saved)
  expect(importTemplates(raw,[],()=>"new")).toEqual([{id:"new",title:"Title",text:"Content"}])
  expect(importTemplates(raw,saved,()=>"new")).toBeUndefined()
  expect(importTemplates('{"format":"openchat-prompts-v1","prompts":[null]}',[],()=>"x")).toBeUndefined()
})
