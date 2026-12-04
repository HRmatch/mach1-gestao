import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSync,emptyState,canonical,snapshot} from '../src/sync.js';
const tick = () => new Promise(r=>setImmediate(r));
const initial = () => ({revision:'0',data:emptyState()});
const row = n => ({...emptyState(),produtos:[{id:'p1',nome:'Produto teste',qtd:n,custo:10}]});
test('JSONB com ordem diferente de chaves não dispara salvamento',async()=>{
  let calls=0;const s=makeSync({save:async()=>{calls++;return{revision:'1'};}});s.initialize({revision:'0',data:row(1)});s.enqueue({...row(1),produtos:[{qtd:1,custo:10,nome:'Produto teste',id:'p1'}]});await tick();assert.equal(calls,0);assert.equal(s.dirty(),false);
});
test('fila serializa duas edições e usa a revisão retornada',async()=>{
  let resolve;const calls=[];const s=makeSync({save:(rev,data,id)=>{calls.push({rev,data,id});return calls.length===1?new Promise(r=>resolve=r):Promise.resolve({revision:'2'});}});s.initialize(initial());s.enqueue(row(1));s.enqueue(row(2));assert.equal(calls.length,1);resolve({revision:'1'});await tick();assert.equal(calls.length,2);assert.equal(calls[1].rev,'1');assert.equal(calls[1].data.produtos[0].qtd,2);assert.equal(s.dirty(),false);
});
test('falha de rede repete exatamente a mesma requisição, depois a edição mais recente',async()=>{
  let calls=[];const s=makeSync({save:async(rev,data,id)=>{calls.push({rev,data,id});if(calls.length===1)throw Error('network');return {revision:String(calls.length-1)};}});s.initialize(initial());s.enqueue(row(1));await tick();s.enqueue(row(2));assert.equal(calls.length,1);assert.equal(s.dirty(),true);s.retry();await tick();assert.equal(calls.length,3);assert.deepEqual(calls[0],calls[1]);assert.equal(calls[2].data.produtos[0].qtd,2);assert.equal(s.dirty(),false);
});
test('conflito não sobrescreve o banco nem perde a cópia pendente',async()=>{
 let calls=0;const s=makeSync({save:async()=>{calls++;return {conflict:true,revision:'2'};}});s.initialize(initial());s.enqueue(row(1));await tick();s.enqueue(row(3));s.retry();await tick();assert.equal(calls,1);assert.equal(s.getData().produtos[0].qtd,3);assert.equal(s.dirty(),true);
});
test('alterações interrompidas não voltam a gravar após parar',async()=>{
 let calls=0,resolve;const s=makeSync({save:()=>{calls++;return new Promise(r=>resolve=r);}});s.initialize(initial());s.enqueue(row(1));s.enqueue(row(2));s.stop();resolve({revision:'1'});await tick();assert.equal(calls,1);
});
test('snapshot recusa coleções ausentes e não compartilha referências',()=>{assert.throws(()=>snapshot({produtos:[]}));let x=row(1);let y=snapshot(x);x.produtos[0].qtd=9;assert.equal(y.produtos[0].qtd,1);assert.equal(canonical({b:1,a:2}),canonical({a:2,b:1}));});
