import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {attachLanServer} from '../src/lanServer.js';
import {createLanNet} from '../src/lanNet.js';

test('LAN ignores outdated host echoes, recovers from rejected joins and transfers a running room to lobby', async t => {
  if (typeof WebSocket === 'undefined') return t.skip('WebSocket client unavailable');
  const server = http.createServer();
  attachLanServer(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const previous = globalThis.location;
  globalThis.location = { protocol: 'http:', host: '127.0.0.1:' + server.address().port };
  const hostPhases = [];
  const host = createLanNet({onSession: s => hostPhases.push(s.phase)});
  let promoted = false;
  const guest = createLanNet({onHost: () => { promoted = true; }});
  async function until(condition) {
    const deadline = Date.now() + 3000;
    while (!condition()) {
      if (Date.now() > deadline) assert.fail('Timed out waiting for LAN update');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }
  try {
    assert.equal(await guest.joinRoom('TEST'), false);
    assert.equal(guest.code, '');
    assert.equal(guest.active, false);
    assert.ok(await host.rejoinRoom('TEST', true));
    assert.ok(await guest.joinRoom('TEST'));
    await host.setSession({phase:'drive', start:100});
    await host.setSession({phase:'lobby', start:0});
    await host.setSession({map:'touge'});
    await until(() => guest.session().map === 'touge');
    assert.equal(guest.session().phase, 'lobby');
    assert.ok(!hostPhases.includes('drive'), 'a delayed reply must not restart a local drive');
    await host.setSession({phase:'drive', start:200});
    await until(() => guest.session().phase === 'drive');
    await host.leave();
    await until(() => promoted && guest.roster().length === 1);
    assert.equal(guest.host, true);
    assert.equal(guest.session().phase, 'lobby');
    assert.equal(guest.session().start, 0);
    assert.equal(guest.roster()[0].slot, 0);
  } finally {
    await guest.leave();
    await host.leave();
    server.close();
    if (previous === undefined) delete globalThis.location;
    else globalThis.location = previous;
  }
});
test('LAN rejects missing room and duplicate creation; real guest gets unique slot',async t=>{
 if(typeof WebSocket==='undefined')return t.skip('WebSocket client unavailable');
 const server=http.createServer();attachLanServer(server);await new Promise(r=>server.listen(0,'127.0.0.1',r));const peers=[];
 const join=async(code,asHost)=>{
  const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/lan-ws');peers.push(ws);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
  const result=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('timeout')),2500);ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.type==='welcome'||m.type==='error'){clearTimeout(timeout);resolve(m);}});});
  ws.send(JSON.stringify({type:'join',code,asHost,profile:{car:'s15'},session:{map:'parking',mode:'once',wet:false}}));return result;
 };
 try{
  assert.equal((await join('MSSG',false)).type,'error');
  const host=await join('TEST',true);assert.equal(host.host,true);
  assert.equal((await join('TEST',true)).type,'error');
  const guest=await join('TEST',false);assert.equal(guest.host,false);assert.equal(guest.session.hostId,host.selfId);assert.deepEqual(guest.roster.map(x=>x.slot).sort(),[0,1]);
 }finally{for(const ws of peers)ws.close();server.close();}
});
