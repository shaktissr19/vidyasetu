const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateStudentPassword,hashPassword,verifyPassword } = require('../dist/utils/password');
test('student password changes require at least 15 characters and reject predictable passphrases',()=>{
  assert.ok(validateStudentPassword('Short123#'));
  assert.ok(validateStudentPassword('123456789012345'));
  assert.ok(validateStudentPassword('passwordpassword'));
  assert.equal(validateStudentPassword('three unrelated words'),null);
  assert.ok(validateStudentPassword('a'.repeat(129)));
});
test('student passphrases can use spaces and Unicode without composition requirements; legacy login remains valid',async()=>{
  const passphrase='सुरक्षित सीखने का नया सफर';
  const a=await hashPassword(passphrase,true), b=await hashPassword(passphrase,true);
  assert.notEqual(a,b);
  assert.equal(await verifyPassword(passphrase,a),true);
  assert.equal(await verifyPassword('invalid',a),false);
  const legacy=await hashPassword('Legacy123');
  assert.equal(await verifyPassword('Legacy123',legacy),true);
});
