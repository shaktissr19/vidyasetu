const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
// Test the compiled production helper in CI; isolate the database transport.
const dbPath = require.resolve('../dist/config/db');
let responses = [], calls = [];
require.cache[dbPath] = {id:dbPath,filename:dbPath,loaded:true,exports:{query:async(sql,params)=>{calls.push({sql,params});return {rows:responses.shift() || []};}}};
const {adminListPage,ListFilters,listInteger,listEnum,listUuid}=require('../dist/utils/adminListPage');
test('pagination validates bounds and invalid parameters',async()=>{
  for (const val of ['0','-1','101','1.5','1e2',['1','2']]) assert.throws(()=>listInteger({limit:val},'limit',25,1,100),{statusCode:400});
  assert.throws(()=>listEnum({status:'nonsense'},'status',['DRAFT']),{statusCode:400});
  assert.throws(()=>listUuid({id:'bad'},'id'),{statusCode:400});
  assert.equal(listInteger({},'limit',25,1,100),25);
});
test('search is parameterized; page has truthful total, stable order, clean rows',async()=>{
  calls=[];responses=[[{id:'a',_sort:1,_total_count:52,title:'A'}]];
  const f=new ListFilters(); const search="x%' OR 1=1 --";f.search(search,"concat_ws(' ',title)");
  const result=await adminListPage('SELECT id,title,updated_at AS _sort FROM example','_sort DESC,id ASC',f,{page:'2',limit:'25'});
  assert.deepEqual(result,{data:[{id:'a',title:'A'}],meta:{page:2,limit:25,total:52,totalPages:3,hasNext:true,hasPrev:true}});
  assert.deepEqual(calls[0].params,[search,25,25]);
  assert.ok(!calls[0].sql.includes(search));assert.match(calls[0].sql,/ORDER BY _sort DESC,id ASC LIMIT \$2 OFFSET \$3/);
});
test('out-of-range page still reports real total and empty data',async()=>{
  calls=[];responses=[[],[{total:3}]];
  const f=new ListFilters();f.add('DRAFT',p=>`status=${p}`);
  const result=await adminListPage('SELECT id,status FROM example','id',f,{page:'5',limit:'2'});
  assert.deepEqual(result,{data:[],meta:{page:5,limit:2,total:3,totalPages:2,hasNext:false,hasPrev:true}});
  assert.deepEqual(calls[1].params,['DRAFT']);
});
test('empty first page has zero total and does not query twice',async()=>{
  calls=[];responses=[[]];
  const result=await adminListPage('SELECT id FROM example','id',new ListFilters(),{});
  assert.equal(result.meta.total,0);assert.equal(result.meta.hasNext,false);assert.equal(calls.length,1);
});
