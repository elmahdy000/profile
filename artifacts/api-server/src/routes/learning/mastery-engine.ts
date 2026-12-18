export type Item = {id:number;unit:string;lesson:string;concept:string;prompt:string;options:string[];correct:number;explanation:string};
export type Evidence = {key:string;item:string;score:number;time:number;concept:string;errors?:number;source:string};
export type Lesson = {key:string;unit:string;lesson:string};
export const lessonKey=(unit:string,lesson:string)=>JSON.stringify([unit.trim(),lesson.trim()]);
export const normalize=(s:string)=>s.trim().toLowerCase().replace(/\s+/g," ");
const average=(rows:Evidence[])=>rows.length?Math.round(rows.reduce((a,b)=>a+b.score,0)/rows.length):null;
const day=86400000;
export function analyze(lessons:Lesson[],history:Evidence[],now=Date.now()){
 const valid=new Set(lessons.map(l=>l.key));
 const events=history.filter(e=>valid.has(e.key)&&Number.isFinite(e.time)&&e.score>=0&&e.score<=100).sort((a,b)=>b.time-a.time);
 const groups=new Map<string,Evidence[]>();
 for(const e of events){const g=groups.get(e.key)??[];g.push(e);groups.set(e.key,g)}
 const rows=lessons.map(l=>{
   const all=groups.get(l.key)??[];
   const latest=new Map<string,Evidence>();
   for(const e of all)if(!latest.has(e.item))latest.set(e.item,e);
   const sample=[...latest.values()].slice(0,10);
   const pct=average(sample);
   const repeated=all.find(e=>(e.errors??0)>=2&&latest.get(e.item)?.score!<75);
   const weak=sample.find(e=>e.score<75);
   return {...l,pct,count:sample.length,last:sample[0]?.time??null,source:sample[0]?.source??null,
     focus:repeated?.concept||weak?.concept||"",repeats:repeated?.errors??0,
     review:!!weak,level:pct===null?"new":pct<60?"weak":pct>=80&&sample.length>=3?"strong":"practice"};
 });
 const priority=rows.filter(r=>r.review).sort((a,b)=>b.repeats-a.repeats||Number(a.pct)-Number(b.pct)||Number(b.last)-Number(a.last));
 const recent=rows.filter(l=>l.last!==null).sort((a,b)=>Number(b.last)-Number(a.last))[0]??null;
 // Compare actual scored attempts, excluding the duplicate mistake ledger.
 const measured=events.filter(e=>e.source!=="mistake");
 const week=measured.filter(e=>now-e.time<7*day);
 const previous=measured.filter(e=>now-e.time>=7*day&&now-e.time<14*day);
 return {rows,recent,priority:priority[0]??null,week:average(week),previous:average(previous),
 weekCount:week.length,previousCount:previous.length,mastered:rows.filter(l=>l.level==="strong").length};
}

export function choose(items:Item[],history:Evidence[],keys:string[],limit=5){
 const selected:Item[]=[];
 const prompts=new Set<string>();
 const ordered=[...history].sort((a,b)=>b.time-a.time);
 const pools=keys.map(key=>{
  const recent=ordered.filter(e=>e.key===key);
  const faults=new Set<string>(),seen=new Map<string,Evidence>();
  for(const e of recent){
   if(seen.has(e.item))continue;
   seen.set(e.item,e);
   if(e.score<75&&e.concept)faults.add(normalize(e.concept));
  }
  function rank(q:Item){
   const prior=seen.get(normalize(q.prompt));
   const related=faults.has(normalize(q.concept));
   if(related&&!prior)return 0;
   if(prior&&prior.score<75)return 1;
   if(!prior)return 2;
   return related?3:4;
  }
  return items.filter(q=>lessonKey(q.unit,q.lesson)===key)
   .sort((a,b)=>rank(a)-rank(b)||(seen.get(normalize(a.prompt))?.time??0)-(seen.get(normalize(b.prompt))?.time??0)||a.id-b.id);
 });
 // Give each weak lesson one turn before taking a second question.
 while(selected.length<limit){
  const before=selected.length;
  for(const pool of pools){
    const q=pool.find(q=>!prompts.has(normalize(q.prompt)));
    if(q){selected.push(q);prompts.add(normalize(q.prompt))}
    if(selected.length===limit)break;
  }
  if(selected.length===before)break;
 }
 return selected;
}
