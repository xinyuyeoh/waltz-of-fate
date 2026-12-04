(function(root){
  // PNG is already compressed. Store each image directly in a UTF-8 ZIP32 archive.
  const crcTable=Uint32Array.from({length:256},(_,n)=>{
    for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  function crc32(bytes){
    let crc=0xffffffff;
    for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^crcTable[(crc^bytes[i])&255];
    return (crc^0xffffffff)>>>0;
  }
  function header(length){
    const view=new DataView(new ArrayBuffer(length));
    return {
      bytes:view.buffer,
      u16:(offset,n)=>view.setUint16(offset,n,true),
      u32:(offset,n)=>view.setUint32(offset,n,true)
    };
  }
  root.WaltzRouteZip=function(files){
    const encoder=new TextEncoder(),local=[],directory=[];
    const now=new Date();
    const time=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
    const date=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
    let offset=0,size=0;
    if(files.length>=65535)throw new RangeError('图片数量超出 ZIP32 限制');
    for(const {name,data} of files){
      const path=encoder.encode(name);
      if(!path.length||path.length>65535)throw new RangeError('图片文件名长度无效');
      if(offset+data.length+path.length+30>=0xffffffff)throw new RangeError('图片包超出 ZIP32 限制');
      const file=header(30),entry=header(46);
      file.u32(0,0x04034b50);
      file.u16(4,20);
      file.u16(6,0x0800);
      file.u16(10,time);
      file.u16(12,date);
      file.u32(14,crc32(data));
      file.u32(18,data.length);
      file.u32(22,data.length);
      file.u16(26,path.length);
      entry.u32(0,0x02014b50);
      entry.u16(4,20);
      // The central entry repeats the local fields from version through extra length.
      new Uint8Array(entry.bytes,6,26).set(new Uint8Array(file.bytes,4));
      entry.u32(42,offset);
      local.push(file.bytes,path,data);
      directory.push(entry.bytes,path);
      offset+=30+path.length+data.length;
      size+=46+path.length;
    }
    if(offset+size+22>=0xffffffff)throw new RangeError('图片包超出 ZIP32 限制');
    const end=header(22);
    end.u32(0,0x06054b50);
    end.u16(8,files.length);
    end.u16(10,files.length);
    end.u32(12,size);
    end.u32(16,offset);
    return new Blob([...local,...directory,end.bytes],{type:'application/zip'});
  };
})(globalThis);
