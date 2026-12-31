export function createPreviewTransaction(present){
  let generation=0, installed=null;
  return Object.freeze({
    invalidate(){generation++;},
    async prepare(stage){
      const id=++generation, current=()=>id===generation;
      let next=null;
      try{
        next=await stage(current);
        if(!next||!current())return false;
        // present is an atomic detached-node replacement, after the complete drawing.
        present(next);const old=installed;installed=next;next=null;old?.dispose();
        return true;
      }finally{next?.dispose();}
    },
    dispose(){generation++;const old=installed;installed=null;old?.dispose();},
  });
}
