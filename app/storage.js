'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {DatabaseSync}=require('node:sqlite');
const DATABASE_NAME='ai-anode.sqlite';
const PIN_NAME='.ai-anode-workspace.json';
const PIN_FORMAT='ai-anode-workspace-location';
function assertUnlinkedDatabase(file,entry=fs.lstatSync(file)){
 if(entry.isSymbolicLink()||entry.nlink>1)throw new Error('AI Anode cannot open a linked database file. Choose a separate workspace and restore a backup explicitly.');
}
function assertReadableDatabase(file){
 assertUnlinkedDatabase(file);
 let db;
 try{
  if(!fs.statSync(file).isFile()||fs.statSync(file).size===0)throw Error('Empty database');
  db=new DatabaseSync(file,{readOnly:true});
  const row=db.prepare('SELECT revision,json FROM documents WHERE id=1').get(),state=row&&JSON.parse(row.json);
  if(!row||!Number.isSafeInteger(row.revision)||row.revision<0||![1,2].includes(state?.schema)||!state.profile||!Array.isArray(state.templates)||!state.templates.length||!Array.isArray(state.reports))throw Error('Invalid workspace');
 }catch{throw new Error('Your saved AI anode workspace could not be read: '+file+'. No empty workspace was created. Keep this folder and its backups for recovery.');}
 finally{db?.close();}
}
// Resolve existing junctions/symlinks before comparing protected directories.
function canonicalDirectory(directory){
 let current=path.resolve(directory),suffix=[];
 while(!fs.existsSync(current)){const parent=path.dirname(current);if(parent===current)break;suffix.unshift(path.basename(current));current=parent;}
 const resolved=fs.existsSync(current)?fs.realpathSync.native(current):current;
 const canonical=path.join(resolved,...suffix);
 // macOS can have a case-sensitive filesystem. Existing aliases are resolved
 // by realpath above; only Windows comparisons unconditionally fold case.
 return process.platform==='win32'?canonical.toLowerCase():canonical;
}
function within(candidate,parent){return candidate===parent||candidate.startsWith(parent+path.sep);}
function assertAIAnodeDataDirectory(dataDir,env=process.env){
 if(typeof dataDir!=='string'||!dataDir.trim())throw new Error('Choose a data directory for AI anode.');
 const directory=path.resolve(dataDir),canonical=canonicalDirectory(directory),base=path.resolve(env.LOCALAPPDATA||os.homedir());
 const protectedDirectories=[path.join(base,'HomeKanban'),path.join(base,'SoloInspect'),env.HOMEKANBAN_DATA,env.SOLOINSPECT_DATA];
 // Read the old pin solely to protect its target; never open or migrate its database.
 const stablePin=path.join(env.USERPROFILE||os.homedir(),'.homekanban-workspace.json');
 try{const old=JSON.parse(fs.readFileSync(stablePin,'utf8'));if(typeof old.dataDirectory==='string'&&path.isAbsolute(old.dataDirectory))protectedDirectories.push(old.dataDirectory);}catch{}
 if(protectedDirectories.filter(v=>typeof v==='string'&&v.trim()).some(v=>within(canonical,canonicalDirectory(v))))throw new Error('AI anode cannot use the original HomeKanban workspace. Choose a separate data directory.');
 if(['homekanban.sqlite','soloinspect.sqlite'].some(name=>fs.existsSync(path.join(directory,name))))throw new Error('This folder contains an original HomeKanban database. Choose a separate AI anode data directory.');
 return directory;
}
function defaultDataDirectory(env=process.env){
 const configured=env.AI_ANODE_DATA;
 if(configured)return assertAIAnodeDataDirectory(configured,env);
 const locationFile=path.join(env.USERPROFILE||os.homedir(),PIN_NAME);
 if(fs.existsSync(locationFile)){
  let location;
  try{location=JSON.parse(fs.readFileSync(locationFile,'utf8'));}catch{throw new Error('The saved AI anode workspace location is invalid. Repair '+locationFile);}
  if(location?.format!==PIN_FORMAT||typeof location.dataDirectory!=='string'||!path.isAbsolute(location.dataDirectory))throw new Error('The saved AI anode workspace location must contain an absolute data directory: '+locationFile);
  const directory=assertAIAnodeDataDirectory(location.dataDirectory,env),file=path.join(directory,DATABASE_NAME);
  if(!fs.existsSync(file))throw new Error('Your saved AI anode workspace is missing: '+file+'. No empty workspace was created.');
  assertReadableDatabase(file);
  return directory;
 }
 return assertAIAnodeDataDirectory(path.join(path.resolve(env.LOCALAPPDATA||os.homedir()),'AIanode'),env);
}
function databasePath(dataDir){
 const directory=assertAIAnodeDataDirectory(dataDir);
 const file=path.join(directory,DATABASE_NAME);
 let entry;
 try{entry=fs.lstatSync(file);}catch(error){if(error.code!=='ENOENT')throw error;}
 if(entry){
  // A differently named link must never turn this app into a writer for the
  // original HomeKanban database or another application's live workspace.
  assertUnlinkedDatabase(file,entry);
  assertReadableDatabase(file);
 }
 else{
  const backups=path.join(directory,'backups');
  if(fs.existsSync(file+'-wal')||fs.existsSync(file+'-journal')||(fs.existsSync(backups)&&fs.statSync(backups).isDirectory()&&fs.readdirSync(backups).some(name=>/^backup-.*\.json$/.test(name))))throw new Error('Your saved AI anode workspace is missing: '+file+'. No empty workspace was created. Keep this folder and its backups for recovery.');
 }
 fs.mkdirSync(directory,{recursive:true});
 return file;
}
module.exports={defaultDataDirectory,databasePath,assertAIAnodeDataDirectory,DATABASE_NAME,PIN_NAME,PIN_FORMAT};
