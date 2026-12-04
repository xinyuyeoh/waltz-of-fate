// The two audition recordings use the same score clock as the dancers.
// Keep the first entrance clean, then let the final chord ring over each repeat.
(function(root){
  function prepare(context,buffer,bpm){
    const hz=buffer.sampleRate,period=Math.round(32*180/bpm*hz);
    if(buffer.length<period)throw new Error('录音长度不足 32 小节');
    const tail=Math.min(buffer.length-period,Math.round(2*hz));
    const loop=context.createBuffer(buffer.numberOfChannels,period+tail,hz);
    for(let ch=0;ch<buffer.numberOfChannels;ch++){
      const src=buffer.getChannelData(ch),dst=loop.getChannelData(ch);
      dst.set(src.subarray(0,dst.length));
      for(let i=0;i<tail;i++)dst[period+i]=src[i]+src[period+i]*Math.min(1,(tail-i)/(.08*hz));
    }
    return {loop,hz,period,tail,bpm};
  }

  // At the recorded tempo play the master directly. At other tempos overlap
  // short sections at their original pitch. Align neighbouring waveforms near
  // the absolute beat position so small adjustments cannot accumulate drift.
  function player(context,record,group,anchor,scoreBeats,bpm,stopTime){
    const {loop,hz,period,tail}=record;
    const speed=bpm/record.bpm,origin=scoreBeats*60/record.bpm*hz;
    const wrap=i=>i<loop.length?i:tail+(i-tail)%period;
    const hop=Math.round(.032*hz),radius=Math.round(.012*hz);
    // Starting a buffer source may detach its channel views. Keep a stable
    // reference signal for alignment, allocated only when stretching is used.
    const mono=speed===1?null:(record.reference??=loop.getChannelData(0).slice());
    let next=0,previous=null;
    function align(ideal){
      if(previous===null)return ideal;
      const reference=previous+hop;
      let best=ideal,high=-Infinity;
      function search(first,last,stride){
        for(let i=Math.max(0,first);i<=last;i+=stride){
          let dot=0,power=1e-9;
          for(let j=0;j<hop;j+=12){
            const a=mono[wrap(reference+j)],b=mono[wrap(i+j)];
            dot+=a*b;power+=b*b;
          }
          const score=dot/Math.sqrt(power);
          if(score>high){high=score;best=i;}
        }
      }
      search(ideal-radius,ideal+radius,6);
      search(best-5,best+5,1);
      return best;
    }
    function play(at,index,windowed){
      const source=context.createBufferSource();
      source.buffer=loop;
      source.loop=true;
      source.loopStart=tail/hz;
      source.loopEnd=loop.duration;
      if(windowed){
        const gain=context.createGain(),half=hop/hz;
        gain.gain.setValueAtTime(previous===null?1:0,at);
        gain.gain.linearRampToValueAtTime(1,at+half);
        gain.gain.linearRampToValueAtTime(0,at+2*half);
        source.connect(gain).connect(group.gain);
      }else source.connect(group.gain);
      group.voices.add(source);
      source.onended=()=>group.voices.delete(source);
      source.start(at,wrap(index)/hz);
      const end=Math.min(stopTime,windowed?at+2*hop/hz:Infinity);
      if(Number.isFinite(end))source.stop(end);
    }
    if(speed===1){
      if(stopTime>anchor)play(anchor,Math.round(origin),false);
      return ()=>{};
    }
    return now=>{
      if(anchor+next/hz<now-.01){
        next=Math.ceil((now-anchor)*hz);
        previous=null;
      }
      while(anchor+next/hz<Math.min(now+.20,stopTime)){
        const index=align(Math.round(origin+next*speed));
        play(anchor+next/hz,index,true);
        previous=index;
        next+=hop;
      }
    };
  }
  root.WaltzRecordings={prepare,player};
})(globalThis);
