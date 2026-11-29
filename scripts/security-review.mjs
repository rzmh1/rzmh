import { execFileSync } from 'node:child_process';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
const root=resolve(import.meta.dirname,'..');
const git=(args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:40*1024*1024});
const patterns=[['private-key',/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],['openai-key',/\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{35,}\b/],['aws-key',/\bAKIA[A-Z0-9]{16}\b/],['github-token',/\bgh[pousr]_[A-Za-z0-9]{30,}\b/],['stripe-key',/\bsk_live_[A-Za-z0-9]{20,}\b/]];
const files=git(['ls-files']).trim().split('\n'),findings=[];
for(const file of files){
 if(/(?:^|\/)\.env(?:$|\.)/.test(file)&&!file.endsWith('.example'))findings.push({file,type:'tracked-environment-file'});
 try {const data=readFileSync(resolve(root,file),'utf8');for(const [type,regex]of patterns)if(regex.test(data))findings.push({file,type});}catch{}
}
const patch=git(['log','--all','-p','--format=commit %h','--','.',':!package-lock.json']);
const historyFindings=patterns.filter(([,regex])=>regex.test(patch)).map(([type])=>({type}));
const report={date:new Date().toISOString(),scope:'Tracked files plus all available local Git ref patches; heuristic scan, not a proof that all credentials are absent',files:files.length,findings,historyFindings};
mkdirSync(resolve(root,'docs/verification'),{recursive:true});writeFileSync(resolve(root,'docs/verification/secret-scan.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));if(findings.length||historyFindings.length)process.exitCode=1;
