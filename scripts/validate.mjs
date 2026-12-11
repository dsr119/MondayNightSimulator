// Static checks run in CI before publishing: every module parses, every import and
// page asset exists, the setup SQL copy matches supabase/, and no league score data is bundled.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const root=new URL('../',import.meta.url),dist=new URL('dist/',root);
const files=fs.readdirSync(dist).filter(f=>f.endsWith('.js'));
for(const file of files){
 execFileSync(process.execPath,['--check',new URL(file,dist).pathname]);
 const code=fs.readFileSync(new URL(file,dist),'utf8');
 for(const m of code.matchAll(/from ['"]\.\/([^'"]+)['"]/g))if(!fs.existsSync(new URL(m[1],dist)))throw Error(file+': missing module '+m[1]);
 for(const m of code.matchAll(/new Worker\('\.\/([^']+)'/g))if(!fs.existsSync(new URL(m[1],dist)))throw Error(file+': missing worker '+m[1]);
}
for(const page of fs.readdirSync(dist).filter(f=>f.endsWith('.html'))){
 const html=fs.readFileSync(new URL(page,dist),'utf8');
 for(const m of html.matchAll(/(?:href|src)="\.\/([^"]+)"/g))if(!fs.existsSync(new URL(m[1],dist)))throw Error(page+': missing asset '+m[1]);
}
if(fs.readFileSync(new URL('setup/001_monday_workspace.sql',dist),'utf8')!==fs.readFileSync(new URL('supabase/001_monday_workspace.sql',root),'utf8'))throw Error('dist/setup SQL is out of date with supabase/.');
// The repository is public: no backups or score files may be published.
const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(new URL(e.name+'/',d)):[new URL(e.name,d)]);
for(const f of walk(dist))if(/\.json$|backup|scores-week/i.test(f.pathname))throw Error('League data file in dist/: '+f.pathname);
const app=fs.readFileSync(new URL('app.js',dist),'utf8');
for(const view of ['standingsView','forecastView','weeklyView','statsPage','windowView','allPlayView','playersView','teamsView','scheduleView','importsView','setupView'])if(!app.includes(view))throw Error('Missing page '+view);
console.log(`Verified ${files.length} modules, page assets, setup SQL and no bundled league data.`);
