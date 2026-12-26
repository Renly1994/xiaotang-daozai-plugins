#!/usr/bin/env node
// Node-only adapter for exercising the plugin's real refresh entry point.
// Does not emulate or attest Daozai's native renderer or installation.
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const [flag,manifest,inputFlag,file]=process.argv.slice(2);
if(flag!=="--plugin-test"||inputFlag!=="--input") throw Error("bad fixture arguments");
const meta=JSON.parse(fs.readFileSync(manifest,"utf8"));
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(path.dirname(manifest),meta.entry),"utf8"),context);
const mock=JSON.parse(fs.readFileSync(file,"utf8"));
const input={...mock,source:mock.sources.default};
process.stdout.write(JSON.stringify(context.refresh(input))+"\n");
