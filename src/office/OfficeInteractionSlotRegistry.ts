export class OfficeInteractionSlotRegistry<TOccupant extends object>{
  private readonly occupants=new Map<string,TOccupant>();
  private readonly slotsByOccupant=new Map<TOccupant,Set<string>>();

  claim(slotId:string,occupant:TOccupant):boolean{
    const existing=this.occupants.get(slotId);
    if(existing&&existing!==occupant)return false;
    this.occupants.set(slotId,occupant);
    const slots=this.slotsByOccupant.get(occupant)??new Set<string>();
    slots.add(slotId);
    this.slotsByOccupant.set(occupant,slots);
    return true;
  }

  release(occupant:TOccupant):void{
    for(const slotId of this.slotsByOccupant.get(occupant)??[]){
      if(this.occupants.get(slotId)===occupant)this.occupants.delete(slotId);
    }
    this.slotsByOccupant.delete(occupant);
  }

  releaseSlot(slotId:string,occupant:TOccupant):void{
    if(this.occupants.get(slotId)===occupant)this.occupants.delete(slotId);
    const slots=this.slotsByOccupant.get(occupant);
    slots?.delete(slotId);
    if(slots?.size===0)this.slotsByOccupant.delete(occupant);
  }

  occupant(slotId:string):TOccupant|undefined{return this.occupants.get(slotId);}
  occupied(slotId:string):boolean{return this.occupants.has(slotId);}
  activeSlots():string[]{return [...this.occupants.keys()];}
}
