import {Router,type IRouter} from "express";
import {db,pool,questionBankTable,lessonKholasaMaterialsTable,essayQuestionBankTable,studentsTable,studentMistakesTable,studentEssayPracticeAttemptsTable,diagnosticAssessmentsTable,quizAttemptsTable,quizzesTable} from "@workspace/db";
import {eq,inArray,desc,and} from "drizzle-orm";
import {requireAdmin} from "../../middleware/auth";
import {requireStudent,type ApprovedStudent} from "../../middleware/student-auth";
import {assertActivePaidStudent,recordSubmissionMistakes,resolveCorrectOptionIndex} from "../../lib/kholasa-helpers";
import {getStudentTrack} from "./shared";
import {outsideExam} from "./teacher";
import {eduAllows} from "./edu-content";
import {analyze,choose,normalize,lessonKey,type Evidence,type Lesson,type Item} from "./mastery-engine";
import {ensureEduQuickAnswersSchema} from "./diagnostic";
import {ensureEssayCoachTable} from "./essay-coach";

let ready:Promise<unknown>|undefined;
async function init(){
 ready??=Promise.all([ensureEduQuickAnswersSchema(),ensureEssayCoachTable(),pool.query(`
 CREATE TABLE IF NOT EXISTS edu_remediation (
 id serial primary key,student_id integer not null references students(id) on delete cascade,
 track text not null, questions jsonb not null, baseline jsonb not null,
 created_at timestamptz not null default now(),submitted_at timestamptz,answers jsonb);
 CREATE INDEX IF NOT EXISTS edu_remediation_student ON edu_remediation(student_id,track,id DESC);
 `)]).catch(e=>{ready=undefined;throw e});
 await ready;
}
async function catalog(){
 const [bank,materials,essays]=await Promise.all([
 db.select().from(questionBankTable).orderBy(questionBankTable.id),
 db.select({unit:lessonKholasaMaterialsTable.unit,lesson:lessonKholasaMaterialsTable.lesson,stage:lessonKholasaMaterialsTable.stage,stages:lessonKholasaMaterialsTable.stages,courseId:lessonKholasaMaterialsTable.courseId}).from(lessonKholasaMaterialsTable).where(eq(lessonKholasaMaterialsTable.isPublished,true)).orderBy(lessonKholasaMaterialsTable.lessonOrder,lessonKholasaMaterialsTable.id),
 db.select({id:essayQuestionBankTable.id,unit:essayQuestionBankTable.unit,lesson:essayQuestionBankTable.lesson,stage:essayQuestionBankTable.stage,stages:essayQuestionBankTable.stages,category:essayQuestionBankTable.category,courseId:essayQuestionBankTable.courseId,prompt:essayQuestionBankTable.prompt}).from(essayQuestionBankTable)
 ]);
 return {bank,materials,essays};
}
type Catalog=Awaited<ReturnType<typeof catalog>>;
function available(student:ApprovedStudent,c:Catalog){
 const map=new Map<string,Lesson>(),items:Item[]=[],essayIds=new Map<number,string>();
 for(const row of [...c.materials,...c.essays,...c.bank]){
  if(!row.unit?.trim()||!row.lesson?.trim()||!eduAllows(student,row))continue;
  const unit=row.unit.trim(),lesson=row.lesson.trim(),key=lessonKey(unit,lesson);
  map.set(key,{unit,lesson,key});
  if("prompt" in row)essayIds.set(row.id,row.prompt);
  if(!("question" in row))continue;
  const q=row.question;
  if(!q?.prompt?.trim()||q.imageUrl||!["mcq","true_false"].includes(q.questionType||"mcq")||!Array.isArray(q.options)||q.options.length<2||q.options.some(o=>typeof o!=="string"||!o.trim()))continue;
  if(!Number.isInteger(q.correctIndex)&&!q.correctAnswer)continue;
  const correct=resolveCorrectOptionIndex(q);
  if(!q.options[correct]||(q.correctAnswer&&q.correctAnswer.trim()!==q.options[correct].trim()))continue;
  items.push({id:row.id,unit,lesson,concept:row.concept||q.concept||"",prompt:q.prompt,options:q.options,correct,explanation:q.explanation||""})
 }
 return {lessons:[...map.values()],items,essayIds};
}
type Session={id:number;questions:Item[];answers:number[]|null;baseline:Record<string,number|null>;submitted_at:Date|null};
async function profile(student:ApprovedStudent,c:Catalog){
 const id=student.id,track=getStudentTrack(student);
 const {lessons,items,essayIds}=available(student,c);
 const bank=new Map(items.map(q=>[q.id,q]));
 const byPrompt=new Map<string,Item|null>();
 for(const q of items){
  const k=normalize(q.prompt); const old=byPrompt.get(k);
  byPrompt.set(k,old===undefined||(old&&old.lesson===q.lesson&&old.unit===q.unit)?q:null);
 }
 const [mistakes,quick,written,diag,attempts,practice]=await Promise.all([
 db.select().from(studentMistakesTable).where(eq(studentMistakesTable.studentId,id)).orderBy(desc(studentMistakesTable.updatedAt)).limit(600),
 pool.query("SELECT question_bank_id,is_correct,answered_at AT TIME ZONE 'UTC' AS at FROM edu_quick_answers WHERE student_id=$1 ORDER BY id DESC LIMIT 600",[id]),
 db.select({question:studentEssayPracticeAttemptsTable.essayQuestionId,unit:studentEssayPracticeAttemptsTable.unit,lesson:studentEssayPracticeAttemptsTable.lesson,score:studentEssayPracticeAttemptsTable.scorePct,time:studentEssayPracticeAttemptsTable.createdAt}).from(studentEssayPracticeAttemptsTable).where(and(eq(studentEssayPracticeAttemptsTable.studentId,id),eq(studentEssayPracticeAttemptsTable.track,track))).orderBy(desc(studentEssayPracticeAttemptsTable.id)).limit(300),
 db.select().from(diagnosticAssessmentsTable).where(and(eq(diagnosticAssessmentsTable.studentId,id),eq(diagnosticAssessmentsTable.track,track),eq(diagnosticAssessmentsTable.status,"completed"))).orderBy(desc(diagnosticAssessmentsTable.id)).limit(12),
 db.select({details:quizAttemptsTable.details,time:quizAttemptsTable.createdAt,quiz:quizzesTable}).from(quizAttemptsTable).innerJoin(quizzesTable,eq(quizzesTable.id,quizAttemptsTable.quizId)).where(eq(quizAttemptsTable.studentId,id)).orderBy(desc(quizAttemptsTable.id)).limit(60),
 pool.query<Session>("SELECT id,questions,answers,submitted_at,baseline FROM edu_remediation WHERE student_id=$1 AND track=$2 AND submitted_at IS NOT NULL ORDER BY submitted_at DESC LIMIT 80",[id,track])
 ]);
 const history:Evidence[]=[];
 function add(q:Item|undefined|null,right:boolean,time:Date,source:string,errors?:number){
 if(!q)return;
 history.push({key:lessonKey(q.unit,q.lesson),item:normalize(q.prompt),concept:q.concept,score:right?100:0,time:time.getTime(),source,errors})
 }
 for(const s of practice.rows)s.questions.forEach((q,i)=>{if(bank.get(q.id)?.prompt===q.prompt)add(q,s.answers?.[i]===q.correct,s.submitted_at!,"training")});
 for(const r of quick.rows)add(bank.get(r.question_bank_id),r.is_correct,r.at,"quick");
 for(const e of written){
 const prompt=essayIds.get(e.question);
 if(prompt)history.push({key:lessonKey(e.unit,e.lesson),item:"essay:"+e.question,score:e.score,time:e.time.getTime(),concept:prompt,source:"essay"})
 }
 for(const d of diag) d.questionSnapshot.forEach((q,i)=>{
 const a=d.answers[String(i)];
 if(a&&a.selectedIndex>=0&&d.completedAt)add(bank.get(q.questionBankId),a.selectedIndex===q.correctIndex,d.completedAt,"diagnostic");
 });
 for(const a of attempts){
 if(!eduAllows(student,a.quiz))continue;
 for(const detail of a.details??[]){
  if(!detail||!(detail.selectedOption>=0))continue;
  const prompt=(detail as {prompt?:string}).prompt||a.quiz.questions[detail.questionIndex]?.prompt;
  if(prompt)add(byPrompt.get(normalize(prompt)),detail.isCorrect,a.time,"exam");
 }
 }
 for(const m of mistakes){
 const q=m.questionBankId?bank.get(m.questionBankId):byPrompt.get(normalize(m.questionSnapshot.prompt||""));
 if(!q)continue;
 const event=history.find(e=>e.key===lessonKey(q.unit,q.lesson)&&e.item===normalize(q.prompt)&&e.score===0&&Math.abs(e.time-m.lastWrongAt.getTime())<60000);
 if(event&&!m.mastered)event.errors=m.wrongCount;
 if(!event||m.mastered)add(q,m.mastered,m.masteredAt??m.lastWrongAt,"mistake",m.mastered?0:m.wrongCount);
 }
 const summary=analyze(lessons,history);
 const counts=new Map<string,number>();
 for(const q of items){const k=lessonKey(q.unit,q.lesson);counts.set(k,(counts.get(k)??0)+1)}
 const rows=summary.rows.map(l=>({...l,available:counts.get(l.key)??0}));
 const targets=rows.filter(l=>l.review&&l.available).sort((a,b)=>b.repeats-a.repeats||Number(a.pct)-Number(b.pct));
 const last=practice.rows[0];
 return {items,history,targets,report:{...summary,rows,track,last:last?{score:last.questions.filter((q,i)=>last.answers?.[i]===q.correct).length,total:last.questions.length}:null}};
}
const router:IRouter=Router();
router.get("/learning/edu/mastery",requireStudent,outsideExam,async(_,res,next)=>{
 try{
 const student=assertActivePaidStudent(res);if(!student)return;
 await init();const {report}=await profile(student,await catalog());
 res.json(report);
 }catch(e){next(e)}
});
router.post("/learning/edu/remedial",requireStudent,outsideExam,async(req,res,next)=>{
 try{
 const student=assertActivePaidStudent(res);if(!student)return;
 await init();const {report,items,history,targets}=await profile(student,await catalog());
 const keys=req.body?.key?[String(req.body.key)]:targets.map(r=>r.key);
 const questions=choose(items,history,keys);
 if(!questions.length){res.status(404).json({error:"مفيش أسئلة مناسبة دلوقتي. اختار درس تاني من الخريطة."});return}
 const baseline=Object.fromEntries(report.rows.filter(r=>keys.includes(r.key)).map(r=>[r.key,r.pct]));
 const session=await pool.query("INSERT INTO edu_remediation(student_id,track,questions,baseline) VALUES($1,$2,$3,$4) RETURNING id",[student.id,report.track,JSON.stringify(questions),baseline]);
 res.json({id:session.rows[0].id,questions:questions.map(({prompt,options,lesson,unit})=>({prompt,options,lesson,unit}))});
 }catch(e){next(e)}
});
router.post("/learning/edu/remedial/:id/submit",requireStudent,outsideExam,async(req,res,next)=>{
 try{
 const student=assertActivePaidStudent(res);if(!student)return;
 const sessionId=Number(req.params.id),answers=req.body?.answers;
 if(!Number.isSafeInteger(sessionId)||sessionId<=0||!Array.isArray(answers)){res.status(400).json({error:"راجع بيانات التدريب."});return}
 await init();
 const args=[sessionId,student.id,getStudentTrack(student)];
 const s=(await pool.query<Session>("SELECT * FROM edu_remediation WHERE id=$1 AND student_id=$2 AND track=$3",args)).rows[0];
 if(!s){res.status(404).json({error:"التدريب مش متاح."});return}
 const c=await catalog();
 const allowed=new Map(available(student,c).items.map(q=>[q.id,q]));
 if(s.questions.some(q=>allowed.get(q.id)?.prompt!==q.prompt)){res.status(409).json({error:"محتوى الدرس اتغيّر. ابدأ تدريب جديد."});return}
 if(answers.length!==s.questions.length||s.questions.some((q,i)=>!Number.isInteger(answers[i])||answers[i]<0||answers[i]>=q.options.length)){
 res.status(400).json({error:"جاوب على كل الأسئلة الأول."});return
 }
 const claimed=await pool.query("UPDATE edu_remediation SET submitted_at=now(),answers=$4 WHERE id=$1 AND student_id=$2 AND track=$3 AND submitted_at IS NULL RETURNING id",[...args,JSON.stringify(answers)]);
 if(!claimed.rowCount){
 const old=(await pool.query("SELECT answers FROM edu_remediation WHERE id=$1 AND student_id=$2 AND track=$3",args)).rows[0];
 if(JSON.stringify(old?.answers)!==JSON.stringify(answers)){res.status(409).json({error:"التدريب ده اتسلّم قبل كده."});return}
 }else{
 await recordSubmissionMistakes({studentId:student.id,sourceType:"mistakes_practice",items:s.questions.map((q,i)=>({
 questionBankId:q.id,question:{prompt:q.prompt,options:q.options,correctIndex:q.correct,explanation:q.explanation},unit:q.unit,lesson:q.lesson,concept:q.concept,selectedOption:answers[i],isCorrect:q.correct===answers[i]
 }))});
 }
 const review=s.questions.map((q,i)=>({prompt:q.prompt,selected:q.options[answers[i]],correct:q.options[q.correct],ok:q.correct===answers[i],explanation:q.explanation}));
 const {report}=await profile(student,c);
 const tested=new Set(s.questions.map(q=>lessonKey(q.unit,q.lesson)));
 const changes=report.rows.filter(r=>tested.has(r.key)).map(r=>({lesson:r.lesson,unit:r.unit,before:s.baseline[r.key],after:r.pct}));
 res.json({score:review.filter(r=>r.ok).length,total:review.length,review,changes,report});
 }catch(e){next(e)}
});
router.post("/admin/learning/edu/mastery",requireAdmin,async(req,res,next)=>{
 try{
 const ids=req.body?.ids;
 if(!Array.isArray(ids)||!ids.length||ids.length>20||ids.some(n=>!Number.isSafeInteger(n)||n<=0)){res.status(400).json({error:"اختار من طالب واحد لعشرين طالب."});return}
 await init();
 const students=await db.select().from(studentsTable).where(inArray(studentsTable.id,ids));
 const c=await catalog();
 const reports=[];
 for(const student of students){
 const {report}=await profile(student,c);
 reports.push({id:student.id,name:student.name,track:report.track,rows:report.rows.map(({unit,lesson,key,pct,count})=>({unit,lesson,key,pct,count}))});
 }
 res.json({reports});
 }catch(e){next(e)}
});
export default router;
