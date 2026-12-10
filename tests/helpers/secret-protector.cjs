'use strict';
const assert=require('node:assert/strict'),{randomBytes}=require('node:crypto');
const {createSecretProtector}=require('../../app/secure-storage');

// Exercise production authenticated encryption while replacing only the OS
// Keychain command boundary. No test keys are written to the user's keychain.
function testSecretProtector(){
 const master=randomBytes(32).toString('hex');
 return createSecretProtector({platform:'darwin',run(command,args){
  assert.equal(command,'/usr/bin/security');
  assert.deepEqual(args,['find-generic-password','-s','com.inspekhome.HomeKanban.local-secrets','-a','encryption-key-v1','-w']);
  return {status:0,stdout:master+'\n'};
 }});
}
module.exports={testSecretProtector};
