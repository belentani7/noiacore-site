import { cp, mkdir, rm, stat, readdir } from 'node:fs/promises';
const files = ['index.html','404.html','about.html','engineering.html','lab.html','legal.html','privacy.html','research.html','favicon.svg','robots.txt','sitemap.xml','css','js','i18n','music','api'];
await rm('dist',{recursive:true,force:true});
await mkdir('dist');
for(const name of files){await stat(name);await cp(name,`dist/${name}`,{recursive:true});}
const api = await readdir('dist/api');
for(const name of ['archive','divisions','health','manifest','modules','research']) if(!api.includes(name)) throw new Error(`Missing API ${name}`);
console.log('Public output: '+files.length+' approved entries; 6 API resources.');
