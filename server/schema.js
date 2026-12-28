const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'modules','Schema.js'),'utf8'),context);
module.exports=JSON.parse(JSON.stringify(context.GMS));
