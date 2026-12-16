/**
 * Prüft Vollständigkeit und Platzhalter der Renderer-Übersetzungen.
 * Kurztexte: alle Keys außer docs.* müssen in jeder Sprache vorhanden sein.
 * Dokumentation: docs.* ist nur in de/en Pflicht, andere Sprachen fallen auf en zurück.
 */
const fs=require('fs'),path=require('path'),vm=require('vm'),ts=require('typescript');
const langDir=path.join(__dirname,'..','src','renderer','src','i18n','lang');
const languages=['de','en','es','fr','it','pt','nl','pl','cs','sk','tr','ru','uk','zh-CN','ja','ko','sv','da','fi','el'];
function loadLang(code){
 const file=path.join(langDir,code+'.ts');
 const src=fs.readFileSync(file,'utf8');
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 const sandbox={exports:{},module:{exports:{}},console,require:(id)=>require(path.resolve(langDir,id))};sandbox.exports=sandbox.module.exports;
 vm.runInNewContext(js,sandbox);
 return sandbox.module.exports.default;
}
function placeholders(s){return [...s.matchAll(/\{[A-Za-z][A-Za-z0-9]*\}/g)].map(m=>m[0]).sort()}
const dicts=Object.fromEntries(languages.map(l=>[l,loadLang(l)]));
const deKeys=Object.keys(dicts.de);
const shortKeys=deKeys.filter(k=>!k.startsWith('docs.'));
const docKeys=deKeys.filter(k=>k.startsWith('docs.'));
let failures=0;
const missing={};
for(const lang of languages){
 const required=lang==='en'?deKeys:shortKeys;
 const absent=required.filter(k=>!(k in dicts[lang]));
 if(absent.length){missing[lang]=absent;failures+=absent.length}
}
const placeholderErrors=[];
for(const lang of languages){
 for(const key of Object.keys(dicts[lang])){
  if(!(key in dicts.de))continue;
  const a=placeholders(dicts.de[key]).join('|');
  const b=placeholders(dicts[lang][key]).join('|');
  if(a!==b)placeholderErrors.push(`${lang}:${key} erwartet ${a||'-'}, gefunden ${b||'-'}`);
 }
}
const selfKeys=[];
for(const lang of languages){
 for(const [key,value] of Object.entries(dicts[lang])) if(value===key)selfKeys.push(`${lang}:${key}`);
}
console.log(`Sprachen: ${languages.length}`);
console.log(`Keys in de: ${deKeys.length} (davon Kurztexte: ${shortKeys.length}, Doku: ${docKeys.length})`);
for(const lang of languages)console.log(`${lang}: ${Object.keys(dicts[lang]).length} Keys`);
if(Object.keys(missing).length){
 console.error('\nFehlende Keys:');
 for(const [lang,keys] of Object.entries(missing))console.error(`${lang}: ${keys.length} fehlt, z. B. ${keys.slice(0,8).join(', ')}`);
}
if(placeholderErrors.length){
 console.error('\nPlatzhalter-Fehler:');
 for(const e of placeholderErrors.slice(0,50))console.error(e);
 if(placeholderErrors.length>50)console.error(`… und ${placeholderErrors.length-50} weitere`);
}
if(selfKeys.length){
 console.error('\nKeys als sichtbarer Text:');
 for(const e of selfKeys)console.error(e);
}
if(failures||placeholderErrors.length||selfKeys.length){
 console.error(`\nNICHT BESTANDEN: ${failures} fehlende Keys, ${placeholderErrors.length} Platzhalter-Fehler, ${selfKeys.length} Key-Anzeigen`);
 process.exit(1);
}
console.log('\nOK: 0 fehlende Keys, 0 Platzhalter-Fehler, 0 Key-Anzeigen');
