import type { CharacterDirection } from '../characters/CharacterTypes';
import type { OfficeGridPoint } from './OfficeTypes';

export function conversationCandidates(target:OfficeGridPoint,start:OfficeGridPoint):OfficeGridPoint[]{
  return [
    {x:target.x+1,y:target.y+1},
    {x:target.x-1,y:target.y+1},
    {x:target.x+1,y:target.y-1},
    {x:target.x-1,y:target.y-1}
  ].sort((a,b)=>gridDistance(a,start)-gridDistance(b,start));
}

export function conversationDirection(from:OfficeGridPoint,to:OfficeGridPoint):CharacterDirection{
  const dx=to.x-from.x,dy=to.y-from.y;
  if(dy<0)return dx>=0?'ne':'nw';
  return dx>=0?'se':'sw';
}

export function gridDistance(a:OfficeGridPoint,b:OfficeGridPoint):number{
  return Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
}
