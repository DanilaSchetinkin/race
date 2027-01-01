// Fence only in the garage. Poll on later frames instead of a blocking gl.finish().
export async function waitForWarmFrame(gl,cancel,frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))){
  if(!gl?.fenceSync||gl.isContextLost())return;
  const sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!sync)return;
  try {
    gl.flush();
    const until=performance.now()+3500;
    while(performance.now()<until&&!cancel()&&!gl.isContextLost()){
      await frame();
      if(cancel()||gl.isContextLost()||gl.clientWaitSync(sync,0,0)!==gl.TIMEOUT_EXPIRED)break;
    }
  } finally { if(!gl.isContextLost())gl.deleteSync(sync); }
}
