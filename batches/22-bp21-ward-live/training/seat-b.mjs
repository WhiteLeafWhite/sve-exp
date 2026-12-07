import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { deskPath, readDesk, writeDesk } from './live-seat.mjs';

const [command,project,gameText,...args]=process.argv.slice(2);
const game=Number(gameText);
const position=deskPath(project,game,'position');

async function waitForPosition(seconds,previous=null) {
  const deadline=Date.now()+seconds*1000;
  let current;
  do {
    current=readDesk(position);
    if (current?.status==='complete' ||
        current?.status==='waiting' && (current.ticket!==previous || current.error)) break;
    if (Date.now()<deadline) await sleep(160);
  } while (Date.now()<deadline);
  return current?.status==='complete' ||
    current?.status==='waiting' && (current.ticket!==previous || current.error) ?
    current : {status:'computing',project,game};
}

if (command==='view') {
  const seconds=Number(args[0]??0);
  assert(Number.isFinite(seconds) && seconds>=0 && seconds<=25);
  console.log(JSON.stringify(await waitForPosition(seconds)));
} else if (command==='act' || command==='raw') {
  const [ticketText,input,...reasonWords]=args;
  const ticket=Number(ticketText),reason=reasonWords.join(' ').trim();
  const current=readDesk(position);
  assert(current?.status==='waiting' && current.ticket===ticket,'Fetch the current B decision first');
  assert(reason,'Explain the directly chosen move briefly');
  const response={ticket,reason};
  if (command==='act') {
    response.choice=Number(input);
    assert(Number.isInteger(response.choice) && current.choices[response.choice], 'Invalid choice number');
  } else {
    response.answer=JSON.parse(input);
    assert(response.answer?.type===current.decision.type,'Answer must match the decision type');
  }
  writeDesk(deskPath(project,game,'answer-'+ticket),response);
  console.log(JSON.stringify(await waitForPosition(8,ticket)));
} else throw Error('Use view, act or raw');
