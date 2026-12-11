import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const directory = fileURLToPath(new URL('./live-desk/', import.meta.url));

export function deskPath(project, ordinal, name) {
  assert(['levin','mirror'].includes(project));
  assert(Number.isInteger(ordinal) && ordinal>=1 && ordinal<=1100);
  return join(directory,project,'g'+String(ordinal).padStart(4,'0'),name+'.json');
}

export function readDesk(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file,'utf8')) : null;
}

export function writeDesk(path,value) {
  mkdirSync(dirname(path),{recursive:true});
  const temporary=path+'.'+process.pid+'.tmp';
  writeFileSync(temporary,JSON.stringify(value)+'\n');
  renameSync(temporary,path);
}

function cardInfo(card) {
  if (card.hidden) return card.known ? {known:card.known.def} : null;
  const {id,def,name,cost,attack,defense,engaged,keywords,counters,evolvedWith,abilitiesLost}=card;
  return {id,def,name,cost,attack,defense,engaged,
    ...(keywords?.length ? {keywords} : {}),
    ...(counters && Object.keys(counters).length ? {counters} : {}),
    ...(evolvedWith ? {evolvedWith} : {}), ...(abilitiesLost ? {abilitiesLost} : {})};
}

function visibleSide(side,own) {
  const cards=zone=>(side[zone]??[]).map(cardInfo).filter(Boolean);
  return {
    hp:side.leaderDefense,pp:side.playPoints,maxPP:side.maxPlayPoints,
    ep:side.evolutionPoints,sep:side.superEvolutionPoints,
    leader:side.leader?cardInfo(side.leader):null,
    handCount:side.hand.length, deckCount:side.deckCount,
    field:cards('field'),ex:cards('ex'),cemetery:cards('cemetery').map(card=>card.def ?? card.known),
    ...(own ? {hand:cards('hand'),evolveDeck:cards('evolveDeck')} : {knownHand:cards('hand').filter(card=>card.known)}),
  };
}

export async function requestSeatChoice({project,ordinal,ticket,view,choices,recent,validate}) {
  assert.equal(view.decision.player,1);
  const position=deskPath(project,ordinal,'position');
  const response=deskPath(project,ordinal,'answer-'+ticket);
  const {actions,...decision}=view.decision;
  const board={
    status:'waiting',project,game:ordinal,ticket,turn:view.turn,active:view.activePlayer===1?'B':'A',
    you:visibleSide(view.players[1],true),opponent:visibleSide(view.players[0],false),decision,
    choices:choices.slice(0,decision.type==='mainPhase'||decision.type==='quick'?150:36),recent,
  };
  writeDesk(position,board);
  let rejected;
  for (;;) {
    const reply=readDesk(response);
    if (reply && JSON.stringify(reply)!==rejected) {
      const answer=reply.answer ?? board.choices[reply.choice];
      let error;
      if (reply.ticket!==ticket || typeof reply.reason!=='string' || !reply.reason.trim() || !answer) {
        error='Invalid ticket, action or missing reason';
      } else {
        try { error=validate(answer); }
        catch { error='Invalid action structure'; }
      }
      if (!error) {
        writeDesk(position,{status:'computing',project,game:ordinal,ticket});
        return {answer,reason:reply.reason.trim().slice(0,500)};
      }
      rejected=JSON.stringify(reply);
      writeDesk(position,{...board,error});
    }
    await sleep(120);
  }
}

export function publishSeatResult(project,ordinal,winner,turn) {
  writeDesk(deskPath(project,ordinal,'position'),{
    status:'complete',project,game:ordinal,winner:winner===null?'draw':winner===1?'B':'A',turn,
  });
}
