import type { OfficeGridPoint } from './OfficeTypes';
import { OfficeCollisionManager } from './OfficeCollisionManager';

export class OfficePathfinder {
  constructor(private readonly collisions: OfficeCollisionManager) {}
  findPath(start:OfficeGridPoint,goal:OfficeGridPoint,agentId?:string):OfficeGridPoint[] {
    const key=(p:OfficeGridPoint)=>`${p.x},${p.y}`;
    const open=[start], came=new Map<string,OfficeGridPoint>(), g=new Map([[key(start),0]]), f=new Map([[key(start),this.h(start,goal)]]);
    const closed=new Set<string>();
    while(open.length){
      open.sort((a,b)=>(f.get(key(a))??Infinity)-(f.get(key(b))??Infinity));
      const current=open.shift()!; const ck=key(current);
      if(current.x===goal.x&&current.y===goal.y){const path=[current];let cursor=ck;while(came.has(cursor)){const p=came.get(cursor)!;path.push(p);cursor=key(p);}return path.reverse();}
      closed.add(ck);
      for(const next of [{x:current.x+1,y:current.y},{x:current.x-1,y:current.y},{x:current.x,y:current.y+1},{x:current.x,y:current.y-1}]){
        const nk=key(next); if(closed.has(nk)||this.collisions.isBlocked(next.x,next.y,agentId)) continue;
        const tentative=(g.get(ck)??Infinity)+1;
        if(tentative<(g.get(nk)??Infinity)){came.set(nk,current);g.set(nk,tentative);f.set(nk,tentative+this.h(next,goal));if(!open.some(p=>key(p)===nk))open.push(next);}
      }
    }
    return [];
  }
  private h(a:OfficeGridPoint,b:OfficeGridPoint):number{return Math.abs(a.x-b.x)+Math.abs(a.y-b.y);}
}

