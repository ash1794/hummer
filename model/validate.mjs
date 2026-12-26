import fs from 'node:fs'
import validator from 'gltf-validator'
for(const file of ['model/hummer-coat.glb','model/build/Hummer.glb']){
 if(file.includes('/build/')&&!fs.existsSync(file)) continue
 const report=await validator.validateBytes(new Uint8Array(fs.readFileSync(file)),{uri:file,maxIssues:40})
 const {numErrors,numWarnings,messages}=report.issues
 console.log(file,{numErrors,numWarnings},messages.slice(0,3))
 if(numErrors||numWarnings)process.exitCode=1
}
